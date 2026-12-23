"""REST API: inference, XAI layers, reports, feedback, settings, statistics."""

from __future__ import annotations

import logging
import shutil
from collections import Counter
from datetime import datetime, timezone
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, model_card
from .engine import explain
from .engine.fusion import ACTIONS
from .engine.pipeline import Engine
from .store import create_store

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("api")

config.MEDIA_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Smartphone Refurbishment AI", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"],
                   allow_headers=["*"])
app.mount("/media", StaticFiles(directory=config.MEDIA_DIR), name="media")

store = create_store()
engine = Engine()


def current_settings() -> dict:
    return config.merge_settings(config.default_settings(), store.load_settings())


async def _read_upload(upload: UploadFile | None) -> bytes | None:
    if upload is None or not upload.filename:
        return None
    if upload.content_type and not upload.content_type.startswith("image/"):
        raise HTTPException(415, f"{upload.filename} is not an image.")
    data = await upload.read()
    if len(data) > config.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"{upload.filename} exceeds {config.MAX_UPLOAD_MB} MB.")
    return data or None


def _summary(doc: dict) -> dict:
    s, h = doc.get("screen"), doc.get("hardware")
    return {
        "id": doc["id"],
        "created_at": doc["created_at"],
        "mode": doc["mode"],
        "device": doc.get("device", {}),
        "thumbnail": (s or h or {}).get("image"),
        "screen_class": s["predicted_class"] if s else None,
        "screen_confidence": s["confidence"] if s else None,
        "hardware_anomaly": h["anomaly_detected"] if h else None,
        "unified_score": doc["fusion"]["unified_score"],
        "unified_level": doc["fusion"]["unified_level"],
        "action": doc["decision"]["action"],
        "needs_review": doc["decision"]["needs_review"],
        "review_status": (doc.get("feedback") or {}).get("verdict", "pending"),
        "estimated_cost": doc["cost"]["recommended_total"],
        "currency": doc["cost"]["currency"],
    }


# ---------------------------------------------------------------- system
@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok" if engine.ready() else "degraded",
        "engine": engine.info(),
        "llm": {"available": explain.llm_available(), "model": config.LLM_MODEL},
        "store": store.kind,
        "artifacts_dir": str(config.ARTIFACTS_DIR),
    }


@app.get("/api/model-card")
def get_model_card() -> dict:
    evaluation = engine.evaluation
    mobile = dict(model_card.MOBILE)
    mvtec = dict(model_card.MVTEC)
    ev_mobile = evaluation.get("mobile")
    if ev_mobile and "metrics" in ev_mobile:
        mobile["test_accuracy"] = ev_mobile.get("test_accuracy", mobile["test_accuracy"])
        mobile["per_class"] = {k: {"precision": v["precision"], "recall": v["recall"],
                                   "f1": v["f1_score"], "support": v["support"]}
                               for k, v in ev_mobile["metrics"].items()}
        mobile["confusion_matrix"] = ev_mobile.get("confusion_matrix", mobile["confusion_matrix"])
        mobile["source"] = "evaluation file"
    info = engine.info()
    mvtec["threshold"] = info["mvtec_threshold"]
    mvtec["reference"] = info["mvtec_reference"]
    if "mvtec_per_category" in evaluation:
        mvtec["per_category"] = evaluation["mvtec_per_category"]
    return {"mobile": mobile, "mvtec": mvtec, "datasets": model_card.DATASETS,
            "fusion_defaults": config.DEFAULT_SETTINGS["fusion"]}


# ---------------------------------------------------------------- settings
@app.get("/api/settings")
def get_settings() -> dict:
    return current_settings()


@app.put("/api/settings")
def put_settings(payload: dict) -> dict:
    merged = config.merge_settings(current_settings(), payload)
    f = merged["fusion"]
    if f["mobile_weight"] < 0 or f["mvtec_weight"] < 0 or f["mobile_weight"] + f["mvtec_weight"] <= 0:
        raise HTTPException(422, "Fusion weights must be non-negative and not both zero.")
    d = merged["decision"]
    if not 0 <= d["pass_max"] <= d["repair_max"] <= d["refurbish_max"] <= 1:
        raise HTTPException(422, "Decision bands must satisfy 0 <= pass <= repair <= refurbish <= 1.")
    b = merged["severity_bands"]
    if not 0 <= b["none"] <= b["low"] <= b["moderate"] <= b["high"] <= 1:
        raise HTTPException(422, "Severity bands must be increasing within [0, 1].")
    store.save_settings(merged)
    return merged


@app.post("/api/settings/reset")
def reset_settings() -> dict:
    store.save_settings(config.default_settings())
    return current_settings()


# ---------------------------------------------------------------- inspections
@app.post("/api/inspections")
async def create_inspection(
    screen_image: UploadFile | None = File(None),
    hardware_image: UploadFile | None = File(None),
    device_label: str = Form(""),
    device_value: float | None = Form(None),
    notes: str = Form(""),
    category: str = Form("auto"),
    generate_report: bool = Form(True),
) -> dict:
    screen_bytes = await _read_upload(screen_image)
    hardware_bytes = await _read_upload(hardware_image)
    if screen_bytes is None and hardware_bytes is None:
        raise HTTPException(422, "Upload a screen image, a hardware image, or both.")
    if not engine.ready():
        raise HTTPException(503, "Models are not loaded: " + "; ".join(engine.status["errors"]))
    device = {"label": device_label.strip() or "Unlabelled device", "value": device_value,
              "notes": notes.strip()}
    try:
        doc = await run_in_threadpool(
            engine.inspect, screen_bytes=screen_bytes, hardware_bytes=hardware_bytes,
            device=device, settings=current_settings(),
            category=None if category == "auto" else category)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except OSError as exc:
        raise HTTPException(422, f"Could not read image: {exc}") from exc
    doc["explanation"] = (await run_in_threadpool(explain.generate, doc) if generate_report
                          else {"source": "template", "model": None,
                                "generated_at": datetime.now(timezone.utc).isoformat(),
                                **explain.template_narrative(doc).model_dump()})
    store.save(doc)
    return doc


