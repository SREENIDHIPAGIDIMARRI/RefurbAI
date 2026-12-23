"""API smoke test in demo mode (no TensorFlow or trained artifacts required)."""

import io
import os
import tempfile

import numpy as np
import pytest
from PIL import Image

os.environ["ENGINE_MODE"] = "demo"
os.environ["DATA_DIR"] = tempfile.mkdtemp()
os.environ["MONGO_URL"] = ""
os.environ["LLM_ENABLED"] = "false"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)


def png(seed: int) -> bytes:
    rng = np.random.default_rng(seed)
    arr = (rng.random((300, 200, 3)) * 60 + 100).astype(np.uint8)
    arr[100:140, 40:160] = 250  # a bright streak
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "PNG")
    return buf.getvalue()


def test_health_reports_demo():
    body = client.get("/api/health").json()
    assert body["engine"]["mode"] == "demo"
    assert body["store"] == "file"


def test_full_inspection_roundtrip():
    r = client.post("/api/inspections",
                    files={"screen_image": ("s.png", png(1), "image/png"),
                           "hardware_image": ("h.png", png(2), "image/png")},
                    data={"device_label": "Pixel test", "device_value": "250"})
    assert r.status_code == 200, r.text
    doc = r.json()
    assert doc["decision"]["action"] in ("PASS", "REPAIR", "REFURBISH", "REPLACE")
    assert doc["decision"]["needs_review"]  # demo mode always asks for review
    assert doc["explanation"]["source"] == "template"
    assert doc["explanation"]["headline"].startswith("[Simulated]")
    assert len(doc["screen"]["xai"]["grid"]) == 7
    assert client.get(doc["screen"]["xai"]["heat_layer"]).status_code == 200

    fb = client.post(f"/api/inspections/{doc['id']}/feedback",
                     json={"verdict": "corrected", "corrected_action": "REPAIR", "engineer": "QA"})
    assert fb.status_code == 200
    stats = client.get("/api/stats").json()
    assert stats["total"] == 1 and stats["reviewed"] == 1

    listed = client.get("/api/inspections").json()
    assert listed[0]["review_status"] == "corrected"


def test_requires_an_image():
    assert client.post("/api/inspections", data={"device_label": "x"}).status_code == 422


def test_rejects_non_image():
    r = client.post("/api/inspections", files={"screen_image": ("a.txt", b"hello", "text/plain")})
    assert r.status_code == 415


@pytest.mark.parametrize("payload", [
    {"decision": {"repair_max": 0.9, "refurbish_max": 0.5}},
    {"fusion": {"mobile_weight": 0, "mvtec_weight": 0}},
])
def test_settings_validation(payload):
    assert client.put("/api/settings", json=payload).status_code == 422


def test_settings_update_and_reset():
    assert client.put("/api/settings", json={"fusion": {"mobile_weight": 0.7}}).json()["fusion"]["mobile_weight"] == 0.7
    assert client.post("/api/settings/reset").json()["fusion"]["mobile_weight"] == 0.6
