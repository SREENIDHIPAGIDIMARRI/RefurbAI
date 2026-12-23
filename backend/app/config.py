"""Process-level configuration (env vars) and the default runtime settings.

Runtime settings (fusion weights, decision bands, cost rules) are editable from
the UI and persisted by the store; DEFAULT_SETTINGS is the starting point.
"""

from __future__ import annotations

import copy
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]

ARTIFACTS_DIR = Path(os.getenv("ARTIFACTS_DIR", BASE_DIR / "models"))
DATA_DIR = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
MEDIA_DIR = DATA_DIR / "media"
STATIC_DIR = Path(os.getenv("STATIC_DIR", BASE_DIR / "frontend" / "dist"))

MONGO_URL = os.getenv("MONGO_URL", "").strip()
MONGO_DB = os.getenv("MONGO_DB", "smartphone_refurbishment_ai")

# "live" requires the trained artifacts; "demo" simulates results; "auto"
# picks live when artifacts load, demo otherwise.
ENGINE_MODE = os.getenv("ENGINE_MODE", "auto").lower()

LLM_ENABLED = os.getenv("LLM_ENABLED", "true").lower() == "true"
LLM_MODEL = os.getenv("LLM_MODEL", "claude-opus-5")

CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "15"))
DISPLAY_MAX_SIDE = 900  # the notebook upsampled MVTec maps to 900 x 900

MOBILE_CLASSES = ["good", "oil", "scratch", "stain"]

DEFAULT_SETTINGS: dict = {
    "fusion": {
        # Notebook STEP 308: mobile 0.60 / MVTec 0.40
        "mobile_weight": 0.60,
        "mvtec_weight": 0.40,
    },
    "severity_bands": {
        # Upper bounds (exclusive). Same bands the notebook used for MVTec.
        "none": 0.10,
        "low": 0.30,
        "moderate": 0.60,
        "high": 0.80,
    },
    "decision": {
        "pass_max": 0.10,
        "repair_max": 0.35,
        "refurbish_max": 0.65,
        "critical_override": True,
        "review_confidence": 0.60,
        "review_threshold_margin": 0.10,
    },
    "mobile": {
        "gradcam_threshold": 0.50,
        "area_full_scale": 60.0,
        "area_weight": 0.80,
        "confidence_weight": 0.20,
        "type_factors": {"scratch": 1.00, "stain": 0.80, "oil": 0.55},
    },
    "mvtec": {
        "area_full_scale": 30.0,
        "ratio_full_scale": 3.0,
        "intensity_full_scale": 3.0,
        "area_weight": 0.40,
        "intensity_weight": 0.35,
        "image_weight": 0.25,
    },
    "cost": {
        "currency": "USD",
        "device_value_default": 300.0,
        "repair_to_value_limit": 0.60,
        "labor_rate_per_hour": 40.0,
        "items": {
            "screen_cleaning": {"label": "Display-safe screen cleaning", "parts": 2.0, "hours": 0.25},
            "screen_polishing": {"label": "Screen polishing / surface restoration", "parts": 15.0, "hours": 0.75},
            "screen_inspection": {"label": "Panel & touch-layer inspection", "parts": 0.0, "hours": 0.5},
            "screen_replacement": {"label": "Display assembly replacement", "parts": 110.0, "hours": 1.0},
            "component_repair": {"label": "Hardware component repair", "parts": 35.0, "hours": 1.0},
            "component_replacement": {"label": "Hardware component replacement", "parts": 80.0, "hours": 1.25},
            "functional_test": {"label": "Full functional test & QC", "parts": 0.0, "hours": 0.5},
            "standard_refurbish": {"label": "Standard refurbishment (clean, grade, repackage)", "parts": 12.0, "hours": 0.75},
        },
    },
}


def default_settings() -> dict:
    return copy.deepcopy(DEFAULT_SETTINGS)


def merge_settings(base: dict, override: dict) -> dict:
    """Deep-merge override into a copy of base (only known keys are kept)."""
    out = copy.deepcopy(base)
    for key, value in (override or {}).items():
        if key not in out:
            continue
        if isinstance(out[key], dict) and isinstance(value, dict):
            if key in ("type_factors", "items"):
                # user-extensible maps: merge entries as given
                merged = copy.deepcopy(out[key])
                for k, v in value.items():
                    if isinstance(v, dict) and isinstance(merged.get(k), dict):
                        merged[k].update(v)
                    else:
                        merged[k] = v
                out[key] = merged
            else:
                out[key] = merge_settings(out[key], value)
        else:
            out[key] = value
    return out
