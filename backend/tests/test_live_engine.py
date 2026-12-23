"""Live (TensorFlow) engine test with stand-in artifacts.

Builds a classifier with the notebook's exact architecture and layer names
(untrained weights) and a synthetic MVTec bundle, then runs the real engine.
Skipped where TensorFlow is not installed; runs in Colab or a Python 3.12 venv
with requirements-ml.txt:

    cd backend && python -m pytest -q
"""

import io
import os
import tempfile
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

tf = pytest.importorskip("tensorflow")


def build_mobile_model(path: Path) -> "tf.keras.Model":
    from tensorflow import keras
    from tensorflow.keras import layers

    aug = keras.Sequential([layers.RandomFlip("horizontal"), layers.RandomRotation(0.05)],
                           name="mobile_augmentation")
    base = keras.applications.EfficientNetB0(include_top=False, weights=None, input_shape=(224, 224, 3))
    inputs = keras.Input((224, 224, 3), name="image")
    x = aug(inputs)
    x = base(x, training=False)
    x = layers.GlobalAveragePooling2D(name="global_average_pooling")(x)
    x = layers.Dropout(0.3, name="dropout")(x)
    x = layers.Dense(128, activation="relu", name="feature_dense")(x)
    x = layers.Dropout(0.3, name="feature_dropout")(x)
    out = layers.Dense(4, activation="softmax", name="defect_classification")(x)
    model = keras.Model(inputs, out)
    path.parent.mkdir(parents=True, exist_ok=True)
    model.save(path)
    return model


def build_bundle(path: Path, per_category: bool) -> None:
    rng = np.random.default_rng(0)
    q, _ = np.linalg.qr(rng.normal(size=(1280, 121)))
    arrays = {
        "scaler_mean": rng.normal(0, 0.1, 1280), "scaler_scale": np.full(1280, 0.4),
        "pca_mean": np.zeros(1280), "pca_components": q.T,
        "global_location": np.zeros(121), "global_precision": np.eye(121) / 5.0,
        "threshold": np.array(194.47),
        "spatial_location": np.zeros(121), "spatial_precision": np.eye(121) / 5.0,
        "spatial_p99": np.array(160.0),
    }
    if per_category:
        arrays["categories"] = np.array(["bottle", "screw"])
        for i, cat in enumerate(["bottle", "screw"]):
            p = f"cat__{cat}__"
            arrays |= {p + "centroid": np.full(121, float(i)), p + "location": np.zeros(121),
                       p + "precision": np.eye(121) / 4.0, p + "threshold": np.array(150.0 + i),
                       p + "spatial_location": np.zeros(121), p + "spatial_precision": np.eye(121) / 4.0,
                       p + "spatial_p99": np.array(140.0)}
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, **arrays)


def jpeg(seed: int) -> bytes:
    arr = (np.random.default_rng(seed).random((320, 240, 3)) * 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "JPEG")
    return buf.getvalue()


@pytest.fixture(scope="module", params=[False, True], ids=["pooled", "per-category"])
def engine(request):
    root = Path(tempfile.mkdtemp())
    model = build_mobile_model(root / "models/mobile/FINAL_mobile_defect_classifier.keras")
    build_bundle(root / "models/mvtec/mvtec_bundle.npz", per_category=request.param)
    os.environ.update(ARTIFACTS_DIR=str(root / "models"), DATA_DIR=str(root / "data"), ENGINE_MODE="live")
    import importlib

    from app import config
    importlib.reload(config)
    from app.engine import pipeline
    importlib.reload(pipeline)
    eng = pipeline.Engine()
    return eng, model, request.param


def test_engine_loads_live(engine):
    eng, _, per_cat = engine
    info = eng.info()
    assert info["mode"] == "live", info
    assert info["mvtec_reference"] == ("per-category" if per_cat else "pooled")


def test_gradcam_head_matches_model_predict(engine):
    eng, model, _ = engine
    rgb = np.asarray(Image.open(io.BytesIO(jpeg(1))).convert("RGB"))
    ev = eng.mobile.analyze(rgb)
    x = tf.expand_dims(tf.image.resize(rgb, (224, 224)), 0)
    expected = model.predict(x, verbose=0)[0]
    assert np.allclose(ev.probabilities, expected, atol=1e-5)
    assert ev.cam.shape == (7, 7) and 0 <= ev.cam.min() and ev.cam.max() <= 1.0 + 1e-6


def test_full_live_inspection(engine):
    eng, _, per_cat = engine
    from app.config import default_settings
    doc = eng.inspect(screen_bytes=jpeg(2), hardware_bytes=jpeg(3), device={"label": "t", "value": 300},
                      settings=default_settings())
    assert doc["mode"] == "live"
    assert doc["decision"]["action"] in {"PASS", "REPAIR", "REFURBISH", "REPLACE"}
    hw = doc["hardware"]
    assert np.array(hw["xai"]["grid"]).shape == (7, 7)
    assert (hw["category"] is not None) == per_cat
    assert sum(doc["screen"]["probabilities"].values()) == pytest.approx(1.0, abs=1e-4)


def test_bundle_scoring_matches_sklearn():
    sk = pytest.importorskip("sklearn.covariance")
    from app.engine.artifacts import Reference

    x = np.random.default_rng(1).normal(size=(400, 6))
    lw = sk.LedoitWolf().fit(x)
    ref = Reference(lw.location_, lw.get_precision())
    assert np.allclose(ref.distance(x[:5]), lw.mahalanobis(x[:5]))
