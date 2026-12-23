import { useState } from "react";
import {
  AlertTriangle, Bot, Check, ClipboardCheck, Cpu, FileText, GitMerge, Info, Loader2,
  RefreshCw, Scale, Smartphone, Sparkles, UserCheck, X,
} from "lucide-react";
import { api, type Action, type Explanation, type Feedback, type Inspection, type ScreenClass } from "../api";
import XaiViewer from "./XaiViewer";
import { ACTION_META, ActionChip, LevelChip, SeverityScale, cap, fixed, money, pct, useToast } from "./ui";

const CLASSES: ScreenClass[] = ["good", "oil", "scratch", "stain"];

function Components({ items }: { items: [string, number, number?][] }) {
  return (
    <div className="stack-sm">
      {items.map(([label, value, weight]) => (
        <div key={label} className="prob" style={{ gridTemplateColumns: "120px 1fr 64px" }}>
          <span className="text-2 small">{label}{weight != null && <span className="muted"> ×{weight}</span>}</span>
          <div className="track"><div className="bar" style={{ width: `${value * 100}%`, opacity: 0.85 }} /></div>
          <span className="num small" style={{ textAlign: "right" }}>{value.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ screen */
export function ScreenPanel({ s }: { s: NonNullable<Inspection["screen"]> }) {
  const ranked = [...CLASSES].sort((a, b) => s.probabilities[b] - s.probabilities[a]);
  const c = s.severity.components;
  return (
    <section className="card fade-in" aria-labelledby="screen-h">
      <div className="card-head">
        <div className="row">
          <span className="swatch" style={{ background: "var(--series-screen)" }} />
          <h2 id="screen-h"><Smartphone size={16} style={{ verticalAlign: -3 }} /> Screen branch</h2>
          <span className="sub">EfficientNetB0 classifier · Grad-CAM</span>
        </div>
        <LevelChip level={s.severity.level} prefix="Severity" />
      </div>
      <div className="card-body stack">
        <div className="grid g-3">
          <div><div className="upper">Prediction</div><div style={{ fontSize: 22, fontWeight: 650 }}>{cap(s.predicted_class)}</div></div>
          <div><div className="upper">Confidence</div><div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{pct(s.confidence)}</div></div>
          <div><div className="upper">Affected area</div><div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{s.localization.affected_area_percent.toFixed(1)}%</div></div>
        </div>
        <XaiViewer image={s.image} xai={s.xai} regions={s.localization.regions} tag="Screen"
          normalize={(v) => v} format={(v) => v.toFixed(2)} />
        <div className="grid g-2">
          <div className="stack-sm">
            <span className="upper">Class probabilities</span>
            <div className="probs">
              {ranked.map((k, i) => (
                <div key={k} className={`prob ${i === 0 ? "top" : ""}`}>
                  <span className={i === 0 ? "" : "text-2"} style={{ fontWeight: i === 0 ? 600 : 400 }}>{cap(k)}</span>
                  <div className="track"><div className="bar" style={{ width: `${s.probabilities[k] * 100}%` }} /></div>
                  <span className="num small" style={{ textAlign: "right" }}>{pct(s.probabilities[k])}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="stack-sm">
            <span className="upper">Severity {fixed(s.severity.score)}</span>
            <SeverityScale score={s.severity.score} label="Screen severity" />
            <Components items={[["Affected area", c.area], ["Confidence", c.confidence], ["Type factor", c.type_factor]]} />
            <p className="small text-2">{s.severity.reason}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ hardware */
export function HardwarePanel({ h }: { h: NonNullable<Inspection["hardware"]> }) {
  const max = Math.max(h.score_ratio * 1.15, 2);
  const c = h.severity.components;
  const nearest = h.category_distances
    ? Object.entries(h.category_distances).sort((a, b) => a[1] - b[1]).slice(0, 3) : [];
  return (
    <section className="card fade-in" aria-labelledby="hw-h">
      <div className="card-head">
        <div className="row">
          <span className="swatch" style={{ background: "var(--series-hw)" }} />
          <h2 id="hw-h"><Cpu size={16} style={{ verticalAlign: -3 }} /> Hardware branch</h2>
          <span className="sub">EfficientNetB0 features · PCA {`→`} Mahalanobis</span>
        </div>
        <LevelChip level={h.severity.level} prefix="Severity" />
      </div>
      <div className="card-body stack">
        <div className="grid g-3">
          <div>
            <div className="upper">Verdict</div>
            <div style={{ fontSize: 22, fontWeight: 650 }}>{h.anomaly_detected ? "Anomaly" : "Normal"}</div>
          </div>
          <div><div className="upper">Score / threshold</div><div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{h.score_ratio.toFixed(2)}×</div></div>
          <div><div className="upper">Anomalous area</div><div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{h.localization.affected_area_percent.toFixed(1)}%</div></div>
        </div>
        <div className="stack-sm">
          <div className="row between small">
            <span className="text-2">Anomaly score <span className="num">{h.anomaly_score.toFixed(1)}</span></span>
            <span className="muted">threshold <span className="num">{h.threshold.toFixed(1)}</span></span>
          </div>
          <div className="meter" role="img" aria-label={`Score ${h.anomaly_score.toFixed(1)} against threshold ${h.threshold.toFixed(1)}`}>
            <div className="fill" style={{ width: `${Math.min(h.score_ratio / max, 1) * 100}%`, ["--tone" as string]: h.anomaly_detected ? "var(--critical)" : "var(--good)" }} />
            <div className="marker" style={{ left: `${(1 / max) * 100}%` }} />
          </div>
        </div>
        <XaiViewer image={h.image} xai={h.xai} regions={h.localization.regions} tag="Hardware"
          normalize={(v) => Math.min(v / 3, 1)} format={(v) => `${v.toFixed(2)}×`} />
        <div className="grid g-2">
          <div className="stack-sm">
            <span className="upper">Normality reference</span>
            <dl className="kv">
              <dt>Reference</dt><dd>{h.reference}{h.category ? ` · ${h.category}` : ""}</dd>
              <dt>Max spatial distance</dt><dd>{h.localization.max_spatial_score.toFixed(1)}</dd>
              <dt>Spatial normal p99</dt><dd>{h.xai.spatial_p99?.toFixed(1)}</dd>
              <dt>Regions</dt><dd>{h.localization.regions.length}</dd>
            </dl>
            {nearest.length > 0 && (
              <p className="tiny muted">Nearest categories: {nearest.map(([k, d]) => `${k} (${d.toFixed(1)})`).join(", ")}</p>
            )}
          </div>
          <div className="stack-sm">
            <span className="upper">Severity {fixed(h.severity.score)}</span>
            <SeverityScale score={h.severity.score} label="Hardware severity" />
            <Components items={[["Area", c.area, 0.4], ["Intensity", c.intensity, 0.35], ["Image score", c.image, 0.25]]} />
            <p className="small text-2">{h.severity.reason}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ fusion */
export function FusionPanel({ d }: { d: Inspection }) {
  const f = d.fusion;
  const terms = [
    { key: "mobile", name: "Screen", color: "var(--series-screen)", score: f.mobile_normalized },
    { key: "mvtec", name: "Hardware", color: "var(--series-hw)", score: f.mvtec_normalized },
  ].filter((t) => t.score != null) as { key: string; name: string; color: string; score: number }[];
  return (
    <section className="card" aria-labelledby="fusion-h">
      <div className="card-head">
        <h2 id="fusion-h"><GitMerge size={16} style={{ verticalAlign: -3 }} /> Decision intelligence</h2>
        <span className="sub">Normalize → weighted fusion → decision engine</span>
      </div>
      <div className="card-body stack">
        <div className="fusion-eq">
          {terms.map((t, i) => (
            <FusionTerm key={t.key} t={t} w={f.weights[t.key]} last={i === terms.length - 1} />
          ))}
          {terms.length === 1 && <><div className="fusion-op">&nbsp;</div><div /></>}
          <div className="fusion-op">=</div>
          <div className="fusion-term" style={{ background: "var(--accent-soft)" }}>
            <div className="upper">Unified severity</div>
            <div className="big">{f.unified_score.toFixed(3)}</div>
            <LevelChip level={f.unified_level} />
          </div>
        </div>
        <div>
          <div className="stackbar" role="img" aria-label="Contribution of each branch to the unified score">
            {terms.map((t) => (
              <span key={t.key} style={{ width: `${t.score * f.weights[t.key] * 100}%`, background: t.color }} title={`${t.name}: ${(t.score * f.weights[t.key]).toFixed(3)}`} />
            ))}
          </div>
          <div className="row small muted" style={{ marginTop: 6, gap: 16 }}>
            {terms.map((t) => (
              <span key={t.key} className="row" style={{ gap: 6 }}>
                <span className="swatch" style={{ background: t.color }} />{t.name} contributes <span className="num text-2">{(t.score * f.weights[t.key]).toFixed(3)}</span>
              </span>
            ))}
          </div>
        </div>
        {terms.length === 1 && (
          <div className="banner info"><Info size={16} /><span>Only one branch was inspected, so its weight was renormalized to 1.0.</span></div>
        )}
        <div className="stack-sm">
          <span className="upper">Rules applied</span>
          <div className="rules">
            {d.decision.rules.map((r, i) => (
              <div key={i} className="rule">
                <Scale size={15} />
                <span>{r.text}</span>
                <ActionChip action={r.effect} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function FusionTerm({ t, w, last }: { t: { name: string; color: string; score: number }; w: number; last: boolean }) {
  return (
    <>
      <div className="fusion-term">
        <div className="row" style={{ gap: 6 }}><span className="swatch" style={{ background: t.color }} /><span className="upper">{t.name}</span></div>
        <div className="big">{t.score.toFixed(3)}</div>
        <div className="small muted">× weight <span className="num">{w.toFixed(2)}</span></div>
      </div>
      {!last && <div className="fusion-op">+</div>}
    </>
  );
}

/* ------------------------------------------------------------ cost */
export function CostPanel({ d }: { d: Inspection }) {
  const c = d.cost;
  const max = Math.max(...c.options.map((o) => o.total), c.value_limit);
  const [open, setOpen] = useState<Action>(c.recommended);
  const sel = c.options.find((o) => o.action === open) ?? c.options[0];
  return (
    <section className="card" aria-labelledby="cost-h">
      <div className="card-head">
        <h2 id="cost-h">Cost-aware estimate</h2>
        <span className="sub">Device value {money(c.device_value, c.currency)} · limit {money(c.value_limit, c.currency)}</span>
      </div>
      <div className="card-body stack">
        <div className="stack-sm">
          {c.options.map((o) => {
            const m = ACTION_META[o.action];
            return (
              <button key={o.action} onClick={() => setOpen(o.action)} className="prob"
                style={{ gridTemplateColumns: "96px 1fr 72px", background: open === o.action ? "var(--surface-2)" : "transparent", border: 0, borderRadius: 8, padding: "6px 8px", cursor: "pointer", textAlign: "left" }}
                aria-pressed={open === o.action}>
                <span className="row" style={{ gap: 6, fontWeight: o.action === c.recommended ? 650 : 450 }}>
                  <m.icon size={14} color={m.color} /> {o.label}
                </span>
                <div className="track" style={{ position: "relative" }}>
                  <div className="bar" style={{ width: `${(o.total / max) * 100}%`, background: m.color, opacity: o.action === c.recommended ? 1 : 0.45 }} />
                  <div style={{ position: "absolute", top: -3, bottom: -3, width: 2, left: `${(c.value_limit / max) * 100}%`, background: "var(--text)", opacity: 0.5 }} title="Repair-to-value limit" />
                </div>
                <span className="num small" style={{ textAlign: "right" }}>{money(o.total, c.currency)}</span>
              </button>
            );
          })}
          <span className="tiny muted">Vertical line = repair-to-value limit. Recommended path in bold.</span>
        </div>
        <table className="table" style={{ fontSize: 13 }}>
          <thead><tr><th>{sel.label} work item</th><th style={{ textAlign: "right" }}>Parts</th><th style={{ textAlign: "right" }}>Hours</th><th style={{ textAlign: "right" }}>Cost</th></tr></thead>
          <tbody>
            {sel.items.map((it) => (
              <tr key={it.key}>
                <td>{it.label}</td>
                <td className="num" style={{ textAlign: "right" }}>{money(it.parts, c.currency)}</td>
                <td className="num" style={{ textAlign: "right" }}>{it.hours.toFixed(2)}</td>
                <td className="num" style={{ textAlign: "right" }}>{money(it.cost, c.currency)}</td>
              </tr>
            ))}
            <tr><td><strong>Total</strong></td><td /><td /><td className="num" style={{ textAlign: "right", fontWeight: 650 }}>{money(sel.total, c.currency)}</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ recommendations */
export function RecommendationsPanel({ d }: { d: Inspection }) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setDone((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });
  const icon = { screen: Smartphone, hardware: Cpu, unified: GitMerge };
  return (
    <section className="card" aria-labelledby="rec-h">
      <div className="card-head">
        <h2 id="rec-h"><ClipboardCheck size={16} style={{ verticalAlign: -3 }} /> Work checklist</h2>
        <span className="sub num">{done.size}/{d.recommendations.length} done</span>
      </div>
      <div className="card-body">
        <ul className="checklist">
          {d.recommendations.map((r, i) => {
            const Icon = icon[r.source];
            return (
              <li key={i} className={done.has(i) ? "done" : ""} onClick={() => toggle(i)}>
                <input type="checkbox" checked={done.has(i)} onChange={() => toggle(i)} onClick={(e) => e.stopPropagation()} aria-label={r.text} />
                <span>{r.text}</span>
                <span className="row" style={{ gap: 6 }}>
                  {r.priority === "high" && <span className="chip tone-critical" style={{ height: 20 }}>Priority</span>}
                  <Icon size={14} className="muted" aria-label={r.source} />
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ AI report */
export function ReportPanel({ d, onUpdate, llmAvailable }: { d: Inspection; onUpdate: (e: Explanation) => void; llmAvailable: boolean }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const e = d.explanation;
  const regenerate = async () => {
    setBusy(true);
    try {
      const out = await api.explain(d.id);
      onUpdate(out);
      toast(out.source === "llm" ? "AI report regenerated" : "LLM unavailable — template report written");
    } catch (err) {
      toast((err as Error).message);
    } finally { setBusy(false); }
  };
  return (
    <section className="card" aria-labelledby="rep-h">
      <div className="card-head">
        <h2 id="rep-h"><FileText size={16} style={{ verticalAlign: -3 }} /> Inspection report</h2>
        <div className="row">
          {e && (
            <span className={`chip ${e.source === "llm" ? "tone-accent" : "tone-neutral"}`}>
              {e.source === "llm" ? <><Bot size={13} /> {e.model}</> : <><FileText size={13} /> Template</>}
            </span>
          )}
          <button className="btn btn-sm no-print" onClick={regenerate} disabled={busy} title={llmAvailable ? "Regenerate with the LLM" : "Set ANTHROPIC_API_KEY on the server to enable LLM reports"}>
            {busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Regenerate
          </button>
        </div>
      </div>
      <div className="card-body">
        {!e ? <p className="muted">No report yet.</p> : (
          <div className="stack report-text">
            <p style={{ fontSize: 16, fontWeight: 600 }}>{e.headline}</p>
            <p className="text-2">{e.summary}</p>
            <div className="grid g-2">
              <div className="stack-sm"><span className="upper">Screen</span><p className="small">{e.screen_assessment}</p></div>
              <div className="stack-sm"><span className="upper">Hardware</span><p className="small">{e.hardware_assessment}</p></div>
            </div>
            <div className="stack-sm"><span className="upper">Decision rationale</span><p className="small">{e.decision_rationale}</p></div>
            {e.risks.length > 0 && (
              <div className="stack-sm">
                <span className="upper">Risks & limitations</span>
                <ul className="small text-2" style={{ margin: 0, paddingLeft: 18 }}>{e.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
            )}
            {e.next_steps.length > 0 && (
              <div className="stack-sm">
                <span className="upper">Next steps</span>
                <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>{e.next_steps.map((r, i) => <li key={i}>{r}</li>)}</ol>
              </div>
            )}
            {e.source === "template" && !llmAvailable && (
              <p className="tiny muted no-print">Written by the built-in template. Set ANTHROPIC_API_KEY on the server for LLM-written reports.</p>
            )}
            {e.llm_error && <p className="tiny muted">LLM error: {e.llm_error}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ engineer feedback */
export function FeedbackPanel({ d, onSaved }: { d: Inspection; onSaved: (f: Feedback) => void }) {
  const toast = useToast();
  const existing = d.feedback;
  const [verdict, setVerdict] = useState<Feedback["verdict"]>(existing?.verdict ?? "approved");
  const [engineer, setEngineer] = useState(existing?.engineer ?? (() => { try { return localStorage.getItem("engineer") ?? ""; } catch { return ""; } })());
  const [screenClass, setScreenClass] = useState<ScreenClass | "">(existing?.corrected_screen_class ?? "");
  const [hw, setHw] = useState<"" | "true" | "false">(existing?.corrected_hardware_anomaly == null ? "" : existing.corrected_hardware_anomaly ? "true" : "false");
  const [action, setAction] = useState<Action | "">(existing?.corrected_action ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(!existing);

  const submit = async () => {
    setBusy(true);
    try {
      try { localStorage.setItem("engineer", engineer); } catch { /* storage unavailable */ }
      const fb = await api.feedback(d.id, {
        verdict, engineer, notes,
        corrected_screen_class: verdict === "corrected" && screenClass ? screenClass : null,
        corrected_hardware_anomaly: verdict === "corrected" && hw ? hw === "true" : null,
        corrected_action: verdict === "corrected" && action ? action : null,
      });
      onSaved(fb);
      setEditing(false);
      toast("Engineer review saved");
    } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  };

  if (existing && !editing) {
    const tone = existing.verdict === "approved" ? "tone-good" : existing.verdict === "corrected" ? "tone-warning" : "tone-critical";
    return (
      <section className="card" aria-labelledby="fb-h">
        <div className="card-head">
          <h2 id="fb-h"><UserCheck size={16} style={{ verticalAlign: -3 }} /> Engineer review</h2>
          <button className="btn btn-sm no-print" onClick={() => setEditing(true)}>Edit</button>
        </div>
        <div className="card-body stack-sm">
          <div className="row"><span className={`chip ${tone}`}>{cap(existing.verdict)}</span>
            <span className="small muted">by {existing.engineer || "unknown"} · {existing.submitted_at && new Date(existing.submitted_at).toLocaleString()}</span></div>
          {existing.corrected_screen_class && <p className="small">Screen class corrected to <strong>{existing.corrected_screen_class}</strong></p>}
          {existing.corrected_hardware_anomaly != null && <p className="small">Hardware anomaly corrected to <strong>{existing.corrected_hardware_anomaly ? "present" : "absent"}</strong></p>}
          {existing.corrected_action && <p className="small">Decision corrected to <ActionChip action={existing.corrected_action} /></p>}
          {existing.notes && <p className="small text-2">“{existing.notes}”</p>}
        </div>
      </section>
    );
  }

  return (
    <section className="card no-print" aria-labelledby="fb-h">
      <div className="card-head">
        <h2 id="fb-h"><UserCheck size={16} style={{ verticalAlign: -3 }} /> Engineer review</h2>
        <span className="sub">Stored as feedback for retraining & threshold refinement</span>
      </div>
      <div className="card-body stack">
        <div className="segmented" role="group" aria-label="Verdict">
          <button aria-pressed={verdict === "approved"} onClick={() => setVerdict("approved")}><Check size={14} /> Approve</button>
          <button aria-pressed={verdict === "corrected"} onClick={() => setVerdict("corrected")}><Sparkles size={14} /> Correct</button>
          <button aria-pressed={verdict === "rejected"} onClick={() => setVerdict("rejected")}><X size={14} /> Reject</button>
        </div>
        {verdict === "corrected" && (
          <div className="grid g-3 fade-in">
            {d.screen && (
              <div className="field">
                <label htmlFor="fb-class">Actual screen class</label>
                <select id="fb-class" className="select" value={screenClass} onChange={(e) => setScreenClass(e.target.value as ScreenClass)}>
                  <option value="">Unchanged ({d.screen.predicted_class})</option>
                  {CLASSES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}
                </select>
              </div>
            )}
            {d.hardware && (
              <div className="field">
                <label htmlFor="fb-hw">Hardware anomaly</label>
                <select id="fb-hw" className="select" value={hw} onChange={(e) => setHw(e.target.value as "" | "true" | "false")}>
                  <option value="">Unchanged ({d.hardware.anomaly_detected ? "present" : "absent"})</option>
                  <option value="true">Present</option>
                  <option value="false">Absent</option>
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor="fb-action">Correct decision</label>
              <select id="fb-action" className="select" value={action} onChange={(e) => setAction(e.target.value as Action)}>
                <option value="">Unchanged ({d.decision.label})</option>
                {(Object.keys(ACTION_META) as Action[]).map((a) => <option key={a} value={a}>{ACTION_META[a].label}</option>)}
              </select>
            </div>
          </div>
        )}
        <div className="grid g-2">
          <div className="field">
            <label htmlFor="fb-eng">Engineer</label>
            <input id="fb-eng" className="input" value={engineer} onChange={(e) => setEngineer(e.target.value)} placeholder="Name or ID" />
          </div>
          <div className="field">
            <label htmlFor="fb-notes">Notes</label>
            <input id="fb-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did you observe?" />
          </div>
        </div>
        <div className="row">
          <button className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? <Loader2 size={15} className="spin" /> : <UserCheck size={15} />} Submit review
          </button>
          {existing && <button className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
        </div>
      </div>
    </section>
  );
}

export function ReviewBanner({ d }: { d: Inspection }) {
  if (!d.decision.needs_review) return null;
  return (
    <div className={`banner ${d.mode === "demo" ? "danger" : "warn"}`}>
      <AlertTriangle size={18} />
      <div className="stack-sm">
        <strong>Engineer confirmation required</strong>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          {d.decision.review_reasons.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
      </div>
    </div>
  );
}
