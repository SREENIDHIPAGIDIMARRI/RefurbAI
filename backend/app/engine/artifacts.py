"""Locate and load trained artifacts.

Expected layout under ARTIFACTS_DIR (mirrors the notebook's Google Drive
`smartphone_refurbishment_ai/models` folder, so it can be copied as-is):

    mobile/FINAL_mobile_defect_classifier.keras
    mvtec/mvtec_bundle.npz                                  (preferred: notebook export cell)
    mvtec/features/mvtec_feature_scaler.pkl                 (legacy fallback, needs scikit-learn)
    mvtec/features/mvtec_pca.pkl
    mvtec/features/mvtec_normality_reference.pkl
    mvtec/features/mvtec_anomaly_threshold.json
    mvtec/localization/mvtec_spatial_normality_reference.pkl
    evaluation/*.json                                       (optional, shown on the model card)
"""

from __future__ import annotations

import json
import logging
import math
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

log = logging.getLogger(__name__)

MOBILE_MODEL_REL = Path("mobile/FINAL_mobile_defect_classifier.keras")
BUNDLE_REL = Path("mvtec/mvtec_bundle.npz")


def chi2_quantile(df: int, p: float = 0.99) -> float:
    """Wilson-Hilferty approximation of the chi-square quantile.

    Squared Mahalanobis distances of Gaussian data follow chi2(df); used only as
    a calibration fallback when the export cell's empirical percentile is absent.
    """
    z = {0.95: 1.6449, 0.99: 2.3263, 0.999: 3.0902}[p]
    a = 2.0 / (9.0 * df)
    return df * (1 - a + z * math.sqrt(a)) ** 3


@dataclass
class Reference:
    """A Gaussian normality reference in PCA space (squared Mahalanobis)."""

    location: np.ndarray
    precision: np.ndarray

    def distance(self, x: np.ndarray) -> np.ndarray:
        d = np.atleast_2d(x) - self.location
        return np.einsum("ij,jk,ik->i", d, self.precision, d)


@dataclass
class CategoryModel:
    name: str
    centroid: np.ndarray
    global_ref: Reference
    threshold: float
    spatial_ref: Reference
    spatial_p99: float


@dataclass
class MvtecBundle:
    scaler_mean: np.ndarray
    scaler_scale: np.ndarray
    pca_mean: np.ndarray
    pca_components: np.ndarray
    global_ref: Reference
    threshold: float
    spatial_ref: Reference
    spatial_p99: float
    spatial_p99_source: str
    categories: dict[str, CategoryModel] = field(default_factory=dict)
    source: str = "npz"

    def project(self, features: np.ndarray) -> np.ndarray:
        """StandardScaler -> PCA, identical to the fitted sklearn objects."""
        z = (np.atleast_2d(features) - self.scaler_mean) / self.scaler_scale
        return (z - self.pca_mean) @ self.pca_components.T

    @property
    def n_components(self) -> int:
        return int(self.pca_components.shape[0])


def _load_npz(path: Path) -> MvtecBundle:
    z = np.load(path, allow_pickle=False)
    n_comp = int(z["pca_components"].shape[0])
    has_p99 = "spatial_p99" in z.files
    categories: dict[str, CategoryModel] = {}
    if "categories" in z.files:
        for name in [str(c) for c in z["categories"]]:
            k = f"cat__{name}__"
            categories[name] = CategoryModel(
                name=name,
                centroid=z[k + "centroid"],
                global_ref=Reference(z[k + "location"], z[k + "precision"]),
                threshold=float(z[k + "threshold"]),
                spatial_ref=Reference(z[k + "spatial_location"], z[k + "spatial_precision"]),
                spatial_p99=float(z[k + "spatial_p99"]),
            )
    return MvtecBundle(
        scaler_mean=z["scaler_mean"],
        scaler_scale=z["scaler_scale"],
        pca_mean=z["pca_mean"],
        pca_components=z["pca_components"],
        global_ref=Reference(z["global_location"], z["global_precision"]),
        threshold=float(z["threshold"]),
        spatial_ref=Reference(z["spatial_location"], z["spatial_precision"]),
        spatial_p99=float(z["spatial_p99"]) if has_p99 else chi2_quantile(n_comp),
        spatial_p99_source="empirical" if has_p99 else "chi2-approximation",
        categories=categories,
        source="npz",
    )


def _load_legacy(root: Path) -> MvtecBundle:
    import joblib  # scikit-learn objects

    feat = root / "mvtec" / "features"
    scaler = joblib.load(feat / "mvtec_feature_scaler.pkl")
    pca = joblib.load(feat / "mvtec_pca.pkl")
    ref = joblib.load(feat / "mvtec_normality_reference.pkl")
    spatial = joblib.load(root / "mvtec" / "localization" / "mvtec_spatial_normality_reference.pkl")
    threshold = float(json.loads((feat / "mvtec_anomaly_threshold.json").read_text())["threshold"])
    g_cov, s_cov = ref["covariance_model"], spatial["covariance_model"]
    n_comp = int(pca.n_components_)
    return MvtecBundle(
        scaler_mean=np.asarray(scaler.mean_, np.float64),
        scaler_scale=np.asarray(scaler.scale_, np.float64),
        pca_mean=np.asarray(pca.mean_, np.float64),
        pca_components=np.asarray(pca.components_, np.float64),
        global_ref=Reference(np.asarray(g_cov.location_), np.asarray(g_cov.get_precision())),
        threshold=threshold,
        spatial_ref=Reference(np.asarray(s_cov.location_), np.asarray(s_cov.get_precision())),
        spatial_p99=chi2_quantile(n_comp),
        spatial_p99_source="chi2-approximation",
        source="legacy-pickles",
    )


def load_mvtec_bundle(root: Path) -> MvtecBundle | None:
    if (root / BUNDLE_REL).exists():
        return _load_npz(root / BUNDLE_REL)
    if (root / "mvtec" / "features" / "mvtec_pca.pkl").exists():
        try:
            return _load_legacy(root)
        except Exception:  # noqa: BLE001 - reported via /api/health
            log.exception("Legacy MVTec pickles found but could not be loaded")
            raise
    return None


def load_evaluation(root: Path) -> dict:
    """Optional evaluation JSONs written by the notebook."""
    out = {}
    # When ARTIFACTS_DIR is the Drive `models/` folder, results live in its sibling `results/`.
    results = root.parent / "results"
    for name, key, sub in (("FINAL_mobile_evaluation.json", "mobile", "mobile"),
                           ("FINAL_mvtec_evaluation_optimized.json", "mvtec", "mvtec"),
                           ("mvtec_per_category_evaluation.json", "mvtec_per_category", "mvtec")):
        for candidate in (root / "evaluation" / name, root / name, results / sub / name):
            if candidate.exists():
                try:
                    out[key] = json.loads(candidate.read_text())
                except ValueError:
                    log.warning("Could not parse %s", candidate)
                break
    return out
