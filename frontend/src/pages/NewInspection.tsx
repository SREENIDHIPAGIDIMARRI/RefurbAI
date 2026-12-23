import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Cpu, ImagePlus, Loader2, Play, Smartphone, TriangleAlert, X } from "lucide-react";
import { api } from "../api";
import { useHealth } from "../App";
import { ErrorState } from "../components/ui";

type Slot = { file: File; url: string } | null;

function Dropzone({ slot, setSlot, title, hint, icon: Icon }: {
  slot: Slot; setSlot: (s: Slot) => void; title: string; hint: string; icon: typeof Smartphone;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const accept = (f?: File | null) => {
    if (!f || !f.type.startsWith("image/")) return;
    if (slot) URL.revokeObjectURL(slot.url);
    setSlot({ file: f, url: URL.createObjectURL(f) });
  };
  return (
    <div
      className={`dropzone ${drag ? "drag" : ""} ${slot ? "filled" : ""}`}
      onClick={() => !slot && input.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); accept(e.dataTransfer.files[0]); }}
      role="button" tabIndex={0} aria-label={`${title}: ${slot ? slot.file.name : "choose an image"}`}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !slot) input.current?.click(); }}
    >
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => accept(e.target.files?.[0])} />
      {slot ? (
        <>
          <img src={slot.url} alt={`${title} preview`} />
          <button className="btn btn-sm dz-remove" onClick={(e) => { e.stopPropagation(); URL.revokeObjectURL(slot.url); setSlot(null); }}>
            <X size={14} /> Remove
          </button>
          <div className="dz-meta"><span>{slot.file.name}</span><span>{(slot.file.size / 1024).toFixed(0)} KB</span></div>
        </>
      ) : (
        <>
          <div className="dz-icon"><Icon size={22} /></div>
          <div><strong>{title}</strong><div className="small text-2">{hint}</div></div>
          <span className="chip"><ImagePlus size={13} /> Drop image or click to browse</span>
        </>
      )}
    </div>
  );
}

const STEPS = [
  { label: "Upload & validate images", branch: "input" },
  { label: "Preprocess → 224 × 224 × 3", branch: "both" },
  { label: "EfficientNetB0 defect classification", branch: "screen" },
  { label: "Grad-CAM localization", branch: "screen" },
  { label: "EfficientNetB0 feature map 7 × 7 × 1280", branch: "hardware" },
  { label: "Scaler → PCA 121 → Mahalanobis score", branch: "hardware" },
  { label: "Spatial anomaly map → mask → regions", branch: "hardware" },
  { label: "Severity normalization & weighted fusion", branch: "decision" },
  { label: "Decision engine & cost estimate", branch: "decision" },
  { label: "Inspection report", branch: "decision" },
];

