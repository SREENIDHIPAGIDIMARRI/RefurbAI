"""Configurable cost engine: work items per action, estimates and a value guard."""

from __future__ import annotations

from .fusion import ACTIONS, ORDER

SEVERE = ("High", "Critical")


def _screen_items(screen: dict | None, action: str) -> list[str]:
    if screen is None or screen["predicted_class"] == "good" or action == "PASS":
        return []
    cls, level = screen["predicted_class"], screen["severity"]["level"]
    replace_screen = level in SEVERE or (action == "REPLACE" and level != "Low")
    if cls == "scratch":
        if replace_screen:
            return ["screen_inspection", "screen_replacement"]
        return ["screen_polishing"] + (["screen_inspection"] if level == "Moderate" else [])
    # oil / stain are surface contamination first
    items = ["screen_cleaning"]
    if level != "Low" or cls == "stain":
        items.append("screen_inspection")
    if replace_screen and cls == "stain":
        items.append("screen_replacement")
    return items


def _hardware_items(hardware: dict | None, action: str) -> list[str]:
    if hardware is None or not hardware["anomaly_detected"] or action == "PASS":
        return []
    if hardware["severity"]["level"] in SEVERE or action == "REPLACE":
        return ["component_replacement"]
    return ["component_repair"]


def items_for(action: str, screen: dict | None, hardware: dict | None) -> list[str]:
    items = _screen_items(screen, action) + _hardware_items(hardware, action)
    if action == "REFURBISH":
        items.append("standard_refurbish")
    items.append("functional_test")
    return list(dict.fromkeys(items))


def estimate(action: str, screen: dict | None, hardware: dict | None, cfg: dict) -> dict:
    rate = cfg["labor_rate_per_hour"]
    lines = []
    for key in items_for(action, screen, hardware):
        spec = cfg["items"][key]
        cost = spec["parts"] + spec["hours"] * rate
        lines.append({"key": key, "label": spec["label"], "parts": spec["parts"],
                      "hours": spec["hours"], "cost": round(cost, 2)})
    return {"action": action, "label": ACTIONS[action]["label"],
            "items": lines, "total": round(sum(line["cost"] for line in lines), 2)}


def cost_plan(decision: dict, screen: dict | None, hardware: dict | None,
              device_value: float | None, cfg: dict) -> dict:
    """Estimate every option, then apply the repair-to-value guard to the decision."""
    value = device_value if device_value and device_value > 0 else cfg["device_value_default"]
    options = [estimate(a, screen, hardware, cfg) for a in ORDER if a != "PASS"]
    if decision["action"] == "PASS":
        options.insert(0, estimate("PASS", screen, hardware, cfg))
    chosen = next(o for o in options if o["action"] == decision["action"])
    limit = cfg["repair_to_value_limit"] * value
    uneconomic = chosen["total"] >= limit
    if uneconomic and decision["action"] in ("REPAIR", "REFURBISH"):
        decision["action"] = "REPLACE"
        decision["label"] = ACTIONS["REPLACE"]["label"]
        decision["summary"] = ACTIONS["REPLACE"]["summary"]
        decision["rules"].append({
            "id": "cost-guard",
            "text": (f"Estimated {chosen['label'].lower()} cost {chosen['total']:.0f} "
                     f"{cfg['currency']} is at or above {cfg['repair_to_value_limit']:.0%} of the "
                     f"device value ({value:.0f}); replacement is more economical."),
            "effect": "REPLACE",
        })
        chosen = next(o for o in options if o["action"] == "REPLACE")
    return {
        "currency": cfg["currency"],
        "device_value": value,
        "value_limit": round(limit, 2),
        "options": options,
        "recommended": chosen["action"],
        "recommended_total": chosen["total"],
        "uneconomic_repair": uneconomic,
    }
