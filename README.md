# Refurb AI
### An Explainable Multi-Stage Framework for Defect Detection, Industrial Anomaly Analysis, and Intelligent Refurbishment

<p align="center">

**AI-Powered Quality Inspection | Anomaly Detection | Explainable AI | Intelligent Refurbishment**

</p>

---

## 1. Overview

Refurb AI is an AI-driven quality inspection and refurbishment decision-support framework that combines supervised deep learning, unsupervised anomaly detection, explainable artificial intelligence (XAI), and severity-aware decision-making.

The framework addresses two complementary quality inspection problems:

1. **Smartphone Screen Defect Classification:** Identifies visible screen defects using a fine-tuned EfficientNetB0 convolutional neural network.
2. **Industrial Anomaly Detection:** Detects deviations from normal industrial product patterns using pretrained deep feature extraction, Principal Component Analysis (PCA), and Mahalanobis distance-based statistical modeling.

Beyond identifying defects, the framework incorporates explainability and a refurbishment decision layer to support informed decisions regarding repair, refurbishment, or replacement.

Unlike conventional classification-only systems, Refurb AI aims to connect visual inspection with interpretable defect evidence and actionable quality-control decisions.

## 2. Research Motivation

Traditional quality inspection systems often depend on manual examination or isolated computer vision models.

These approaches present several challenges:

- Manual inspection can be inconsistent and time-consuming.
- Supervised classifiers require representative labeled defect samples.
- Rare and previously unseen defects may not belong to predefined classes.
- Conventional classification systems provide limited explanations for their predictions.
- Defect identification alone does not determine the most economically suitable refurbishment action.

Refurb AI explores a unified framework addressing these limitations through complementary supervised and unsupervised learning approaches.

## 3. Key Contributions

- **Dual-pipeline architecture:** Combines supervised defect classification with unsupervised industrial anomaly detection.
- **Transfer learning:** Utilizes EfficientNetB0 for discriminative visual feature extraction.
- **Statistical anomaly modeling:** Applies PCA and Ledoit–Wolf shrinkage covariance estimation to model normal feature distributions.
- **Explainable predictions:** Integrates Grad-CAM visual explanations and anomaly heatmaps.
- **Defect localization:** Produces spatial anomaly representations to highlight potentially defective regions.
- **Severity-aware inspection:** Provides a foundation for evaluating defect severity.
- **Decision support:** Connects inspection outputs to Repair, Refurbish, and Replace recommendations.

## 4. System Architecture

The framework consists of two parallel inspection pipelines followed by a unified decision-support layer.

```mermaid
flowchart TD
    A["Input Product Image"] --> B["Image Preprocessing"]
    B --> C["Inspection Pipeline Selection"]

    C --> D["Smartphone Screen Classification"]
    C --> E["Industrial Anomaly Detection"]

    D --> F["EfficientNetB0 Fine-Tuned Classifier"]
    F --> G["Good / Oil / Scratch / Stain"]
    G --> H["Grad-CAM Explanation"]

    E --> I["Pretrained EfficientNetB0"]
    I --> J["Deep Feature Extraction"]
    J --> K["StandardScaler"]
    K --> L["PCA: 1280 to 121"]
    L --> M["Ledoit-Wolf Covariance"]
    M --> N["Mahalanobis Distance"]
    N --> O["Anomaly Scores and Heatmaps"]

    H --> P["Unified Analysis Layer"]
    O --> P

    P --> Q["Severity Assessment"]
    Q --> R["Cost-Aware Decision Support"]
    R --> S["Repair / Refurbish / Replace"]
```

### Pipeline A: Smartphone Screen Defect Classification

**Objective:** Classify smartphone screen images into predefined quality categories.

**Model:** EfficientNetB0 with transfer learning and fine-tuning.

**Input:** RGB images resized to 224 × 224 × 3.

**Classification categories:**

| Class | Description |
|---|---|
| Good | Normal screen condition |
| Oil | Oil or surface contamination |
| Scratch | Visible surface scratches |
| Stain | Visible stains or discoloration |

