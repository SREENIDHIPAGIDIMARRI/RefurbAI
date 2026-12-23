import { AlertTriangle, Cpu, Database, Smartphone } from "lucide-react";
import { api } from "../api";
import { useHealth } from "../App";
import { ErrorState, Loading, cap, pct, useAsync } from "../components/ui";

const SEQ = ["--seq-1", "--seq-2", "--seq-3", "--seq-4", "--seq-5", "--seq-6", "--seq-7"];

function Matrix({ m, labels, rowTitle = "Actual", colTitle = "Predicted" }: { m: number[][]; labels: string[]; rowTitle?: string; colTitle?: string }) {
  return (
    <div style={{ maxWidth: labels.length <= 2 ? 380 : undefined }}>
      <div className="tiny muted" style={{ textAlign: "center", marginLeft: 70 }}>{colTitle} →</div>
      <div className="matrix" style={{ gridTemplateColumns: `70px repeat(${labels.length}, 1fr)` }} role="table" aria-label={`Confusion matrix, rows ${rowTitle}, columns ${colTitle}`}>
        <div className="lab" style={{ justifyContent: "flex-start" }}>{rowTitle} ↓</div>
        {labels.map((l) => <div key={l} className="lab" role="columnheader">{l}</div>)}
        {m.map((row, r) => {
          const rowSum = row.reduce((a, b) => a + b, 0) || 1;
          return [
            <div key={`l${r}`} className="lab" role="rowheader" style={{ justifyContent: "flex-start" }}>{labels[r]}</div>,
            ...row.map((v, c) => {
              const share = v / rowSum;
              const idx = Math.min(SEQ.length - 1, Math.floor(share * SEQ.length));
              return (
                <div key={`${r}-${c}`} className="cell" role="cell" title={`${labels[r]} → ${labels[c]}: ${v} (${pct(share, 0)} of row)`}
                  style={{ background: v ? `var(${SEQ[idx]})` : "var(--surface-2)", color: idx >= 4 ? "var(--on-seq-high)" : "var(--text)", outline: r === c ? "1.5px solid var(--text)" : undefined, outlineOffset: -2 }}>
                  {v}
                </div>
              );
            }),
          ];
        })}
      </div>
      <div className="tiny muted" style={{ marginTop: 6 }}>Cell shade = share of the actual-class row. Diagonal outlined.</div>
    </div>
  );
}

function Metric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="stack-sm" style={{ gap: 2 }}>
      <span className="upper">{label}</span>
      <span className="num" style={{ fontSize: 22, fontWeight: 600, color: warn ? "var(--critical)" : undefined }}>{value}</span>
    </div>
  );
}

