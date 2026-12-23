import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, Printer, ScanLine, Trash2 } from "lucide-react";
import { api, type Inspection } from "../api";
import { useHealth } from "../App";
import {
  CostPanel, FeedbackPanel, FusionPanel, HardwarePanel, RecommendationsPanel, ReportPanel,
  ReviewBanner, ScreenPanel,
} from "../components/panels";
import { ACTION_META, ErrorState, Gauge, LevelChip, Loading, money, useAsync, useToast, when } from "../components/ui";

function Hero({ d }: { d: Inspection }) {
  const m = ACTION_META[d.decision.action];
  const Icon = m.icon;
  const bands = (d as any).settings_snapshot?.severity_bands;
  return (
    <section className={`card hero ${m.tone}`} aria-label="Final decision">
      <div className="stack">
        <span className="upper">Final decision</span>
        <div className="action"><span className="glyph"><Icon size={28} /></span>{m.label}</div>
        <p className="lead">{d.explanation?.headline ?? d.decision.summary}</p>
        <div className="row row-wrap">
          <LevelChip level={d.fusion.unified_level} prefix="Unified" />
          <span className="chip">Est. {money(d.cost.recommended_total, d.cost.currency)}</span>
          {d.screen && <span className="chip"><span className="swatch" style={{ background: "var(--series-screen)" }} />Screen: {d.screen.predicted_class}</span>}
          {d.hardware && <span className="chip"><span className="swatch" style={{ background: "var(--series-hw)" }} />Hardware: {d.hardware.anomaly_detected ? "anomaly" : "normal"}</span>}
          {d.mode === "demo" && <span className="chip tone-warning">Simulated</span>}
        </div>
      </div>
      <div className="stack" style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: "100%", maxWidth: 300 }}>
          <Gauge value={d.fusion.unified_score} bands={bands} caption="Unified severity" />
        </div>
        <div className="row small muted" style={{ gap: 14 }}>
          {(["PASS", "REPAIR", "REFURBISH", "REPLACE"] as const).map((a) => (
            <span key={a} className="row" style={{ gap: 5, fontWeight: a === d.decision.action ? 650 : 400, color: a === d.decision.action ? "var(--text)" : undefined }}>
              <span className="swatch" style={{ background: ACTION_META[a].color, borderRadius: 99 }} />{ACTION_META[a].label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function InspectionDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { health } = useHealth();
  const { data: d, error, loading, reload, setData } = useAsync(() => api.get(id), [id]);

  if (loading && !d) return <div className="page"><Loading label="Loading inspection" /></div>;
  if (error || !d) return <div className="page"><ErrorState error={error ?? "Not found"} retry={reload} /></div>;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `inspection-${d.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const remove = async () => {
    if (!window.confirm("Delete this inspection and its images? This cannot be undone.")) return;
    await api.remove(d.id);
    toast("Inspection deleted");
    nav("/history");
  };

  return (
    <div className="page stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <Link to="/history" className="row small muted no-print" style={{ gap: 6, marginBottom: 8 }}><ArrowLeft size={14} /> All inspections</Link>
          <h1>{d.device.label}</h1>
          <p className="mono small">#{d.id} · {when(d.created_at)} · {d.mode === "live" ? "live models" : "demo"}{d.timings.screen_ms ? ` · screen ${d.timings.screen_ms} ms` : ""}{d.timings.hardware_ms ? ` · hardware ${d.timings.hardware_ms} ms` : ""}</p>
        </div>
        <div className="row no-print">
          <button className="btn" onClick={() => window.print()}><Printer size={15} /> Print report</button>
          <button className="btn" onClick={exportJson}><Download size={15} /> JSON</button>
          <button className="btn btn-ghost btn-danger icon-btn" onClick={remove} aria-label="Delete inspection"><Trash2 size={16} /></button>
          <Link to="/inspect" className="btn btn-primary"><ScanLine size={15} /> New</Link>
        </div>
      </div>

      <Hero d={d} />
      <ReviewBanner d={d} />

      <div className={`grid ${d.screen && d.hardware ? "g-2" : ""}`} style={{ alignItems: "start" }}>
        {d.screen && <ScreenPanel s={d.screen} />}
        {d.hardware && <HardwarePanel h={d.hardware} />}
      </div>

      <div className="grid g-2" style={{ alignItems: "start" }}>
        <FusionPanel d={d} />
        <CostPanel d={d} />
      </div>

      <div className="grid g-2" style={{ alignItems: "start" }}>
        <ReportPanel d={d} llmAvailable={!!health?.llm.available}
          onUpdate={(e) => setData({ ...d, explanation: e })} />
        <div className="stack">
          <RecommendationsPanel d={d} />
          <FeedbackPanel d={d} onSaved={(f) => setData({ ...d, feedback: f })} />
        </div>
      </div>
      {d.device.notes && (
        <div className="card card-pad"><span className="upper">Intake notes</span><p style={{ marginTop: 6 }}>{d.device.notes}</p></div>
      )}
    </div>
  );
}
