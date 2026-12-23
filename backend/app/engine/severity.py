"""Branch severity estimation, both normalized to a common 0-1 scale.

Fixes relative to the notebook:
* Mobile: the scratch rule `elif area >= 50` sat after `if area >= 30` and was
  unreachable, so scratches could never be Critical. Severity is now a
  continuous score, so there is no ordering trap.
* Fusion: `normalize_mobile_severity` mapped "Good/Mild/Moderate/High" while the
  engine emitted "None/Low/Moderate/High/Critical", so Low and Critical screens
  both normalized to 0.0. Both branches now emit a numeric 0-1 score directly.
* MVTec: an image below the anomaly threshold is reported as "None" instead of
  inheriting severity from a min-max-normalized heatmap.
"""

from __future__ import annotations

LEVELS = ("None", "Low", "Moderate", "High", "Critical")


def level_for(score: float, bands: dict) -> str:
    if score < bands["none"]:
        return "None"
    if score < bands["low"]:
        return "Low"
    if score < bands["moderate"]:
        return "Moderate"
    if score < bands["high"]:
        return "High"
    return "Critical"


def _clip01(x: float) -> float:
    return max(0.0, min(1.0, float(x)))


def mobile_severity(predicted_class: str, confidence: float, area_percent: float,
                    cfg: dict, bands: dict) -> dict:
    """Area + confidence + defect-type characteristics (project summary, section 8)."""
    if predicted_class == "good":
        return {
            "level": "None", "score": 0.0,
            "components": {"area": 0.0, "confidence": _clip01(confidence), "type_factor": 0.0},
            "reason": "No screen defect detected by the classifier.",
        }
    type_factor = float(cfg["type_factors"].get(predicted_class, 1.0))
    area_c = _clip01(area_percent / cfg["area_full_scale"])
    conf_c = _clip01(confidence)
    score = _clip01(type_factor * (cfg["area_weight"] * area_c + cfg["confidence_weight"] * conf_c))
    level = level_for(score, bands)
    if level == "None":
        level = "Low"  # a detected defect is at least Low
    return {
        "level": level,
        "score": score,
        "components": {"area": area_c, "confidence": conf_c, "type_factor": type_factor},
        "reason": (f"{area_percent:.1f}% of the screen shows {predicted_class} evidence "
                   f"(type factor {type_factor:.2f}, confidence {confidence:.1%})."),
    }


def mvtec_severity(anomaly_score: float, threshold: float, anomaly_detected: bool,
                   area_percent: float, max_spatial: float, spatial_p99: float,
                   cfg: dict, bands: dict) -> dict:
    """Area + intensity + image anomaly components (notebook STEP 296 weights)."""
    ratio = anomaly_score / threshold
    area_c = _clip01(area_percent / cfg["area_full_scale"])
    intensity_c = _clip01((max_spatial / spatial_p99) / cfg["intensity_full_scale"])
    image_c = _clip01(ratio / cfg["ratio_full_scale"])
    raw = (cfg["area_weight"] * area_c + cfg["intensity_weight"] * intensity_c
           + cfg["image_weight"] * image_c)
    components = {"area": area_c, "intensity": intensity_c, "image": image_c}
    if not anomaly_detected:
        score = min(raw, bands["none"] * 0.99)
        return {
            "level": "None", "score": _clip01(score), "raw_score": _clip01(raw),
            "components": components,
            "reason": (f"Anomaly score {anomaly_score:.1f} is below the threshold "
                       f"{threshold:.1f} ({ratio:.2f}x)."),
        }
    level = level_for(raw, bands)
    if level == "None":
        level = "Low"
    return {
        "level": level, "score": _clip01(raw), "raw_score": _clip01(raw),
        "components": components,
        "reason": (f"Anomaly score {anomaly_score:.1f} is {ratio:.2f}x the threshold; "
                   f"{area_percent:.1f}% of the image exceeds the spatial normality limit."),
    }
