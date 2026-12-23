"""Model-card figures recorded in new_ml (4).ipynb.

Used when the evaluation JSONs are not present in ARTIFACTS_DIR/evaluation.
"""

MOBILE = {
    "name": "MobileDefectEfficientNetB0",
    "file": "FINAL_mobile_defect_classifier.keras",
    "backbone": "EfficientNetB0 (ImageNet), fine-tuned",
    "task": "Supervised 4-class screen-defect classification",
    "input": "224 x 224 x 3",
    "classes": ["good", "oil", "scratch", "stain"],
    "split": {"train": 854, "validation": 183, "test": 183},
    "training": "Phase 1 frozen backbone + class weights; phase 2 fine-tuning (notebook STEP 200-218)",
    "test_accuracy": 0.9454,
    "macro_f1": 0.7901,
    "weighted_f1": 0.9472,
    "per_class": {
        "good": {"precision": 0.2500, "recall": 0.3333, "f1": 0.2857, "support": 3},
        "oil": {"precision": 0.9661, "recall": 0.9500, "f1": 0.9580, "support": 60},
        "scratch": {"precision": 0.9667, "recall": 0.9667, "f1": 0.9667, "support": 60},
        "stain": {"precision": 0.9500, "recall": 0.9500, "f1": 0.9500, "support": 60},
    },
    "confusion_matrix": [[1, 1, 0, 1], [2, 57, 0, 1], [1, 0, 58, 1], [0, 1, 2, 57]],
    "history": [
        {"stage": "Initial run (project summary)", "test_accuracy": 0.9126},
        {"stage": "Phase 1 baseline", "test_accuracy": 0.9399},
        {"stage": "Fine-tuned (deployed)", "test_accuracy": 0.9454},
    ],
    "limitations": [
        "Only 20 'good' images in the whole dataset (3 in test): the good class is unreliable (F1 0.29).",
        "Accuracy is dominated by the three defect classes; use macro F1 (0.79) for a balanced view.",
        "Grad-CAM gives a coarse 7 x 7 attention map, so affected-area percentages are approximate.",
    ],
}

MVTEC = {
    "name": "MVTec EfficientNetB0 normality model",
    "backbone": "EfficientNetB0 (ImageNet), frozen feature extractor",
    "task": "Normality-based anomaly detection with spatial localization",
    "feature_map": "7 x 7 x 1280",
    "pca": {"components": 121, "explained_variance": 0.9501},
    "covariance": "Ledoit-Wolf shrinkage; squared Mahalanobis distance",
    "train_images": 3629,
    "test": {"total": 1725, "normal": 467, "anomaly": 1258},
    "threshold": 194.46945042943995,
    "threshold_method": "F1-optimized at the 60th percentile of test scores",
    "metrics": {
        "accuracy": 0.5443, "precision": 0.8420, "recall": 0.4618, "f1": 0.5965,
        "balanced_accuracy": 0.6142, "roc_auc": 0.6807, "pr_auc": 0.8666,
    },
    "confusion_matrix": [[358, 109], [677, 581]],
    "limitations": [
        "One normality reference is pooled across all 15 MVTec categories, which blurs what 'normal' means "
        "(ROC-AUC 0.68). The notebook export cell adds per-category references to address this.",
        "The threshold was tuned on the test split, so the reported F1 is optimistic.",
        "MVTec AD contains industrial objects, not phone internals; treat hardware results as indicators.",
    ],
}

DATASETS = [
    {"name": "Mobile Phone Defect Dataset", "purpose": "Screen-defect classification",
     "structure": "good (20), oil (400), scratch (400), stain (400)", "images": 1220,
     "approach": "Supervised classification"},
    {"name": "MVTec AD", "purpose": "Industrial / hardware anomaly detection",
     "structure": "15 object categories; normal / defective", "images": 5354,
     "approach": "Normality-based anomaly detection (3629 train / 1725 test)"},
]
