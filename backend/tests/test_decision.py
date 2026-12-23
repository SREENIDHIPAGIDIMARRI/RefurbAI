import numpy as np
import pytest

from app.config import default_settings, merge_settings
from app.engine import cost, fusion, severity
from app.engine.artifacts import Reference, chi2_quantile

S = default_settings()
BANDS = S["severity_bands"]


def screen(cls="scratch", conf=0.99, area=20.0):
    sev = severity.mobile_severity(cls, conf, area, S["mobile"], BANDS)
    return {"predicted_class": cls, "confidence": conf, "severity": sev,
            "localization": {"affected_area_percent": area, "regions": []}}


def hardware(score=300.0, threshold=194.47, area=10.0, max_spatial=400.0, p99=157.0):
    detected = score >= threshold
    sev = severity.mvtec_severity(score, threshold, detected, area, max_spatial, p99, S["mvtec"], BANDS)
    return {"anomaly_detected": detected, "anomaly_score": score, "threshold": threshold,
            "severity": sev, "localization": {"affected_area_percent": area, "regions": []}}


def run(s=None, h=None, value=None):
    f = fusion.fuse(s, h, S["fusion"], BANDS)
    d = fusion.decide(f, s, h, S["decision"])
    c = cost.cost_plan(d, s, h, value, S["cost"])
    return f, d, c


def test_scratch_can_reach_critical():
    # Notebook bug: the >= 50 branch was unreachable for scratches.
    assert screen("scratch", 0.99, 70)["severity"]["level"] == "Critical"


def test_severity_is_monotonic_in_area():
    scores = [screen("scratch", 0.9, a)["severity"]["score"] for a in (1, 10, 30, 50, 80)]
    assert scores == sorted(scores)


def test_low_and_critical_do_not_collapse_to_zero():
    # Notebook bug: normalize_mobile_severity mapped "Low"/"Critical" to 0.0.
    low, crit = screen("scratch", 0.95, 3), screen("scratch", 0.95, 80)
    assert low["severity"]["level"] == "Low" and low["severity"]["score"] > 0
    assert crit["severity"]["score"] > 0.8


def test_oil_is_less_severe_than_scratch_at_equal_area():
    assert screen("oil", 0.9, 40)["severity"]["score"] < screen("scratch", 0.9, 40)["severity"]["score"]


def test_good_screen_is_zero():
    assert screen("good", 0.9, 30)["severity"]["score"] == 0.0


def test_below_threshold_hardware_is_none():
    h = hardware(score=150.0, area=25.0)
    assert not h["anomaly_detected"]
    assert h["severity"]["level"] == "None"
    assert h["severity"]["score"] < BANDS["none"]


def test_clean_device_passes():
    _, d, _ = run(screen("good", 0.97, 0), hardware(score=120.0, area=0, max_spatial=100))
    assert d["action"] == "PASS"


def test_detected_defect_cannot_pass():
    s = screen("oil", 0.60, 0)
    assert s["severity"]["score"] < S["decision"]["pass_max"]  # would fall in the Pass band
    _, d, _ = run(s)
    assert d["action"] == "REPAIR"
    assert any(r["id"] == "finding-floor" for r in d["rules"])


def test_weights_renormalize_with_one_branch():
    f, _, _ = run(h=hardware())
    assert f["weights"] == {"mvtec": 1.0}
    assert f["unified_score"] == pytest.approx(f["mvtec_normalized"])


def test_weighted_fusion_matches_configured_weights():
    s, h = screen("scratch", 0.9, 25), hardware()
    f, _, _ = run(s, h)
    expected = 0.6 * s["severity"]["score"] + 0.4 * h["severity"]["score"]
    assert f["unified_score"] == pytest.approx(expected)


def test_critical_branch_overrides_average():
    s = screen("good", 0.99, 0)
    h = hardware(score=900.0, area=60, max_spatial=2000)
    assert h["severity"]["level"] == "Critical"
    _, d, _ = run(s, h)
    assert d["action"] == "REPLACE"
    assert any(r["id"] == "critical-override" for r in d["rules"])


def test_cost_guard_escalates_uneconomic_repair():
    _, d, c = run(screen("scratch", 0.9, 25), hardware(score=250, area=5, max_spatial=200), value=60)
    assert c["uneconomic_repair"]
    assert d["action"] == "REPLACE"
    assert any(r["id"] == "cost-guard" for r in d["rules"])


def test_review_flags():
    _, d, _ = run(screen("good", 0.55, 0), hardware(score=200.0, area=0, max_spatial=100))
    reasons = " ".join(d["review_reasons"])
    assert d["needs_review"]
    assert "confidence" in reasons and "within" in reasons and "weakest" in reasons


def test_reference_distance_matches_sklearn_definition():
    rng = np.random.default_rng(0)
    x = rng.normal(size=(500, 5))
    loc, cov = x.mean(0), np.cov(x, rowvar=False)
    ref = Reference(loc, np.linalg.inv(cov))
    d = x[:3] - loc
    expected = np.array([v @ np.linalg.inv(cov) @ v for v in d])
    assert np.allclose(ref.distance(x[:3]), expected)


def test_chi2_quantile_close_to_known_value():
    assert chi2_quantile(121) == pytest.approx(160.12, rel=0.002)  # simulated 99th pct


def test_merge_settings_ignores_unknown_keys():
    merged = merge_settings(S, {"fusion": {"mobile_weight": 0.5}, "bogus": 1})
    assert merged["fusion"]["mobile_weight"] == 0.5 and "bogus" not in merged
