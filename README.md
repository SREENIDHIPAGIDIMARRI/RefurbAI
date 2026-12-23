# Refurb AI — Unified Anomaly Detection & Smartphone Refurbishment System

An inspection console for refurbishment engineers. A **screen photo** goes to a fine-tuned EfficientNetB0 defect classifier with Grad-CAM; a **hardware/component photo** goes to an EfficientNetB0 + PCA + Mahalanobis normality model trained on MVTec AD. The two results are never mixed during training. They meet only in a decision layer that normalizes both severities, fuses them, applies explainable rules and a cost check, and returns **Pass / Repair / Refurbish / Replace** with a written report and an engineer review step.

The models come from `new_ml (4).ipynb`; this repository adds the application around them.

```
anomaly detector/
├─ new_ml (4).ipynb          training notebook (+ STEP 400–403: fixes, per-category refs, export)
├─ run_in_colab.ipynb        runs the app in Google Colab against your Drive models
├─ refurb_ai_app.zip         the app packaged for Colab (upload to MyDrive/)
├─ backend/                  FastAPI service: inference, XAI, fusion, cost, LLM report, feedback
├─ frontend/                 React + TypeScript console (prebuilt in frontend/dist)
├─ models/                   trained artifacts for local runs (see models/README.md)
```

## Run it

### Option 1 — Google Colab (recommended: your models, TensorFlow and scikit-learn are already there)

