import { Fragment, useState } from "react";
import { ArrowDown, Cpu, GitMerge, Smartphone } from "lucide-react";
import { useHealth } from "../App";

interface Node { id: string; title: string; desc: string; detail: string; params?: [string, string][] }

const INPUT: Node[] = [
  { id: "input", title: "Smartphone image input", desc: "Screen photo and/or component photo",
    detail: "Each uploaded image is routed to the branch it belongs to. The branches never share training data; only their outputs meet in the decision layer.",
    params: [["Formats", "Any browser image (EXIF orientation applied)"], ["Max size", "15 MB per image"]] },
];

const SCREEN: Node[] = [
  { id: "m-pre", title: "Mobile preprocessing", desc: "RGB · resize 224 × 224 × 3",
    detail: "Validated, de-duplicated and RGB-converted during dataset preparation. At inference the image is resized bilinearly to 224 × 224; rescaling and normalization happen inside the Keras model.",
    params: [["Classes", "good · oil · scratch · stain"], ["Split", "854 / 183 / 183"], ["Imbalance", "20 good images → class weights"]] },
  { id: "m-cnn", title: "EfficientNetB0 classifier", desc: "Supervised, fine-tuned",
    detail: "ImageNet EfficientNetB0 → global average pooling → dropout 0.3 → dense 128 → dropout 0.3 → softmax(4). Trained with class weights, then fine-tuned.",
    params: [["Test accuracy", "94.5%"], ["Macro F1", "0.790"], ["Weakest class", "good (F1 0.29)"]] },
  { id: "m-cam", title: "Grad-CAM", desc: "Gradients on top_conv (7 × 7 × 1280)",
    detail: "Gradients of the predicted class score with respect to the top_conv feature map are averaged per channel, used to weight the channels, summed, passed through ReLU and normalized to give a 7 × 7 attention map.",
    params: [["Target layer", "efficientnetb0/top_conv"], ["Output", "7 × 7 heatmap, 0–1"]] },
  { id: "m-loc", title: "Screen localization", desc: "Threshold → morphology → regions",
    detail: "The Grad-CAM map is upsampled to 224 × 224, thresholded, cleaned with a 5 × 5 open/close, and split into connected regions with bounding boxes. Affected area = activated pixels / all pixels. For the 'good' class the mask is empty by definition.",
    params: [["Threshold", "0.50 (Settings)"], ["Min region", "20 px at 224²"]] },
  { id: "m-sev", title: "Screen severity", desc: "Area + confidence + defect type",
    detail: "score = type_factor × (0.8 · area/60% + 0.2 · confidence). Oil is cleanable (0.55), stain 0.8, scratch 1.0. The notebook's scratch rule could never reach Critical; this continuous score fixes that.",
    params: [["Output", "0–1 score + level"]] },
];

const HARDWARE: Node[] = [
  { id: "h-pre", title: "MVTec preprocessing", desc: "Official train/test · normal images only",
    detail: "Image–mask validation, metadata generation, leakage checks. Only the 3,629 normal training images define 'normal'.",
    params: [["Categories", "15"], ["Train / test", "3,629 / 1,725"]] },
  { id: "h-feat", title: "EfficientNetB0 features", desc: "Frozen · 7 × 7 × 1280 map",
    detail: "The final convolutional block of a frozen ImageNet EfficientNetB0 yields a 7 × 7 × 1280 map: averaged into one 1280-D global vector, and kept as 49 spatial vectors.",
    params: [["Global", "1280-D"], ["Spatial", "49 × 1280"]] },
  { id: "h-pca", title: "StandardScaler → PCA", desc: "1280 → 121 dimensions",
    detail: "The scaler and PCA are fitted on normal training features only and reused for both global and spatial vectors.",
    params: [["Components", "121"], ["Variance kept", "95.0%"]] },
  { id: "h-ref", title: "Normality reference", desc: "Centre + Ledoit-Wolf covariance",
    detail: "A Gaussian fitted to normal PCA features. The export cell can add one reference per MVTec category; the pooled reference across all 15 categories is what limits ROC-AUC to 0.68.",
    params: [["Estimator", "Ledoit-Wolf shrinkage"]] },
  { id: "h-score", title: "Mahalanobis scoring", desc: "Global score vs threshold",
    detail: "Squared Mahalanobis distance of the global vector to the normal centre. The final notebook cells subtracted the centre twice (manually and inside sklearn); this implementation scores exactly as the threshold was calibrated.",
    params: [["Threshold", "194.47 (F1-optimized)"], ["ROC-AUC", "0.681"]] },
  { id: "h-map", title: "Spatial anomaly map", desc: "49 scores → 7 × 7 → 900 × 900",
    detail: "Each spatial vector is scored against the spatial reference, divided by the 99th percentile of normal spatial distances, upsampled, and thresholded at 1.0. Normal images therefore produce no anomaly region; the notebook's min-max normalization always marked one.",
    params: [["Mask rule", "distance ≥ normal p99"]] },
  { id: "h-sev", title: "Hardware severity", desc: "Area + intensity + image score",
    detail: "0.40 · area/30% + 0.35 · intensity + 0.25 · (score/threshold)/3, as in the notebook. Images below threshold report severity None.",
    params: [["Output", "0–1 score + level"]] },
];

