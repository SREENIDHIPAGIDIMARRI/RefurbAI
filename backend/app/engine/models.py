"""Model branches. Live branches need TensorFlow; demo branches only numpy/cv2.

Every branch returns raw model evidence; localization, severity and fusion are
applied uniformly in pipeline.py.
"""

from __future__ import annotations

import hashlib
import logging
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from ..config import MOBILE_CLASSES
from .artifacts import MvtecBundle

log = logging.getLogger(__name__)

INPUT_SIZE = (224, 224)


@dataclass
class ScreenEvidence:
    probabilities: np.ndarray  # (4,)
    cam: np.ndarray  # (7, 7) in [0, 1]
    target_layer: str


@dataclass
class HardwareEvidence:
    anomaly_score: float
    threshold: float
    spatial: np.ndarray  # (7, 7) squared Mahalanobis per location
    spatial_p99: float
    category: str | None
    category_distances: dict[str, float] | None
    reference: str  # "pooled" | "per-category"


def _tf_resize(tf, rgb: np.ndarray):
    """Same preprocessing as training: bilinear resize, raw 0-255 float32.

    EfficientNet's preprocess_input is a pass-through; rescaling and
    normalization live inside the Keras model.
    """
    x = tf.image.resize(tf.convert_to_tensor(rgb), INPUT_SIZE)
    return tf.expand_dims(tf.cast(x, tf.float32), 0)


class LiveMobileBranch:
    """Fine-tuned EfficientNetB0 classifier + Grad-CAM on `top_conv`."""

    def __init__(self, model_path: Path):
        import tensorflow as tf

        self.tf = tf
        self.model = tf.keras.models.load_model(model_path, compile=False)
        base = self.model.get_layer("efficientnetb0")
        target = base.get_layer("top_conv")
        self.grad_model = tf.keras.Model(base.input, [target.output, base.output])
        try:
            self.augmentation = self.model.get_layer("mobile_augmentation")
        except ValueError:
            self.augmentation = None
        self.head = [self.model.get_layer(n) for n in (
            "global_average_pooling", "dropout", "feature_dense", "feature_dropout",
            "defect_classification")]

    def analyze(self, rgb: np.ndarray) -> ScreenEvidence:
        tf = self.tf
        x = _tf_resize(tf, rgb)
        if self.augmentation is not None:
            x = self.augmentation(x, training=False)
        with tf.GradientTape() as tape:
            conv, h = self.grad_model(x, training=False)
            tape.watch(conv)
            for layer in self.head:
                h = layer(h, training=False) if "dropout" in layer.name else layer(h)
            idx = tf.argmax(h[0])
            class_score = h[0, idx]
        grads = tape.gradient(class_score, conv)
        weights = tf.reduce_mean(grads, axis=(0, 1, 2))
        cam = tf.maximum(tf.reduce_sum(conv[0] * weights, axis=-1), 0)
        cam = (cam / (tf.reduce_max(cam) + 1e-8)).numpy()
        return ScreenEvidence(probabilities=h[0].numpy().astype(float), cam=cam,
                              target_layer="efficientnetb0/top_conv")


class LiveHardwareBranch:
    """Frozen ImageNet EfficientNetB0 features -> scaler -> PCA -> Mahalanobis."""

    def __init__(self, bundle: MvtecBundle):
        import tensorflow as tf

        self.tf = tf
        self.bundle = bundle
        base = tf.keras.applications.EfficientNetB0(
            include_top=False, weights="imagenet", input_shape=(*INPUT_SIZE, 3))
        base.trainable = False
        self.extractor = base

    def categories(self) -> list[str]:
        return sorted(self.bundle.categories)

    def analyze(self, rgb: np.ndarray, category: str | None = None) -> HardwareEvidence:
        b = self.bundle
        fmap = self.extractor(_tf_resize(self.tf, rgb), training=False).numpy()[0]  # 7x7x1280
        h, w, c = fmap.shape
        global_pca = b.project(fmap.mean(axis=(0, 1)))
        spatial_pca = b.project(fmap.reshape(-1, c))

        distances = None
        if b.categories:
            distances = {name: float(np.linalg.norm(global_pca[0] - m.centroid))
                         for name, m in b.categories.items()}
            if category not in b.categories:
                category = min(distances, key=distances.get)
            m = b.categories[category]
            return HardwareEvidence(
                anomaly_score=float(m.global_ref.distance(global_pca)[0]),
                threshold=m.threshold,
                spatial=m.spatial_ref.distance(spatial_pca).reshape(h, w),
                spatial_p99=m.spatial_p99, category=category,
                category_distances=distances, reference="per-category")

        return HardwareEvidence(
            anomaly_score=float(b.global_ref.distance(global_pca)[0]),
            threshold=b.threshold,
            spatial=b.spatial_ref.distance(spatial_pca).reshape(h, w),
            spatial_p99=b.spatial_p99, category=None, category_distances=None,
            reference="pooled")


# --------------------------------------------------------------------------
# Demo branches: deterministic simulations for running the UI without models.
# Every result they produce is flagged as simulated in the API and the UI.
# --------------------------------------------------------------------------

def _seed(rgb: np.ndarray) -> np.random.Generator:
    digest = hashlib.sha1(cv2.resize(rgb, (32, 32)).tobytes()).digest()
    return np.random.default_rng(int.from_bytes(digest[:8], "little"))


def _saliency7(rgb: np.ndarray) -> np.ndarray:
    """Local-contrast saliency pooled to 7x7 (a stand-in for a learned map)."""
    gray = cv2.cvtColor(cv2.resize(rgb, INPUT_SIZE), cv2.COLOR_RGB2GRAY).astype(np.float32)
    lap = np.abs(cv2.Laplacian(cv2.GaussianBlur(gray, (5, 5), 0), cv2.CV_32F))
    grid = cv2.resize(lap, (7, 7), interpolation=cv2.INTER_AREA)
    grid -= grid.min()
    return grid / (grid.max() + 1e-8)


class DemoMobileBranch:
    def analyze(self, rgb: np.ndarray) -> ScreenEvidence:
        rng = _seed(rgb)
        logits = rng.normal(0, 1, len(MOBILE_CLASSES))
        logits[rng.integers(1, len(MOBILE_CLASSES))] += 3.0
        probs = np.exp(logits) / np.exp(logits).sum()
        return ScreenEvidence(probabilities=probs, cam=_saliency7(rgb), target_layer="simulated")


class DemoHardwareBranch:
    THRESHOLD = 194.46945042943995  # notebook's F1-optimized threshold
    P99 = 157.4

    def categories(self) -> list[str]:
        return []

    def analyze(self, rgb: np.ndarray, category: str | None = None) -> HardwareEvidence:
        rng = _seed(rgb)
        sal = _saliency7(rgb)
        score = float(rng.uniform(0.55, 2.2) * self.THRESHOLD)
        spatial = self.P99 * (0.35 + sal * rng.uniform(0.8, 2.6))
        return HardwareEvidence(anomaly_score=score, threshold=self.THRESHOLD, spatial=spatial,
                                spatial_p99=self.P99, category=None, category_distances=None,
                                reference="simulated")