**Methodology:**

1. Resize and preprocess input images.
2. Extract visual representations using EfficientNetB0.
3. Fine-tune the classification network for the target defect categories.
4. Apply class-weighted learning to address class imbalance.
5. Generate class predictions and confidence scores.
6. Apply Grad-CAM to visualize image regions influencing the prediction.

### Pipeline B: Industrial Anomaly Detection

**Objective:** Identify abnormal patterns without requiring a separately trained classifier for every possible defect category.

The pipeline uses pretrained EfficientNetB0 as a feature extractor and statistical modeling to identify deviations from normal feature distributions.

**Architecture:**

| Stage | Technique | Purpose |
|---|---|---|
| Feature extraction | EfficientNetB0 | Extract deep visual features |
| Feature representation | 7 × 7 × 1280 | Preserve spatial feature information |
| Standardization | StandardScaler | Normalize feature distributions |
| Dimensionality reduction | PCA (1280 → 121) | Reduce feature dimensionality |
| Covariance estimation | Ledoit–Wolf | Estimate regularized covariance |
| Anomaly scoring | Mahalanobis Distance | Measure deviation from normal patterns |
| Visualization | Anomaly heatmaps | Highlight suspicious image regions |

**Mahalanobis Distance:**

The anomaly score is calculated using:

\[
D_M(x)=\sqrt{(x-\mu)^T\Sigma^{-1}(x-\mu)}
\]

Where:

- \(x\) represents the extracted feature vector.
- \(\mu\) represents the estimated normal feature mean.
- \(\Sigma\) represents the covariance matrix.
- \(D_M(x)\) measures deviation from the learned normal distribution.

Higher distances indicate greater deviation from the modeled normal feature distribution.

PCA reduces the dimensionality of the original feature representation from 1280 to 121 components while retaining approximately 95% of the variance.

Ledoit–Wolf covariance estimation introduces shrinkage regularization to improve covariance estimation stability.

## 5. Experimental Setup

### 5.1 Smartphone Screen Classification

| Parameter | Configuration |
|---|---|
| Backbone | EfficientNetB0 |
| Learning approach | Transfer learning and fine-tuning |
| Input dimensions | 224 × 224 × 3 |
| Output classes | 4 |
| Class balancing | Class-weighted learning |
| Explainability | Grad-CAM |
| Evaluation | Accuracy, Precision, Recall, F1-score |

**Recorded dataset split:**

| Dataset partition | Images |
|---|---:|
| Training | 854 |
| Validation | 183 |
| Testing | 183 |
| Total | 1,220 |

### 5.2 Industrial Anomaly Detection

| Parameter | Configuration |
|---|---|
| Feature extractor | Pretrained EfficientNetB0 |
| Feature dimensions | 7 × 7 × 1280 |
| Feature normalization | StandardScaler |
| Dimensionality reduction | PCA |
| PCA components | 121 |
| Variance retained | Approximately 95% |
| Covariance estimator | Ledoit–Wolf |
| Anomaly detection | Mahalanobis Distance |
| Visualization | Spatial anomaly heatmaps |

The industrial anomaly detection experiments use MVTec AD as the anomaly detection benchmark.

## 6. Experimental Results

The following results represent recorded experimental runs, not independently reproduced or externally validated benchmarks.

### 6.1 Smartphone Screen Classification Results

<details>
<summary><strong>Overall classification performance</strong></summary>

| Metric | Performance |
|---|---:|
| Accuracy | 94.54% |
| Macro F1-score | 79.01% |
| Weighted F1-score | 94.72% |

</details>

**Class-wise F1-score:**

| Defect category | F1-score |
|---|---:|
| Oil | 95.80% |
| Scratch | 96.67% |
| Stain | 95.00% |
| Good | 28.57% |

**Experimental observations:**

