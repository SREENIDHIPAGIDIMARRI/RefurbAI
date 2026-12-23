# models/

Put the trained artifacts here. The app runs in **demo mode** (simulated, clearly flagged results) until they are present.

**Option A — recommended.** Run notebook STEP 400–403 in Colab, download
`smartphone_refurbishment_ai/deployment_export/refurb_ai_models.zip` from Drive and unzip it here:

```
models/
  manifest.json
  mobile/FINAL_mobile_defect_classifier.keras
  mvtec/mvtec_bundle.npz            # scaler + PCA + references as plain arrays (no sklearn pickles)
  evaluation/*.json                 # shown on the Model card page
```

**Option B.** Copy the Drive folder `smartphone_refurbishment_ai/models/` here as-is. The app reads the original
`.pkl` files (this needs scikit-learn with a version compatible with the one in Colab) and approximates the spatial
calibration with a chi-square quantile instead of the empirical percentile.
