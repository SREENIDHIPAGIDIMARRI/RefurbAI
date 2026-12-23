"""End-to-end inspection pipeline (project summary, section 10)."""

from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np

from .. import config
from . import cost, fusion, imaging, recommendations, severity
from .artifacts import MOBILE_MODEL_REL, load_evaluation, load_mvtec_bundle
from .models import (DemoHardwareBranch, DemoMobileBranch, LiveHardwareBranch,
                     LiveMobileBranch)

log = logging.getLogger(__name__)

LOC_SIZE = 224          # localization runs at model resolution, as in the notebook
MIN_REGION_AREA = 20.0  # notebook STEP 93D


class Engine:
    def __init__(self) -> None:
        self.status: dict = {"mobile": "not-loaded", "mvtec": "not-loaded", "errors": []}
        self.mobile = None
        self.hardware = None
        self.bundle = None
        self.evaluation = load_evaluation(config.ARTIFACTS_DIR)
        self._load()

    # ------------------------------------------------------------------ setup
    def _load(self) -> None:
        mode = config.ENGINE_MODE
        if mode != "demo":
            self._load_live()
        if self.mobile is None or self.hardware is None:
            if mode == "live":
                log.error("ENGINE_MODE=live but artifacts are incomplete: %s", self.status)
            else:
                if self.mobile is None:
                    self.mobile = DemoMobileBranch()
                    self.status["mobile"] = "simulated"
                if self.hardware is None:
                    self.hardware = DemoHardwareBranch()
                    self.status["mvtec"] = "simulated"

    def _load_live(self) -> None:
        root = config.ARTIFACTS_DIR
        try:
            import tensorflow  # noqa: F401
        except ImportError:
            self.status["errors"].append("TensorFlow is not installed in this environment.")
            return
        mobile_path = root / MOBILE_MODEL_REL
        if mobile_path.exists():
            try:
                self.mobile = LiveMobileBranch(mobile_path)
                self.status["mobile"] = "live"
            except Exception as exc:  # noqa: BLE001
                log.exception("Mobile model failed to load")
                self.status["errors"].append(f"Mobile model: {exc}")
        else:
            self.status["errors"].append(f"Missing {MOBILE_MODEL_REL.as_posix()}")
        try:
            self.bundle = load_mvtec_bundle(root)
            if self.bundle is None:
                self.status["errors"].append("Missing mvtec/mvtec_bundle.npz (or legacy pickles)")
            else:
                self.hardware = LiveHardwareBranch(self.bundle)
                self.status["mvtec"] = "live"
        except Exception as exc:  # noqa: BLE001
            log.exception("MVTec artifacts failed to load")
            self.status["errors"].append(f"MVTec artifacts: {exc}")

    @property
    def is_demo(self) -> bool:
        return "simulated" in (self.status["mobile"], self.status["mvtec"])

    def ready(self) -> bool:
        return self.mobile is not None and self.hardware is not None

    def info(self) -> dict:
        b = self.bundle
        return {
            **self.status,
            "mode": "demo" if self.is_demo else "live",
            "categories": self.hardware.categories() if self.hardware else [],
            "mvtec_reference": (("per-category" if b.categories else "pooled") if b else None),
            "mvtec_bundle_source": b.source if b else None,
            "mvtec_threshold": b.threshold if b else DemoHardwareBranch.THRESHOLD,
            "spatial_calibration": b.spatial_p99_source if b else "simulated",
            "pca_components": b.n_components if b else 121,
        }

    # -------------------------------------------------------------- analysis
    def _screen(self, rgb: np.ndarray, media: Path, url: str, settings: dict) -> dict:
        cfg = settings["mobile"]
        ev = self.mobile.analyze(rgb)
        probs = ev.probabilities
        idx = int(np.argmax(probs))
        cls, conf = config.MOBILE_CLASSES[idx], float(probs[idx])

        heat = np.clip(imaging.upsample(ev.cam, LOC_SIZE, LOC_SIZE), 0, 1)
        mask = imaging.clean_mask(heat >= cfg["gradcam_threshold"])
        if cls == "good":
            mask[:] = 0  # Grad-CAM of the "good" class is not defect evidence
        area = float(mask.mean() * 100)
        regions = imaging.regions_from_mask(mask, MIN_REGION_AREA)

        display = imaging.limit_size(rgb, config.DISPLAY_MAX_SIDE)
        dh, dw = display.shape[:2]
        imaging.save_jpeg(media / "screen.jpg", display)
        imaging.save_png(media / "screen_heat.png",
                         imaging.heat_layer(imaging.upsample(ev.cam, dw, dh)))
        imaging.save_png(media / "screen_mask.png", imaging.mask_layer(
            cv2.resize(mask, (dw, dh), interpolation=cv2.INTER_NEAREST)))

        result = {
            "image": f"{url}/screen.jpg",
            "image_size": [dw, dh],
            "predicted_class": cls,
            "confidence": conf,
            "probabilities": {c: float(p) for c, p in zip(config.MOBILE_CLASSES, probs)},
            "xai": {
                "method": "Grad-CAM",
                "target_layer": ev.target_layer,
                "heat_layer": f"{url}/screen_heat.png",
                "mask_layer": f"{url}/screen_mask.png",
                "grid": np.round(ev.cam, 4).tolist(),
                "grid_label": "Grad-CAM activation (0-1)",
            },
            "localization": {
                "affected_area_percent": area,
                "affected_pixels": int(mask.sum()),
                "total_pixels": int(mask.size),
                "threshold": cfg["gradcam_threshold"],
                "regions": regions,
            },
        }
        result["severity"] = severity.mobile_severity(cls, conf, area, cfg, settings["severity_bands"])
        return result

    def _hardware(self, rgb: np.ndarray, media: Path, url: str, settings: dict,
                  category: str | None) -> dict:
        ev = self.hardware.analyze(rgb, category)
        detected = ev.anomaly_score >= ev.threshold
        ratio_grid = ev.spatial / ev.spatial_p99

        ratio = imaging.upsample(ratio_grid, LOC_SIZE, LOC_SIZE)
        mask = imaging.clean_mask(ratio >= 1.0)
        area = float(mask.mean() * 100)
        regions = imaging.regions_from_mask(mask, MIN_REGION_AREA)

        display = imaging.limit_size(rgb, config.DISPLAY_MAX_SIDE)
        dh, dw = display.shape[:2]
        heat = np.clip((imaging.upsample(ratio_grid, dw, dh) - 0.5) / 2.5, 0, 1)
        imaging.save_jpeg(media / "hardware.jpg", display)
        imaging.save_png(media / "hardware_heat.png", imaging.heat_layer(heat))
        imaging.save_png(media / "hardware_mask.png", imaging.mask_layer(
            cv2.resize(mask, (dw, dh), interpolation=cv2.INTER_NEAREST)))

        result = {
            "image": f"{url}/hardware.jpg",
            "image_size": [dw, dh],
            "anomaly_detected": bool(detected),
            "anomaly_score": ev.anomaly_score,
            "threshold": ev.threshold,
            "score_ratio": ev.anomaly_score / ev.threshold,
            "category": ev.category,
            "category_distances": ev.category_distances,
            "reference": ev.reference,
            "xai": {
                "method": "Spatial Mahalanobis anomaly map",
                "heat_layer": f"{url}/hardware_heat.png",
                "mask_layer": f"{url}/hardware_mask.png",
                "grid": np.round(ratio_grid, 4).tolist(),
                "grid_label": "Spatial distance / normal 99th percentile",
                "spatial_p99": ev.spatial_p99,
            },
            "localization": {
                "affected_area_percent": area,
                "affected_pixels": int(mask.sum()),
                "total_pixels": int(mask.size),
                "max_spatial_score": float(ev.spatial.max()),
                "mean_spatial_score": float(ev.spatial.mean()),
                "regions": regions,
            },
        }
        result["severity"] = severity.mvtec_severity(
            ev.anomaly_score, ev.threshold, detected, area, float(ev.spatial.max()),
            ev.spatial_p99, settings["mvtec"], settings["severity_bands"])
        return result

    def inspect(self, *, screen_bytes: bytes | None, hardware_bytes: bytes | None,
                device: dict, settings: dict, category: str | None = None) -> dict:
        if not self.ready():
            raise RuntimeError("Inference engine is not ready: " + "; ".join(self.status["errors"]))
        if screen_bytes is None and hardware_bytes is None:
            raise ValueError("Provide a screen image, a hardware image, or both.")

        inspection_id = uuid.uuid4().hex[:12]
        media = config.MEDIA_DIR / inspection_id
        url = f"/media/{inspection_id}"
        timings: dict[str, float] = {}

        screen = hardware = None
        if screen_bytes is not None:
            t = time.perf_counter()
            screen = self._screen(imaging.load_rgb(screen_bytes), media, url, settings)
            timings["screen_ms"] = round((time.perf_counter() - t) * 1000, 1)
        if hardware_bytes is not None:
            t = time.perf_counter()
            hardware = self._hardware(imaging.load_rgb(hardware_bytes), media, url, settings, category)
            timings["hardware_ms"] = round((time.perf_counter() - t) * 1000, 1)

        fused = fusion.fuse(screen, hardware, settings["fusion"], settings["severity_bands"])
        decision = fusion.decide(fused, screen, hardware, settings["decision"], demo=self.is_demo)
        costs = cost.cost_plan(decision, screen, hardware, device.get("value"), settings["cost"])
        recs = recommendations.build(screen, hardware, fused, decision)

        return {
            "id": inspection_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "mode": "demo" if self.is_demo else "live",
            "device": device,
            "screen": screen,
            "hardware": hardware,
            "fusion": fused,
            "decision": decision,
            "cost": costs,
            "recommendations": recs,
            "explanation": None,
            "feedback": None,
            "timings": timings,
            "settings_snapshot": {k: settings[k] for k in ("fusion", "decision", "severity_bands")},
        }