- The model demonstrates strong classification performance for Oil, Scratch, and Stain categories.
- The Good category exhibits significantly lower performance.
- The Good class has only 3 test samples and 20 training samples, making its evaluation statistically unreliable.
- The difference between macro and weighted F1-score highlights the influence of class imbalance.

**Research implication:** Overall accuracy alone is insufficient to establish reliable performance under imbalanced defect distributions. Per-class evaluation and improved minority-class representation are necessary.

### 6.2 Industrial Anomaly Detection Results

The recorded evaluation results are:

| Metric | Performance |
|---|---:|
| Accuracy | 54.43% |
| Precision | 84.20% |
| Recall | 46.18% |
| F1-score | 59.65% |
| Balanced Accuracy | 61.42% |
| ROC-AUC | 68.07% |
| PR-AUC | 86.66% |

**Experimental observations:**

- The model demonstrates relatively high precision, indicating that a substantial proportion of its positive anomaly predictions are correct under the evaluated threshold.
- Recall remains comparatively low, indicating that some anomalous samples are missed.
- ROC-AUC indicates moderate separation between normal and anomalous samples.
- The PR-AUC provides an additional perspective on performance under class imbalance.

**Important experimental qualification:**

The recorded anomaly threshold was approximately 194.47. The threshold was selected using test-label information in the earlier experiment. Consequently, threshold-dependent test metrics may be optimistically biased and must be treated as preliminary.

A proper research evaluation should select the threshold using validation data and reserve the test set exclusively for final evaluation.

### 6.3 Comparative Experimental Summary

| Component | Model | Primary metric | Result |
|---|---|---|---:|
| Screen classification | EfficientNetB0 | Accuracy | 94.54% |
| Screen classification | EfficientNetB0 | Macro F1 | 79.01% |
| Industrial anomaly detection | PCA–Mahalanobis | ROC-AUC | 68.07% |
| Industrial anomaly detection | PCA–Mahalanobis | PR-AUC | 86.66% |

The two pipelines solve different tasks and use different evaluation criteria. Their results should not be interpreted as directly comparable model performances.

## 7. Explainable Artificial Intelligence

An important component of Refurb AI is its emphasis on interpreting model predictions.

### Grad-CAM for Classification

Grad-CAM generates class-discriminative visual explanations by identifying image regions that contribute to the classification output.

It helps inspect whether the classifier focuses on relevant defect regions rather than unrelated image characteristics.

### Anomaly Heatmaps

The industrial anomaly detection pipeline generates spatial anomaly representations based on deviations in extracted feature activations.

These visualizations help identify potentially defective regions and support further inspection.

The combination of class-specific explanations and anomaly heatmaps provides complementary interpretability mechanisms.

## 8. Severity Assessment and Refurbishment Decision Support

The framework extends beyond defect identification by introducing a decision-support layer.

The intended decision workflow is:

1. Identify the defect or anomaly.
2. Examine its confidence score or anomaly score.
3. Analyze the spatial distribution of the defect.
4. Estimate defect severity.
5. Evaluate repair feasibility and associated costs.
6. Generate a recommended action.

**Decision categories:**

| Recommendation | Intended interpretation |
|---|---|
| Repair | Defect can potentially be corrected through localized intervention |
| Refurbish | Product requires broader restoration or servicing |
| Replace | Replacement may be preferable when restoration is infeasible or uneconomical |

The decision layer is intended to incorporate defect severity, estimated repair cost, product condition, and refurbishment feasibility.

These recommendations are decision-support outputs rather than claims of independently validated economic optimization.

## 9. Technology Stack

| Category | Technologies |
|---|---|
| Programming language | Python |
| Deep learning | TensorFlow / Keras |
| CNN architecture | EfficientNetB0 |
| Machine learning | Scikit-learn |
| Dimensionality reduction | PCA |
| Statistical modeling | Ledoit–Wolf covariance |
| Anomaly detection | Mahalanobis Distance |
| Image processing | OpenCV |
| Explainable AI | Grad-CAM |
| Backend | FastAPI |
| Frontend | React |

