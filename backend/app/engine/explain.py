"""Natural-language inspection report (project summary, section 12).

The LLM is not a detector: it only receives the structured outputs of the
vision models and the decision engine. When no Anthropic credentials are
configured, or the call fails, a deterministic template writes the same fields.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone

from pydantic import BaseModel, Field

from .. import config

log = logging.getLogger(__name__)


class Narrative(BaseModel):
    headline: str = Field(description="One sentence stating the decision and the main reason.")
    summary: str = Field(description="2-4 sentence plain-language summary for a repair engineer.")
    screen_assessment: str = Field(description="What the screen branch found, or 'Not inspected.'")
    hardware_assessment: str = Field(description="What the hardware branch found, or 'Not inspected.'")
    decision_rationale: str = Field(description="Why this action, citing scores, rules and cost.")
    risks: list[str] = Field(description="Uncertainties and model limitations that apply to this case.")
    next_steps: list[str] = Field(description="Ordered, concrete actions for the engineer.")


SYSTEM_PROMPT = """You write inspection reports for smartphone refurbishment engineers.

You receive JSON produced by two vision models and a rule-based decision engine:
- Screen branch: EfficientNetB0 classifier (good/oil/scratch/stain) with Grad-CAM localization.
- Hardware branch: EfficientNetB0 features + PCA + Mahalanobis distance against a
  normality reference built from MVTec AD normal images, with a spatial anomaly map.
- Fusion: weighted average of the two normalized severities, then score bands and
  override rules pick Pass / Repair / Refurbish / Replace, with a cost estimate.

Write for a technician at a bench: specific, calm, no marketing language.
Only state facts present in the JSON; never invent measurements, part names or
causes. Quote the numbers that matter (confidence, affected area, score vs
threshold, unified severity, cost). Grad-CAM shows where the classifier looked,
which is an approximate location, not a measured defect boundary - say so when
area drives the decision. Known model limits to mention when relevant: the
'good' screen class had about 20 training images (test F1 0.29); the pooled
hardware detector has ROC-AUC 0.68, so near-threshold hardware results are weak
evidence. If mode is "demo", state plainly that the results are simulated."""


def _compact(inspection: dict) -> dict:
    """Strip image URLs and grids; keep what the narrative needs."""
    def branch(b: dict | None, keys: tuple[str, ...]) -> dict | None:
        if b is None:
            return None
        out = {k: b.get(k) for k in keys}
        loc = dict(b["localization"])
        loc["regions"] = len(loc.get("regions", []))
        out["localization"] = loc
        out["severity"] = b["severity"]
        return out

    return {
        "mode": inspection["mode"],
        "device": inspection.get("device"),
        "screen": branch(inspection["screen"], ("predicted_class", "confidence", "probabilities")),
        "hardware": branch(inspection["hardware"], ("anomaly_detected", "anomaly_score", "threshold",
                                                    "score_ratio", "category", "reference")),
        "fusion": inspection["fusion"],
        "decision": inspection["decision"],
        "cost": {k: inspection["cost"][k] for k in ("currency", "device_value", "recommended",
                                                     "recommended_total", "uneconomic_repair")},
        "recommendations": [r["text"] for r in inspection["recommendations"]],
    }


def template_narrative(inspection: dict) -> Narrative:
    s, h, f, d, c = (inspection["screen"], inspection["hardware"], inspection["fusion"],
                     inspection["decision"], inspection["cost"])
    if s is None:
        screen_txt = "Not inspected."
    elif s["predicted_class"] == "good":
        screen_txt = f"No screen defect detected (confidence {s['confidence']:.1%})."
    else:
        screen_txt = (f"{s['predicted_class'].capitalize()} detected with {s['confidence']:.1%} confidence. "
                      f"Grad-CAM marks about {s['localization']['affected_area_percent']:.1f}% of the screen "
                      f"({len(s['localization']['regions'])} region(s)); severity {s['severity']['level']} "
                      f"({s['severity']['score']:.2f}).")
    if h is None:
        hw_txt = "Not inspected."
    else:
        cat = f" Reference: {h['category']}." if h.get("category") else ""
        hw_txt = (f"Anomaly score {h['anomaly_score']:.1f} vs threshold {h['threshold']:.1f} "
                  f"({h['score_ratio']:.2f}x) - {'anomaly detected' if h['anomaly_detected'] else 'within normal range'}. "
                  f"{h['localization']['affected_area_percent']:.1f}% of the image exceeds the spatial limit; "
                  f"severity {h['severity']['level']} ({h['severity']['score']:.2f}).{cat}")
    rationale = " ".join(r["text"] for r in d["rules"])
    rationale += (f" Estimated cost of the recommended path: {c['recommended_total']:.0f} {c['currency']}.")
    risks = list(d["review_reasons"])
    if s is not None:
        risks.append("Grad-CAM area is an approximate attention region, not a measured defect outline.")
    if h is not None:
        risks.append("The hardware reference is trained on MVTec AD objects, not phone internals; "
                     "treat it as an indicator for component inspection.")
    headline = f"{d['label']}: unified severity {f['unified_score']:.2f} ({f['unified_level']})."
    if inspection["mode"] == "demo":
        headline = "[Simulated] " + headline
    summary = (f"{d['summary']} " + (screen_txt if s else "") + (" " + hw_txt if h else "")).strip()
    return Narrative(
        headline=headline, summary=summary, screen_assessment=screen_txt,
        hardware_assessment=hw_txt, decision_rationale=rationale.strip(), risks=risks,
        next_steps=[r["text"] for r in inspection["recommendations"]][:6],
    )


def _client():
    # In a server container credentials come from the environment.
    if not config.LLM_ENABLED or not (os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN")):
        return None
    try:
        import anthropic
    except ImportError:
        return None
    try:
        return anthropic.Anthropic()
    except Exception:  # noqa: BLE001 - missing credentials
        return None


def llm_available() -> bool:
    return _client() is not None


def generate(inspection: dict) -> dict:
    """Return an explanation record; falls back to the template on any failure."""
    now = datetime.now(timezone.utc).isoformat()
    client = _client()
    error = None
    if client is not None:
        try:
            response = client.messages.parse(
                model=config.LLM_MODEL,
                max_tokens=16000,
                system=SYSTEM_PROMPT,
                messages=[{
                    "role": "user",
                    "content": "Write the inspection report for this result:\n\n"
                               + json.dumps(_compact(inspection), indent=2),
                }],
                output_format=Narrative,
            )
            if response.stop_reason == "refusal" or response.parsed_output is None:
                error = f"LLM returned no report (stop_reason={response.stop_reason})"
            else:
                return {"source": "llm", "model": response.model, "generated_at": now,
                        **response.parsed_output.model_dump()}
        except Exception as exc:  # noqa: BLE001 - network/auth/rate-limit: use template
            log.warning("LLM explanation failed: %s", exc)
            error = str(exc)
    record = {"source": "template", "model": None, "generated_at": now,
              **template_narrative(inspection).model_dump()}
    if error:
        record["llm_error"] = error[:300]
    return record