@app.get("/api/inspections")
def list_inspections(action: str | None = None, review: str | None = None,
                     q: str | None = None, limit: int = 200) -> list[dict]:
    items = [_summary(d) for d in store.all()]
    if action:
        items = [i for i in items if i["action"] == action.upper()]
    if review:
        items = [i for i in items if i["review_status"] == review]
    if q:
        needle = q.lower()
        items = [i for i in items if needle in i["id"] or needle in i["device"].get("label", "").lower()
                 or needle in (i["screen_class"] or "")]
    return items[:limit]


@app.get("/api/inspections/{inspection_id}")
def get_inspection(inspection_id: str) -> dict:
    doc = store.get(inspection_id)
    if doc is None:
        raise HTTPException(404, "Inspection not found.")
    return doc


@app.delete("/api/inspections/{inspection_id}")
def delete_inspection(inspection_id: str) -> dict:
    if not store.delete(inspection_id):
        raise HTTPException(404, "Inspection not found.")
    shutil.rmtree(config.MEDIA_DIR / inspection_id, ignore_errors=True)
    return {"deleted": inspection_id}


@app.post("/api/inspections/{inspection_id}/explain")
async def regenerate_explanation(inspection_id: str) -> dict:
    doc = get_inspection(inspection_id)
    doc["explanation"] = await run_in_threadpool(explain.generate, doc)
    store.save(doc)
    return doc["explanation"]


class Feedback(BaseModel):
    verdict: Literal["approved", "corrected", "rejected"]
    engineer: str = Field("", max_length=120)
    corrected_screen_class: str | None = None
    corrected_hardware_anomaly: bool | None = None
    corrected_action: str | None = None
    notes: str = Field("", max_length=4000)


@app.post("/api/inspections/{inspection_id}/feedback")
def submit_feedback(inspection_id: str, feedback: Feedback) -> dict:
    doc = get_inspection(inspection_id)
    if feedback.corrected_screen_class and feedback.corrected_screen_class not in config.MOBILE_CLASSES:
        raise HTTPException(422, "Unknown screen class.")
    if feedback.corrected_action and feedback.corrected_action not in ACTIONS:
        raise HTTPException(422, "Unknown action.")
    record = feedback.model_dump()
    record["submitted_at"] = datetime.now(timezone.utc).isoformat()
    record["ai"] = {
        "screen_class": doc["screen"]["predicted_class"] if doc["screen"] else None,
        "hardware_anomaly": doc["hardware"]["anomaly_detected"] if doc["hardware"] else None,
        "action": doc["decision"]["action"],
    }
    doc["feedback"] = record
    store.save(doc)
    return record


# ---------------------------------------------------------------- analytics
@app.get("/api/stats")
def stats() -> dict:
    docs = store.all()
    actions = Counter(d["decision"]["action"] for d in docs)
    classes = Counter(d["screen"]["predicted_class"] for d in docs if d.get("screen"))
    reviewed = [d for d in docs if d.get("feedback")]
    agree = sum(1 for d in reviewed if d["feedback"]["verdict"] == "approved")
    corrections = Counter()
    for d in reviewed:
        fb = d["feedback"]
        if fb.get("corrected_screen_class") and fb["corrected_screen_class"] != fb["ai"]["screen_class"]:
            corrections[f"screen: {fb['ai']['screen_class']} -> {fb['corrected_screen_class']}"] += 1
        if fb.get("corrected_action") and fb["corrected_action"] != fb["ai"]["action"]:
            corrections[f"decision: {fb['ai']['action']} -> {fb['corrected_action']}"] += 1
        if (fb.get("corrected_hardware_anomaly") is not None
                and fb["corrected_hardware_anomaly"] != fb["ai"]["hardware_anomaly"]):
            corrections["hardware anomaly flag"] += 1
    return {
        "total": len(docs),
        "live": sum(1 for d in docs if d["mode"] == "live"),
        "actions": {a: actions.get(a, 0) for a in ACTIONS},
        "screen_classes": {c: classes.get(c, 0) for c in config.MOBILE_CLASSES},
        "hardware_anomalies": sum(1 for d in docs if d.get("hardware") and d["hardware"]["anomaly_detected"]),
        "hardware_inspected": sum(1 for d in docs if d.get("hardware")),
        "needs_review": sum(1 for d in docs if d["decision"]["needs_review"] and not d.get("feedback")),
        "reviewed": len(reviewed),
        "agreement_rate": (agree / len(reviewed)) if reviewed else None,
        "top_corrections": corrections.most_common(5),
        "mean_unified": (sum(d["fusion"]["unified_score"] for d in docs) / len(docs)) if docs else None,
        "recent": [_summary(d) for d in docs[:6]],
        "trend": [{"created_at": d["created_at"], "score": d["fusion"]["unified_score"],
                   "action": d["decision"]["action"]} for d in reversed(docs[:40])],
    }


# ---------------------------------------------------------------- frontend
if config.STATIC_DIR.exists():
    app.mount("/assets", StaticFiles(directory=config.STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith(("api/", "media/")):
            raise HTTPException(404, "Not found.")
        candidate = (config.STATIC_DIR / path).resolve()
        if path and candidate.is_file() and config.STATIC_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(config.STATIC_DIR / "index.html")