## 10. Limitations and Research Challenges

The current experimental implementation identifies several opportunities for improvement:

- **Class imbalance:** Limited Good-class samples affect minority-class generalization and evaluation reliability.
- **Anomaly detection sensitivity:** The recorded recall indicates scope for improving anomaly identification.
- **Threshold calibration:** Threshold selection must be separated from final test evaluation.
- **Generalization:** Performance should be validated across additional product types, manufacturing conditions, and unseen defect categories.
- **Localization evaluation:** Heatmap visualization should be complemented by quantitative pixel-level localization metrics.
- **Decision validation:** Severity estimation and refurbishment recommendations require systematic validation against expert assessments and actual repair costs.

These limitations are important considerations for interpreting the current experimental results.

## 11. Future Research Directions

The following extensions can strengthen the framework:

1. Improve minority-class learning through better data collection, augmentation, and imbalance-aware training.
2. Evaluate alternative anomaly detection approaches such as PaDiM and PatchCore.
3. Investigate stronger feature representations and multi-scale anomaly detection.
4. Introduce quantitative localization metrics, including pixel-level AUROC and PRO.
5. Develop more robust severity estimation methods.
6. Integrate uncertainty estimation into defect classification and anomaly scoring.
7. Validate the framework across additional industrial inspection datasets.
8. Develop an experimentally validated cost-aware refurbishment optimization strategy.
9. Investigate domain adaptation for deployment across different manufacturing environments.

## 12. Repository Structure

The repository is organized around backend processing and frontend visualization.

```text
Refurb-AI/
│
├── backend/
│   ├── main.py
│   ├── requirements.txt
│   ├── models/
│   ├── services/
│   ├── utils/
│   └── ...
│
├── frontend/
│   ├── src/
│   ├── public/
│   └── ...
│
├── .gitignore
├── README.md
└── requirements.txt
```

*Note: This is a conceptual structure. Update it to match the actual repository before publishing.*

## 13. Installation and Execution

### Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/Anomaly-Detector.git

cd Anomaly-Detector
```

### Backend setup

```bash
cd backend

python -m venv .venv
```

Activate the environment:

**Windows PowerShell:**

```powershell
.venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start the backend (assuming FastAPI is configured through `main.py`):

```bash
uvicorn main:app --reload
```

### Frontend setup

```bash
cd frontend

npm install

npm run dev
```

*Execution commands and dependency files should be aligned with the actual project configuration.*

## 14. Research Significance

Refurb AI explores the integration of supervised classification and unsupervised anomaly detection within a unified quality-inspection workflow.

Its research direction focuses on three complementary objectives:

- **Detection:** Identify known defects and deviations from normal product patterns.
- **Interpretability:** Provide visual evidence supporting inspection outputs.
- **Decision support:** Translate inspection findings into potential refurbishment actions.

By connecting visual quality inspection with explainability and refurbishment-oriented decision support, the framework provides a foundation for further research in intelligent manufacturing, automated quality control, and sustainable product lifecycle management.

## 15. Keywords

Industrial Anomaly Detection, Defect Classification, EfficientNetB0, Transfer Learning, Unsupervised Learning, Principal Component Analysis, Mahalanobis Distance, Ledoit–Wolf Estimation, Explainable Artificial Intelligence, Grad-CAM, Image Processing, Quality Inspection, Smart Manufacturing, Product Refurbishment.

## 16. Acknowledgements

The industrial anomaly detection experiments utilize the MVTec Anomaly Detection (MVTec AD) benchmark.

**Reference:**

Bergmann, P., Fauser, M., Sattlegger, D., and Steger, C. (2019). MVTec AD — A Comprehensive Real-World Dataset for Unsupervised Anomaly Detection. *Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)*.

---

**Project:** Refurb AI  
**Research Area:** Computer Vision | Deep Learning | Industrial Anomaly Detection | Explainable AI  
**Status:** Experimental research and development