1. Upload `refurb_ai_app.zip` to **MyDrive/** in Google Drive.
2. Open `run_in_colab.ipynb` in Colab and run the cells in order.
3. Click the **Open Refurb AI console** link that cell 4 prints.

The app reads your trained models in place from `MyDrive/smartphone_refurbishment_ai/models`. The original `.pkl`/`.keras` files work directly, so no export step is needed. Inspections, images and engineer feedback are saved to `MyDrive/smartphone_refurbishment_ai/app_data`, so they survive runtime restarts.

For LLM-written reports, add a Colab secret named `ANTHROPIC_API_KEY` (key icon in the left sidebar). Without it, a built-in template writes the same report sections.

### Option 2 — VS Code on this PC

The UI is prebuilt, so you only need Python. Open this folder in VS Code and use a terminal (PowerShell):

**Demo mode** works with any Python 3.10+, including your 3.14. Results are simulated and clearly marked as simulated:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --port 8010
# open http://localhost:8010
```

**Live models** need TensorFlow, which supports Python 3.10–3.12, not 3.14. Install 3.12 alongside your current Python:

```powershell
winget install Python.Python.3.12          # or download from python.org
cd backend
py -3.12 -m venv .venv312
.venv312\Scripts\activate
pip install -r requirements-dev.txt -r requirements-ml.txt
```

Then give the app your trained models, using either of these:

- **Copy them.** Download `MyDrive/smartphone_refurbishment_ai/models` from Drive into this project's `models/` folder, then start the server:
  ```powershell
  uvicorn app.main:app --port 8010
  ```
- **Point to them.** With Google Drive for desktop, set the path first, then start the server:
  ```powershell
  $env:ARTIFACTS_DIR = "G:\My Drive\smartphone_refurbishment_ai\models"
  uvicorn app.main:app --port 8010
  ```

If the `.pkl` files fail to load because your local scikit-learn version differs from Colab's, run notebook STEP 403 and use the exported `models/` folder instead. It stores plain arrays instead of pickles.

**VS Code shortcuts** (in `.vscode/`):
- **Run and Debug → "Refurb AI: run app"** starts the server with the debugger attached.
- **"Refurb AI: run tests"** runs the test suite.
- **Terminal → Run Task → "frontend: dev server"** gives hot-reload UI editing (needs Node.js) at http://localhost:5173.

Port 8010 is used because something else on this machine already uses 8000.

Storage: without `MONGO_URL`, inspections are saved as JSON files under `data/` (or `DATA_DIR`). Set `MONGO_URL` to use MongoDB.

## Connect your trained models (optional improvements)

At the end of `new_ml (4).ipynb` there is a new section, **STEP 400–403**:

- **STEP 401** defines the corrected functions and checks them.
- **STEP 402** fits one normality reference per MVTec category. It prints the ROC-AUC per category next to the pooled reference (0.68), so you can see the gain.
- **STEP 403** writes `deployment_export/models/`, which includes `mvtec/mvtec_bundle.npz` and a `manifest.json` of library versions.
  - To use the per-category references in Colab, copy `mvtec_bundle.npz` into `smartphone_refurbishment_ai/models/mvtec/`. The app prefers it over the pickles.
  - For local runs, unzip the export into `models/`.

The sidebar shows **Live models** instead of **Demo mode** once the artifacts load. Any load errors are listed on the Overview page.

## What was fixed from the notebook

| Notebook location | Problem | Fix in the app |
|---|---|---|
| `estimate_mobile_severity` | `elif area >= 50` comes after `if area >= 30`, so a scratch can never be Critical | Continuous 0–1 severity: type factor × (0.8·area + 0.2·confidence) |
| `normalize_mobile_severity` | Maps `Good/Mild/Moderate/High`, but severity emits `None/Low/Moderate/High/Critical`, so **Low and Critical both become 0.0** before fusion | Both branches emit a numeric 0–1 score; no label mapping |
| `predict_mvtec`, `localize_mvtec_anomaly` (final cells) | Centre subtracted twice (manually and inside `LedoitWolf.mahalanobis`), unlike the scores the 194.47 threshold was calibrated on | Scored exactly as during calibration; checked against sklearn in tests |
| `postprocess_mvtec_localization` | Min-max normalization means every image, even a normal one, gets an anomaly region | A location counts as anomalous only when it exceeds the 99th percentile of normal spatial distances |
| `refurbishment_decision` | Low and moderate damage both return REFURBISH | Four bands (Pass / Repair / Refurbish / Replace) plus explicit override rules |

## How a decision is made

1. **Screen severity** = type factor (oil 0.55, stain 0.8, scratch 1.0) × (0.8 · area/60% + 0.2 · confidence).
2. **Hardware severity** = 0.40 · area/30% + 0.35 · intensity + 0.25 · (score/threshold)/3, the notebook's weights. It is *None* below the threshold.
3. **Unified** = 0.60 · screen + 0.40 · hardware. The weights are renormalized when only one image is supplied.
4. **Bands**: < 0.10 Pass, < 0.35 Repair, < 0.65 Refurbish, otherwise Replace.
5. **Overrides**, each shown in the UI when it fires:
   - A detected defect cannot Pass.
   - A Critical branch forces Replace.
   - If the estimated repair cost is at least 60% of the device value, the decision becomes Replace.
6. **Review flags**: screen confidence < 60%, a predicted *good* screen (the weakest class), a hardware score within 10% of the threshold, or demo mode.

Every number above is editable on the **Settings** page. Each stored inspection keeps a snapshot of the rules it used.

## Honest model limits (also on the Model card page)

- **Screen model:** 94.5% test accuracy but macro F1 0.79. The *good* class had only 20 images and scores F1 0.29 on test.
- **Hardware model (pooled reference):** ROC-AUC 0.68 and recall 0.46. Its threshold was tuned on the test split. MVTec objects are not phone internals, so treat hardware results as an indicator for inspection.
- **Grad-CAM** is a 7 × 7 attention map. Affected-area percentages are approximate.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Engine mode, loaded artifacts, LLM and storage status |
| POST | `/api/inspections` | Multipart: `screen_image`, `hardware_image`, `device_label`, `device_value`, `notes`, `category`, `generate_report` |
| GET | `/api/inspections` / `/api/inspections/{id}` | List (filters `action`, `review`, `q`) / full result |
| POST | `/api/inspections/{id}/explain` | Regenerate the report |
| POST | `/api/inspections/{id}/feedback` | Engineer approve / correct / reject |
| GET, PUT | `/api/settings` (`POST /api/settings/reset`) | Fusion, bands, review and cost rules |
| GET | `/api/stats`, `/api/model-card` | Dashboard and model-card data |

Interactive docs: `/docs`.

## Tests

```powershell
cd backend
python -m pytest -q      # decision logic + API; with TensorFlow installed (Python 3.12 venv) it also runs the live-engine tests
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ENGINE_MODE` | `auto` | `live` (fail without artifacts), `demo`, or `auto` |
| `ARTIFACTS_DIR` | `./models` | Trained artifacts |
| `DATA_DIR` | `./data` | Uploaded images, XAI layers, JSON store |
| `MONGO_URL` / `MONGO_DB` | unset / `smartphone_refurbishment_ai` | MongoDB storage (JSON files when unset) |
| `ANTHROPIC_API_KEY` | unset | Enables LLM-written reports |
| `LLM_MODEL` | `claude-opus-5` | Model used for reports |
