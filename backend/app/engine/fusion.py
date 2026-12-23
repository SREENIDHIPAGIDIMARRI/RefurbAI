"""Unified decision-intelligence layer: weighted fusion + decision engine."""

from __future__ import annotations

from .severity import LEVELS, level_for

ACTIONS = {
    "PASS": {"label": "Pass", "summary": "No actionable defect - proceed to standard QC."},
    "REPAIR": {"label": "Repair", "summary": "Minor damage - targeted repair or cleaning."},
    "REFURBISH": {"label": "Refurbish", "summary": "Moderate damage - full refurbishment workflow."},
    "REPLACE": {"label": "Replace", "summary": "Severe damage - replace the affected module or unit."},
}
ORDER = ["PASS", "REPAIR", "REFURBISH", "REPLACE"]


def fuse(screen: dict | None, hardware: dict | None, cfg: dict, bands: dict) -> dict:
    """Weighted fusion; weights are renormalized when a branch was not run."""
    parts = []
    if screen is not None:
        parts.append(("mobile", screen["severity"]["score"], cfg["mobile_weight"]))
    if hardware is not None:
        parts.append(("mvtec", hardware["severity"]["score"], cfg["mvtec_weight"]))
    total_w = sum(w for _, _, w in parts) or 1.0
    weights = {name: w / total_w for name, _, w in parts}
    unified = sum(score * weights[name] for name, score, _ in parts)
    return {
        "mobile_normalized": screen["severity"]["score"] if screen else None,
        "mvtec_normalized": hardware["severity"]["score"] if hardware else None,
        "weights": weights,
        "configured_weights": {"mobile": cfg["mobile_weight"], "mvtec": cfg["mvtec_weight"]},
        "unified_score": unified,
        "unified_level": level_for(unified, bands),
    }


def _escalate(current: str, target: str) -> str:
    return target if ORDER.index(target) > ORDER.index(current) else current


def decide(fusion: dict, screen: dict | None, hardware: dict | None, cfg: dict,
           demo: bool = False) -> dict:
    """Map the unified score to an action, then apply explainable override rules."""
    score = fusion["unified_score"]
    rules = []

    if score < cfg["pass_max"]:
        action = "PASS"
    elif score < cfg["repair_max"]:
        action = "REPAIR"
    elif score < cfg["refurbish_max"]:
        action = "REFURBISH"
    else:
        action = "REPLACE"
    rules.append({
        "id": "score-band",
        "text": f"Unified severity {score:.2f} falls in the {ACTIONS[action]['label']} band.",
        "effect": action,
    })

    screen_defect = screen is not None and screen["predicted_class"] != "good"
    hw_anomaly = hardware is not None and hardware["anomaly_detected"]

    if action == "PASS" and (screen_defect or hw_anomaly):
        action = "REPAIR"
        which = "screen defect" if screen_defect else "hardware anomaly"
        rules.append({"id": "finding-floor",
                      "text": f"A {which} was detected, so the device cannot pass without action.",
                      "effect": action})

    if cfg.get("critical_override", True):
        for name, branch in (("Screen", screen), ("Hardware", hardware)):
            if branch is not None and branch["severity"]["level"] == "Critical":
                new = _escalate(action, "REPLACE")
                if new != action:
                    action = new
                    rules.append({"id": "critical-override",
                                  "text": f"{name} branch is Critical; overrides the weighted average.",
                                  "effect": action})

    review = []
    if demo:
        review.append("Demo mode: results are simulated, not produced by the trained models.")
    if screen is not None:
        if screen["confidence"] < cfg["review_confidence"]:
            review.append(f"Screen classifier confidence {screen['confidence']:.0%} is below "
                          f"{cfg['review_confidence']:.0%}.")
        if screen["predicted_class"] == "good":
            review.append("'Good' is the weakest class (about 20 training images, test F1 0.29); "
                          "confirm visually.")
    if hardware is not None:
        ratio = hardware["anomaly_score"] / hardware["threshold"]
        margin = cfg["review_threshold_margin"]
        if abs(ratio - 1.0) <= margin:
            review.append(f"Hardware anomaly score is within {margin:.0%} of the threshold.")

    return {
        "action": action,
        "label": ACTIONS[action]["label"],
        "summary": ACTIONS[action]["summary"],
        "rules": rules,
        "needs_review": bool(review),
        "review_reasons": review,
    }


__all__ = ["ACTIONS", "ORDER", "LEVELS", "fuse", "decide"]
