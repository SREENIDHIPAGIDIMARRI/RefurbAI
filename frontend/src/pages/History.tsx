import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { History as HistoryIcon, ScanLine, Search } from "lucide-react";
import { api, type Action } from "../api";
import { ACTION_META, ActionChip, Empty, ErrorState, LevelChip, Loading, cap, money, pct, useAsync, when } from "../components/ui";

const REVIEW_TONE = { pending: "tone-neutral", approved: "tone-good", corrected: "tone-warning", rejected: "tone-critical" } as const;

export default function HistoryPage() {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [action, setAction] = useState<Action | "">("");
  const [review, setReview] = useState("");
  const { data, error, loading, reload } = useAsync(api.list);

  const rows = useMemo(() => (data ?? []).filter((r) =>
    (!action || r.action === action)
    && (!review || r.review_status === review)
    && (!q || `${r.id} ${r.device.label} ${r.screen_class ?? ""}`.toLowerCase().includes(q.toLowerCase())),
  ), [data, q, action, review]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Inspections</h1>
          <p>Every stored result with its decision, severity and engineer review status.</p>
        </div>
        <Link to="/inspect" className="btn btn-primary"><ScanLine size={15} /> New inspection</Link>
      </div>

      <div className="row row-wrap" style={{ marginBottom: 14 }}>
        <div style={{ position: "relative", flex: "1 1 240px", maxWidth: 360 }}>
          <Search size={15} style={{ position: "absolute", left: 11, top: 11 }} className="muted" />
          <input className="input" style={{ paddingLeft: 34 }} placeholder="Search device, ID or class" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search inspections" />
        </div>
        <div className="segmented" role="group" aria-label="Filter by decision">
          <button aria-pressed={action === ""} onClick={() => setAction("")}>All</button>
          {(Object.keys(ACTION_META) as Action[]).map((a) => (
            <button key={a} aria-pressed={action === a} onClick={() => setAction(a)}>{ACTION_META[a].label}</button>
          ))}
        </div>
        <select className="select" style={{ width: 170 }} value={review} onChange={(e) => setReview(e.target.value)} aria-label="Filter by review status">
          <option value="">Any review status</option>
          <option value="pending">Pending review</option>
          <option value="approved">Approved</option>
          <option value="corrected">Corrected</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {error && <ErrorState error={error} retry={reload} />}
      {loading && !data && <Loading />}
      {data && (data.length === 0 ? (
        <div className="card"><Empty icon={HistoryIcon} title="No inspections stored" body="Completed inspections are saved automatically and listed here."
          action={<Link to="/inspect" className="btn btn-primary"><ScanLine size={15} /> Run one now</Link>} /></div>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr><th /><th>Device</th><th>Decision</th><th>Unified</th><th>Screen</th><th>Hardware</th><th>Est. cost</th><th>Review</th><th>Date</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => nav(`/inspections/${r.id}`)}>
                  <td style={{ width: 60 }}>{r.thumbnail ? <img className="thumb" src={r.thumbnail} alt="" /> : <div className="thumb" />}</td>
                  <td>
                    <Link to={`/inspections/${r.id}`} style={{ fontWeight: 550 }} onClick={(e) => e.stopPropagation()}>{r.device.label}</Link>
                    <div className="tiny muted mono">#{r.id}{r.mode === "demo" ? " · simulated" : ""}</div>
                  </td>
                  <td><ActionChip action={r.action} /></td>
                  <td>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="num small">{r.unified_score.toFixed(2)}</span>
                      <LevelChip level={r.unified_level} />
                    </div>
                  </td>
                  <td className="small">{r.screen_class ? <>{cap(r.screen_class)} <span className="muted num">{pct(r.screen_confidence, 0)}</span></> : <span className="muted">—</span>}</td>
                  <td className="small">{r.hardware_anomaly == null ? <span className="muted">—</span> : r.hardware_anomaly ? "Anomaly" : "Normal"}</td>
                  <td className="num small">{money(r.estimated_cost, r.currency)}</td>
                  <td><span className={`chip ${REVIEW_TONE[r.review_status]}`}>{r.needs_review && r.review_status === "pending" ? "Needs review" : cap(r.review_status)}</span></td>
                  <td className="small muted" style={{ whiteSpace: "nowrap" }}>{when(r.created_at)}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: "center", padding: 30 }}>No inspections match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
