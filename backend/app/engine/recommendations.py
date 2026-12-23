"""Recommendation text, ported from the notebook's mobile/MVTec/unified engines."""

from __future__ import annotations

_SCRATCH = {
    "Low": [
        "Perform visual inspection of scratch depth.",
        "Minor cosmetic treatment may be sufficient; screen replacement is generally not required.",
    ],
    "Moderate": [
        "Inspect scratch depth and impact on display visibility.",
        "Consider cosmetic restoration or polishing if appropriate.",
        "If the scratch affects usability, evaluate screen replacement.",
    ],
    "High": [
        "Perform detailed display and touchscreen inspection.",
        "Evaluate screen replacement; check for underlying panel or touch-layer damage.",
    ],
    "Critical": [
        "Screen replacement should be strongly considered.",
        "Check display, touch response and underlying panel integrity.",
    ],
}
_OIL = [
    "Clean the screen using a display-safe cleaning process, then reinspect.",
    "Screen replacement should not be considered unless additional damage exists.",
]
_STAIN = [
    "Perform display-safe cleaning and reinspection.",
    "Determine whether the stain is surface-level or internal (possible liquid ingress).",
    "If persistent, inspect the display panel and check display uniformity.",
]
_MVTEC = {
    "Low": ["Clean and inspect the affected component; no major replacement is indicated."],
    "Moderate": [
        "Perform detailed inspection of the affected region.",
        "Clean or restore the component and verify mechanical and functional integrity.",
    ],
    "High": [
        "Assess whether the damaged component can be restored.",
        "Consider component-level repair or replacement.",
    ],
    "Critical": [
        "Do not proceed directly to resale; perform detailed structural inspection.",
        "Evaluate component replacement and check for secondary damage.",
        "Reject the unit if safe or reliable refurbishment is not feasible.",
    ],
}


def build(screen: dict | None, hardware: dict | None, fusion: dict, decision: dict) -> list[dict]:
    recs: list[dict] = []

    def add(text: str, source: str, priority: str = "normal") -> None:
        if all(r["text"] != text for r in recs):
            recs.append({"text": text, "source": source, "priority": priority})

    if screen is not None:
        cls, level = screen["predicted_class"], screen["severity"]["level"]
        if cls == "good":
            add("No visible screen defect requiring repair.", "screen")
        elif cls == "scratch":
            for t in _SCRATCH.get(level, _SCRATCH["Low"]):
                add(t, "screen", "high" if level in ("High", "Critical") else "normal")
        elif cls == "oil":
            for t in _OIL:
                add(t, "screen")
        elif cls == "stain":
            for t in _STAIN:
                add(t, "screen")
        area = screen["localization"]["affected_area_percent"]
        if cls != "good" and area >= 30:
            add("Large affected screen area; prioritize display replacement evaluation.", "screen", "high")

    if hardware is not None:
        if hardware["anomaly_detected"]:
            for t in _MVTEC.get(hardware["severity"]["level"], _MVTEC["Low"]):
                add(t, "hardware", "high" if hardware["severity"]["level"] in ("High", "Critical") else "normal")
            area = hardware["localization"]["affected_area_percent"]
            if area >= 30:
                add("Large anomalous area; prioritize component replacement evaluation.", "hardware", "high")
            elif area >= 10:
                add("Moderate anomalous area; perform a detailed refurbishment assessment.", "hardware")
        else:
            add("No hardware anomaly above threshold; proceed with standard functional testing.", "hardware")

    if fusion["unified_level"] in ("High", "Critical") or decision["action"] == "REPLACE":
        add("Perform a complete device functional inspection before resale.", "unified", "high")
    if decision["needs_review"]:
        add("Engineer confirmation required before acting on this result.", "unified", "high")
    add("Run full functional testing (display, touch, buttons, sensors) before release.", "unified")
    return recs