export default function ModelCard() {
  const { health } = useHealth();
  const { data, error, loading, reload } = useAsync(api.modelCard);
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (error || !data) return <div className="page"><ErrorState error={error ?? "Unavailable"} retry={reload} /></div>;
  const { mobile, mvtec, datasets } = data;
  const classes: string[] = mobile.classes;

  return (
    <div className="page stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Model card</h1>
          <p>What each model was trained on, how it was evaluated, and where it is weak. Figures come from the project notebook's recorded evaluation.</p>
        </div>
        {health && <span className={`chip ${health.engine.mode === "live" ? "tone-good" : "tone-warning"}`}><span className="dot" />{health.engine.mode === "live" ? "Serving trained models" : "Serving simulated results"}</span>}
      </div>

      <section className="card">
        <div className="card-head"><h2><Database size={16} style={{ verticalAlign: -3 }} /> Datasets — kept separate by design</h2></div>
        <div className="card-body table-wrap">
          <table className="table">
            <thead><tr><th>Dataset</th><th>Purpose</th><th>Structure</th><th>Images</th><th>Approach</th></tr></thead>
            <tbody>
              {datasets.map((d: any) => (
                <tr key={d.name}><td style={{ fontWeight: 600 }}>{d.name}</td><td>{d.purpose}</td><td className="small">{d.structure}</td><td className="num">{d.images.toLocaleString()}</td><td className="small">{d.approach}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="small text-2" style={{ marginTop: 10 }}>The two datasets have different label structures and visual domains, so each has its own preprocessing and model. Only the outputs meet, in the decision layer.</p>
        </div>
      </section>

      <div className="grid g-2" style={{ alignItems: "start" }}>
        <section className="card">
          <div className="card-head">
            <div className="row"><span className="swatch" style={{ background: "var(--series-screen)" }} /><h2><Smartphone size={16} style={{ verticalAlign: -3 }} /> {mobile.name}</h2></div>
          </div>
          <div className="card-body stack">
            <p className="small text-2">{mobile.backbone} · {mobile.task} · input {mobile.input} · split {mobile.split.train}/{mobile.split.validation}/{mobile.split.test}</p>
            <div className="grid g-3">
              <Metric label="Test accuracy" value={pct(mobile.test_accuracy)} />
              <Metric label="Macro F1" value={mobile.macro_f1.toFixed(3)} />
              <Metric label="Weighted F1" value={mobile.weighted_f1.toFixed(3)} />
            </div>
            <table className="table" style={{ fontSize: 13 }}>
              <thead><tr><th>Class</th><th style={{ textAlign: "right" }}>Precision</th><th style={{ textAlign: "right" }}>Recall</th><th style={{ textAlign: "right" }}>F1</th><th style={{ textAlign: "right" }}>Support</th></tr></thead>
              <tbody>
                {classes.map((c) => {
                  const m = mobile.per_class[c];
                  const weak = m.f1 < 0.6;
                  return (
                    <tr key={c}>
                      <td>{cap(c)} {weak && <span className="chip tone-critical" style={{ height: 20, marginLeft: 6 }}><AlertTriangle size={12} /> weak</span>}</td>
                      <td className="num" style={{ textAlign: "right" }}>{m.precision.toFixed(3)}</td>
                      <td className="num" style={{ textAlign: "right" }}>{m.recall.toFixed(3)}</td>
                      <td className="num" style={{ textAlign: "right", fontWeight: 600 }}>{m.f1.toFixed(3)}</td>
                      <td className="num" style={{ textAlign: "right" }}>{m.support}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Matrix m={mobile.confusion_matrix} labels={classes.map(cap)} />
            <div className="stack-sm">
              <span className="upper">Training history</span>
              {mobile.history.map((h: any) => (
                <div key={h.stage} className="prob" style={{ gridTemplateColumns: "190px 1fr 60px" }}>
                  <span className="small text-2">{h.stage}</span>
                  <div className="track"><div className="bar" style={{ width: `${((h.test_accuracy - 0.85) / 0.15) * 100}%`, opacity: 0.85 }} /></div>
                  <span className="num small" style={{ textAlign: "right" }}>{pct(h.test_accuracy)}</span>
                </div>
              ))}
              <span className="tiny muted">Bars start at 85% to show the differences.</span>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div className="row"><span className="swatch" style={{ background: "var(--series-hw)" }} /><h2><Cpu size={16} style={{ verticalAlign: -3 }} /> {mvtec.name}</h2></div>
          </div>
          <div className="card-body stack">
            <p className="small text-2">{mvtec.backbone} · feature map {mvtec.feature_map} · PCA {mvtec.pca.components} components ({pct(mvtec.pca.explained_variance)} variance) · {mvtec.covariance}</p>
            <div className="grid g-4">
              <Metric label="ROC-AUC" value={mvtec.metrics.roc_auc.toFixed(3)} warn />
              <Metric label="PR-AUC" value={mvtec.metrics.pr_auc.toFixed(3)} />
              <Metric label="Precision" value={mvtec.metrics.precision.toFixed(3)} />
              <Metric label="Recall" value={mvtec.metrics.recall.toFixed(3)} warn />
            </div>
            <div className="grid g-3">
              <Metric label="F1" value={mvtec.metrics.f1.toFixed(3)} />
              <Metric label="Balanced acc." value={mvtec.metrics.balanced_accuracy.toFixed(3)} />
              <Metric label="Threshold" value={mvtec.threshold.toFixed(2)} />
            </div>
            <p className="small muted">{mvtec.threshold_method}. Reference in use: <strong>{mvtec.reference ?? "not loaded"}</strong>. Train {mvtec.train_images} normal images · test {mvtec.test.total} ({mvtec.test.normal} normal / {mvtec.test.anomaly} anomalous).</p>
            <Matrix m={mvtec.confusion_matrix} labels={["Normal", "Anomaly"]} />
            {mvtec.per_category && (
              <div className="stack-sm">
                <span className="upper">Per-category references</span>
                <table className="table" style={{ fontSize: 13 }}>
                  <thead><tr><th>Category</th><th style={{ textAlign: "right" }}>ROC-AUC</th><th style={{ textAlign: "right" }}>Threshold</th></tr></thead>
                  <tbody>
                    {Object.entries(mvtec.per_category.categories ?? {}).map(([k, v]: [string, any]) => (
                      <tr key={k}><td>{k}</td><td className="num" style={{ textAlign: "right" }}>{v.roc_auc?.toFixed(3)}</td><td className="num" style={{ textAlign: "right" }}>{v.threshold?.toFixed(1)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2><AlertTriangle size={16} style={{ verticalAlign: -3 }} /> Known limitations</h2></div>
        <div className="card-body grid g-2">
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{mobile.limitations.map((l: string) => <li key={l} style={{ marginBottom: 6 }}>{l}</li>)}</ul>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{mvtec.limitations.map((l: string) => <li key={l} style={{ marginBottom: 6 }}>{l}</li>)}</ul>
        </div>
      </section>
    </div>
  );
}