function Pipeline({ running, hasScreen, hasHw }: { running: boolean; hasScreen: boolean; hasHw: boolean }) {
  const any = hasScreen || hasHw;
  const steps = STEPS.filter((s) => !any || ((s.branch !== "screen" || hasScreen) && (s.branch !== "hardware" || hasHw)));
  const [i, setI] = useState(-1);
  useEffect(() => {
    if (!running) { setI(-1); return; }
    setI(0);
    // Illustrative pacing: the request is a single call; the final step waits for the server.
    const t = window.setInterval(() => setI((x) => Math.min(x + 1, steps.length - 1)), 650);
    return () => window.clearInterval(t);
  }, [running, steps.length]);
  return (
    <div className="pipeline" aria-live="polite">
      {steps.map((s, k) => {
        const state = !running ? "" : k < i ? "done" : k === i ? "active" : "";
        return (
          <div key={s.label} className={`step ${state}`}>
            <span className="bullet">{state === "done" ? <Check size={13} /> : state === "active" ? <Loader2 size={13} className="spin" /> : k + 1}</span>
            <span>{s.label}</span>
            <span className="branch muted">{s.branch === "both" ? "" : s.branch}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function NewInspection() {
  const nav = useNavigate();
  const { health } = useHealth();
  const [screen, setScreen] = useState<Slot>(null);
  const [hw, setHw] = useState<Slot>(null);
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [notes, setNotes] = useState("");
  const [category, setCategory] = useState("auto");
  const [report, setReport] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setError(null);
    setRunning(true);
    const form = new FormData();
    if (screen) form.append("screen_image", screen.file);
    if (hw) form.append("hardware_image", hw.file);
    form.append("device_label", label);
    if (value) form.append("device_value", value);
    form.append("notes", notes);
    form.append("category", category);
    form.append("generate_report", String(report));
    try {
      const result = await api.create(form);
      nav(`/inspections/${result.id}`, { state: { fresh: true } });
    } catch (e) {
      setError((e as Error).message);
      setRunning(false);
    }
  };

  const categories = health?.engine.categories ?? [];
  const ready = !!(screen || hw) && !running;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>New inspection</h1>
          <p>Upload a screen photo, a hardware/component photo, or both. Each goes through its own model; the results are fused into one decision.</p>
        </div>
      </div>

      {health?.engine.mode === "demo" && (
        <div className="banner warn" style={{ marginBottom: 16 }}>
          <TriangleAlert size={18} />
          <span><strong>Demo mode.</strong> The trained models are not loaded, so results will be simulated and flagged for review. See the README to connect the notebook artifacts.</span>
        </div>
      )}

      <div className="grid split">
        <div className="stack">
          <div className="grid g-2">
            <div className="stack-sm">
              <div className="row"><span className="swatch" style={{ background: "var(--series-screen)" }} /><h3>Screen image</h3><span className="muted small">Mobile branch</span></div>
              <Dropzone slot={screen} setSlot={setScreen} title="Screen photo" hint="Front display — scratches, oil, stains" icon={Smartphone} />
            </div>
            <div className="stack-sm">
              <div className="row"><span className="swatch" style={{ background: "var(--series-hw)" }} /><h3>Hardware image</h3><span className="muted small">MVTec branch</span></div>
              <Dropzone slot={hw} setSlot={setHw} title="Component photo" hint="Housing, connectors, internal parts" icon={Cpu} />
            </div>
          </div>

          <div className="card card-pad stack">
            <h2>Device details</h2>
            <div className="grid g-2">
              <div className="field">
                <label htmlFor="d-label">Device / ticket</label>
                <input id="d-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. iPhone 13 · RMA-20431" />
              </div>
              <div className="field">
                <label htmlFor="d-value">Market value (optional)</label>
                <input id="d-value" className="input" type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Uses the default from Settings" />
                <span className="hint">Drives the repair-to-value cost guard.</span>
              </div>
            </div>
            <div className="grid g-2">
              <div className="field">
                <label htmlFor="d-cat">Hardware reference</label>
                <select id="d-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value)} disabled={!categories.length}>
                  <option value="auto">{categories.length ? "Auto-detect category" : "Pooled reference (all categories)"}</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <span className="label">Report</span>
                <label className="row small" style={{ height: 38 }}>
                  <input type="checkbox" checked={report} onChange={(e) => setReport(e.target.checked)} style={{ accentColor: "var(--accent)" }} />
                  Write the inspection report with the LLM {health && !health.llm.available && <span className="muted">(template, no API key)</span>}
                </label>
              </div>
            </div>
            <div className="field">
              <label htmlFor="d-notes">Intake notes</label>
              <textarea id="d-notes" className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Customer-reported issues, visible damage…" />
            </div>
          </div>
        </div>

        <div className="stack" style={{ position: "sticky", top: 80 }}>
          <div className="card card-pad stack">
            <div className="row between">
              <h2>Pipeline</h2>
              <span className="small muted">{[screen && "screen", hw && "hardware"].filter(Boolean).join(" + ") || "no images"}</span>
            </div>
            <Pipeline running={running} hasScreen={!!screen} hasHw={!!hw} />
            <button className="btn btn-primary btn-lg" onClick={run} disabled={!ready}>
              {running ? <><Loader2 size={17} className="spin" /> Analyzing…</> : <><Play size={17} /> Run inspection</>}
            </button>
            {!screen && !hw && <span className="hint" style={{ textAlign: "center" }}>Add at least one image to start.</span>}
          </div>
          {error && <ErrorState error={error} />}
        </div>
      </div>
    </div>
  );
}
