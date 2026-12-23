import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ClipboardCheck, Gauge as GaugeIcon, ScanLine, ShieldCheck, TriangleAlert, UserCheck } from "lucide-react";
import { api, type Action, type Stats } from "../api";
import { useHealth } from "../App";
import { ACTION_META, ActionChip, Empty, ErrorState, Loading, cap, fixed, pct, useAsync, when } from "../components/ui";

const ACTIONS: Action[] = ["PASS", "REPAIR", "REFURBISH", "REPLACE"];

function DecisionMix({ s }: { s: Stats }) {
  const total = Math.max(1, ACTIONS.reduce((n, a) => n + s.actions[a], 0));
  return (
    <div className="stack">
      <div className="stackbar" style={{ height: 18 }} role="img" aria-label="Decision distribution">
        {ACTIONS.map((a) => s.actions[a] > 0 && (
          <span key={a} style={{ width: `${(s.actions[a] / total) * 100}%`, background: ACTION_META[a].color }} title={`${ACTION_META[a].label}: ${s.actions[a]}`} />
        ))}
      </div>
      <div className="grid g-4 mix" style={{ gap: 10 }}>
        {ACTIONS.map((a) => {
          const Icon = ACTION_META[a].icon;
          return (
            <div key={a} className="stack-sm">
              <span className="row small text-2" style={{ gap: 6 }}><Icon size={14} color={ACTION_META[a].color} />{ACTION_META[a].label}</span>
              <span className="num" style={{ fontSize: 20, fontWeight: 600 }}>{s.actions[a]}</span>
              <span className="tiny muted">{pct(s.actions[a] / total, 0)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Trend({ s }: { s: Stats }) {
  const [hover, setHover] = useState<number | null>(null);
  const pts = s.trend;
  if (pts.length < 2) return <p className="small muted">The unified-severity trend appears after two or more inspections.</p>;
  const W = 600, H = 150, P = 8;
  const x = (i: number) => P + (i * (W - 2 * P)) / (pts.length - 1);
  const y = (v: number) => H - P - v * (H - 2 * P);
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Unified severity of recent inspections" onMouseLeave={() => setHover(null)}>
        {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="var(--grid)" strokeWidth={1} />)}
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
        <polyline fill="none" stroke="var(--accent)" strokeWidth={2} points={pts.map((p, i) => `${x(i)},${y(p.score)}`).join(" ")} />
        {pts.map((p, i) => (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect x={x(i) - 10} y={0} width={20} height={H} fill="transparent" />
            <circle cx={x(i)} cy={y(p.score)} r={hover === i ? 6 : 4} fill={ACTION_META[p.action].color} stroke="var(--surface)" strokeWidth={2} />
          </g>
        ))}
      </svg>
      {hover != null && (
        <div className="card" style={{ position: "absolute", top: 0, left: `min(calc(${(x(hover) / W) * 100}% + 8px), calc(100% - 170px))`, padding: "8px 10px", pointerEvents: "none", width: 160 }}>
          <div className="tiny muted">{when(pts[hover].created_at)}</div>
          <div className="row between small"><span>Unified</span><span className="num">{fixed(pts[hover].score)}</span></div>
          <div style={{ marginTop: 4 }}><ActionChip action={pts[hover].action} /></div>
        </div>
      )}
      <div className="row tiny muted between"><span>older</span><Link to="/history">Table view</Link><span>newest</span></div>
    </div>
  );
}

export default function Dashboard() {
  const { health } = useHealth();
  const { data: s, error, loading, reload } = useAsync(api.stats);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p>Screen defects and hardware anomalies are analyzed by separate models, then fused into one Repair / Refurbish / Replace decision.</p>
        </div>
        <Link to="/inspect" className="btn btn-primary btn-lg"><ScanLine size={17} /> New inspection</Link>
      </div>

      {error && <ErrorState error={error} retry={reload} />}
      {loading && !s && <Loading />}
      {s && (
        <div className="stack" style={{ gap: 16 }}>
          <div className="grid g-4">
            <div className="card stat">
              <div className="row between"><span className="upper">Inspections</span><span className="icon"><ClipboardCheck size={16} /></span></div>
              <span className="value num">{s.total}</span>
              <span className="foot">{s.live} with live models · {s.total - s.live} simulated</span>
            </div>
            <div className="card stat">
              <div className="row between"><span className="upper">Awaiting review</span><span className="icon" style={{ background: "color-mix(in srgb, var(--warning) 18%, transparent)", color: "#b57f00" }}><TriangleAlert size={16} /></span></div>
              <span className="value num">{s.needs_review}</span>
              <span className="foot">Flagged by confidence or threshold rules</span>
            </div>
            <div className="card stat">
              <div className="row between"><span className="upper">Engineer agreement</span><span className="icon"><UserCheck size={16} /></span></div>
              <span className="value num">{s.agreement_rate == null ? "—" : pct(s.agreement_rate, 0)}</span>
              <span className="foot">{s.reviewed} reviewed result{s.reviewed === 1 ? "" : "s"}</span>
            </div>
            <div className="card stat">
              <div className="row between"><span className="upper">Mean unified severity</span><span className="icon"><GaugeIcon size={16} /></span></div>
              <span className="value num">{fixed(s.mean_unified)}</span>
              <span className="foot">{s.hardware_anomalies}/{s.hardware_inspected} hardware anomalies</span>
            </div>
          </div>

          {s.total === 0 ? (
            <div className="card">
              <Empty icon={ScanLine} title="No inspections yet"
                body="Run your first inspection with a screen photo, a component photo, or both. Results, heatmaps and decisions will show up here."
                action={<Link to="/inspect" className="btn btn-primary"><ScanLine size={15} /> Start an inspection</Link>} />
            </div>
          ) : (
            <>
              <div className="grid g-2">
                <section className="card">
                  <div className="card-head"><h2>Decision mix</h2><span className="sub">All inspections</span></div>
                  <div className="card-body"><DecisionMix s={s} /></div>
                </section>
                <section className="card">
                  <div className="card-head"><h2>Unified severity</h2><span className="sub">Last {s.trend.length} · dot colour = decision</span></div>
                  <div className="card-body"><Trend s={s} /></div>
                </section>
              </div>
              <div className="grid split-2-1">
                <section className="card">
                  <div className="card-head">
                    <h2>Recent inspections</h2>
                    <Link to="/history" className="btn btn-sm btn-ghost">View all <ArrowRight size={14} /></Link>
                  </div>
                  <div className="card-body" style={{ paddingTop: 6 }}>
                    <div className="stack-sm">
                      {s.recent.map((r) => (
                        <Link key={r.id} to={`/inspections/${r.id}`} className="row" style={{ padding: "8px 6px", borderRadius: 10 }}>
                          {r.thumbnail ? <img className="thumb" src={r.thumbnail} alt="" /> : <div className="thumb" />}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 550, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.device.label}</div>
                            <div className="tiny muted">{when(r.created_at)} · {r.screen_class ? cap(r.screen_class) : "no screen"} · {r.hardware_anomaly == null ? "no hardware" : r.hardware_anomaly ? "hw anomaly" : "hw normal"}</div>
                          </div>
                          <span className="num small text-2">{fixed(r.unified_score)}</span>
                          <ActionChip action={r.action} />
                        </Link>
                      ))}
                    </div>
                  </div>
                </section>
                <section className="card">
                  <div className="card-head"><h2>Feedback loop</h2><span className="sub">Corrections → retraining</span></div>
                  <div className="card-body stack-sm">
                    {s.top_corrections.length === 0 ? (
                      <p className="small muted">No corrections yet. Engineer corrections are stored with each inspection and summarized here to guide retraining and threshold refinement.</p>
                    ) : s.top_corrections.map(([k, n]) => (
                      <div key={k} className="row between small"><span className="text-2">{k}</span><span className="num">{n}</span></div>
                    ))}
                    <div className="divider" />
                    <span className="upper">Screen classes seen</span>
                    {Object.entries(s.screen_classes).map(([k, n]) => (
                      <div key={k} className="prob" style={{ gridTemplateColumns: "70px 1fr 30px" }}>
                        <span className="small text-2">{cap(k)}</span>
                        <div className="track"><div className="bar" style={{ width: `${(n / Math.max(1, ...Object.values(s.screen_classes))) * 100}%`, opacity: 0.8 }} /></div>
                        <span className="num small" style={{ textAlign: "right" }}>{n}</span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}

          {health && (
            <section className="card card-pad">
              <div className="row between row-wrap">
                <div className="row"><ShieldCheck size={18} color="var(--accent)" /><h2>System</h2></div>
                <span className="small muted mono">{health.artifacts_dir}</span>
              </div>
              <div className="grid g-4" style={{ marginTop: 12 }}>
                <div><div className="upper">Screen model</div><div>{health.engine.mobile}</div></div>
                <div><div className="upper">Hardware model</div><div>{health.engine.mvtec}{health.engine.mvtec_reference ? ` · ${health.engine.mvtec_reference}` : ""}</div></div>
                <div><div className="upper">Report writer</div><div>{health.llm.available ? health.llm.model : "Template (no API key)"}</div></div>
                <div><div className="upper">Storage</div><div>{health.store === "mongodb" ? "MongoDB" : "Local JSON files"}</div></div>
              </div>
              {health.engine.errors.length > 0 && (
                <ul className="small muted" style={{ margin: "12px 0 0", paddingLeft: 18 }}>
                  {health.engine.errors.map((e) => <li key={e}>{e}</li>)}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