const DECISION: Node[] = [
  { id: "d-fuse", title: "Normalization & weighted fusion", desc: "Unified severity score",
    detail: "Both branches already emit a 0–1 severity. unified = w_screen · s_screen + w_hw · s_hw; weights are renormalized when only one image was supplied.",
    params: [["Default weights", "0.60 / 0.40"]] },
  { id: "d-engine", title: "Decision engine", desc: "Score bands + override rules",
    detail: "Bands map the unified score to Pass / Repair / Refurbish / Replace. Overrides: a detected defect cannot Pass; a Critical branch forces Replace; a repair costing more than the configured share of device value becomes Replace. Every fired rule is shown with the result.",
    params: [["Bands", "0.10 / 0.35 / 0.65"], ["Review flags", "low confidence, near-threshold, good class"]] },
  { id: "d-cost", title: "Cost engine", desc: "Parts + labour per action",
    detail: "Each action expands to work items (cleaning, polishing, display replacement, component repair…) priced from configurable parts cost and labour hours.",
    params: [["Configurable", "Settings → Cost rules"]] },
  { id: "d-llm", title: "LLM report", desc: "Explains, does not detect",
    detail: "Claude receives only the structured outputs and writes the engineer-facing report with risks and next steps. Without an API key, a deterministic template writes the same sections.",
    params: [["Model", "claude-opus-5 (LLM_MODEL)"]] },
  { id: "d-hitl", title: "Engineer feedback", desc: "Approve · correct · reject",
    detail: "Corrections are stored with the inspection (MongoDB or JSON files) and summarized on the overview, to guide retraining and threshold refinement.",
  },
];

const ALL = [...INPUT, ...SCREEN, ...HARDWARE, ...DECISION];

function Lane({ nodes, sel, onSel }: { nodes: Node[]; sel: string; onSel: (id: string) => void }) {
  return (
    <>
      {nodes.map((n, i) => (
        <div key={n.id}>
          {i > 0 && <div className="arch-arrow"><ArrowDown size={14} /></div>}
          <button className={`arch-node ${sel === n.id ? "sel" : ""}`} onClick={() => onSel(n.id)} aria-pressed={sel === n.id}>
            <div className="t">{n.title}</div>
            <div className="d">{n.desc}</div>
          </button>
        </div>
      ))}
    </>
  );
}

export default function Architecture() {
  const [sel, setSel] = useState("d-engine");
  const { health } = useHealth();
  const node = ALL.find((n) => n.id === sel)!;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Architecture</h1>
          <p>Two independent vision pipelines feed one decision-intelligence layer. Select any stage to see what it does.</p>
        </div>
      </div>
      <div className="grid split">
        <div className="arch">
          <Lane nodes={INPUT} sel={sel} onSel={setSel} />
          <div className="arch-arrow"><ArrowDown size={14} /></div>
          <div className="arch-cols">
            <div className="arch-lane" style={{ borderColor: "color-mix(in srgb, var(--series-screen) 45%, transparent)" }}>
              <h3><Smartphone size={15} color="var(--series-screen)" /> Mobile screen branch <span className="chip" style={{ marginLeft: "auto" }}>{health?.engine.mobile ?? "…"}</span></h3>
              <Lane nodes={SCREEN} sel={sel} onSel={setSel} />
            </div>
            <div className="arch-lane" style={{ borderColor: "color-mix(in srgb, var(--series-hw) 45%, transparent)" }}>
              <h3><Cpu size={15} color="var(--series-hw)" /> MVTec hardware branch <span className="chip" style={{ marginLeft: "auto" }}>{health?.engine.mvtec ?? "…"}</span></h3>
              <Lane nodes={HARDWARE} sel={sel} onSel={setSel} />
            </div>
          </div>
          <div className="arch-arrow"><ArrowDown size={14} /></div>
          <div className="arch-lane">
            <h3><GitMerge size={15} color="var(--accent)" /> AI decision intelligence</h3>
            <Lane nodes={DECISION} sel={sel} onSel={setSel} />
          </div>
        </div>
        <aside className="card card-pad stack" style={{ position: "sticky", top: 80 }} aria-live="polite">
          <span className="upper">Stage</span>
          <h2 style={{ fontSize: 20 }}>{node.title}</h2>
          <p className="text-2">{node.detail}</p>
          {node.params && (
            <dl className="kv">
              {node.params.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd style={{ fontFamily: "var(--font)" }}>{v}</dd></Fragment>)}
            </dl>
          )}
        </aside>
      </div>
    </div>
  );
}
