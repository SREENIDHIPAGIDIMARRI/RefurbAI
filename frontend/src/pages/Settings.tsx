import { useEffect, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { api, type Settings } from "../api";
import { ACTION_META, ErrorState, Loading, cap, money, useAsync, useToast } from "../components/ui";

function Num({ label, value, onChange, step = 0.01, min = 0, max, hint, suffix }: {
  label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; hint?: string; suffix?: string;
}) {
  const id = label.replace(/\W+/g, "-").toLowerCase();
  return (
    <div className="field">
      <label htmlFor={id}>{label}{suffix && <span className="muted"> ({suffix})</span>}</label>
      <input id={id} className="input num" type="number" step={step} min={min} max={max} value={value}
        onChange={(e) => onChange(e.target.value === "" ? 0 : +e.target.value)} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

function BandPreview({ s }: { s: Settings }) {
  const d = s.decision;
  const edges: [keyof typeof ACTION_META, number, number][] = [
    ["PASS", 0, d.pass_max], ["REPAIR", d.pass_max, d.repair_max], ["REFURBISH", d.repair_max, d.refurbish_max], ["REPLACE", d.refurbish_max, 1],
  ];
  return (
    <div>
      <div className="stackbar" style={{ height: 22 }} role="img" aria-label="Decision bands on the unified severity scale">
        {edges.map(([a, lo, hi]) => (
          <span key={a} style={{ width: `${Math.max(0, hi - lo) * 100}%`, background: ACTION_META[a].color, display: "grid", placeItems: "center", fontSize: 11, fontWeight: 600, color: "#111" }}>
            {hi - lo > 0.12 ? ACTION_META[a].label : ""}
          </span>
        ))}
      </div>
      <div className="row between tiny muted" style={{ marginTop: 4 }}><span>0.0</span><span>unified severity</span><span>1.0</span></div>
    </div>
  );
}

export default function SettingsPage() {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(api.settings);
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setS(structuredClone(data)); }, [data]);

  if (loading && !s) return <div className="page"><Loading /></div>;
  if (error || !s) return <div className="page"><ErrorState error={error ?? "Unavailable"} retry={reload} /></div>;

  const set = (fn: (d: Settings) => void) => setS((prev) => { const n = structuredClone(prev!); fn(n); return n; });
  const dirty = JSON.stringify(s) !== JSON.stringify(data);
  const wTotal = s.fusion.mobile_weight + s.fusion.mvtec_weight || 1;

  const save = async () => {
    setBusy(true);
    try { const out = await api.saveSettings(s); setS(out); reload(); toast("Settings saved — applies to new inspections"); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  const reset = async () => {
    if (!window.confirm("Reset all settings to the notebook defaults?")) return;
    const out = await api.resetSettings(); setS(out); reload(); toast("Settings reset to defaults");
  };

  return (
    <div className="page stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Settings</h1>
          <p>Business rules for fusion, decisions and cost. Changes apply to new inspections; each stored result keeps a snapshot of the rules it used.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={reset}><RotateCcw size={15} /> Defaults</button>
          <button className="btn btn-primary" onClick={save} disabled={!dirty || busy}>{busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Save changes</button>
        </div>
      </div>

      <div className="grid g-2" style={{ alignItems: "start" }}>
        <section className="card card-pad stack">
          <h2>Weighted fusion</h2>
          <p className="small text-2">How much each branch's normalized severity contributes to the unified score.</p>
          <div className="field">
            <label htmlFor="w-screen">Screen weight · effective {(s.fusion.mobile_weight / wTotal).toFixed(2)}</label>
            <input id="w-screen" type="range" min={0} max={1} step={0.05} value={s.fusion.mobile_weight} onChange={(e) => set((d) => { d.fusion.mobile_weight = +e.target.value; })} />
          </div>
          <div className="field">
            <label htmlFor="w-hw">Hardware weight · effective {(s.fusion.mvtec_weight / wTotal).toFixed(2)}</label>
            <input id="w-hw" type="range" min={0} max={1} step={0.05} value={s.fusion.mvtec_weight} onChange={(e) => set((d) => { d.fusion.mvtec_weight = +e.target.value; })} />
          </div>
          <div className="stackbar" role="img" aria-label="Effective weights">
            <span style={{ width: `${(s.fusion.mobile_weight / wTotal) * 100}%`, background: "var(--series-screen)" }} />
            <span style={{ width: `${(s.fusion.mvtec_weight / wTotal) * 100}%`, background: "var(--series-hw)" }} />
          </div>
          <div className="row small muted" style={{ gap: 14 }}>
            <span className="row" style={{ gap: 6 }}><span className="swatch" style={{ background: "var(--series-screen)" }} />Screen</span>
            <span className="row" style={{ gap: 6 }}><span className="swatch" style={{ background: "var(--series-hw)" }} />Hardware</span>
          </div>
        </section>

        <section className="card card-pad stack">
          <h2>Decision bands</h2>
          <BandPreview s={s} />
          <div className="grid g-3">
            <Num label="Pass below" value={s.decision.pass_max} onChange={(v) => set((d) => { d.decision.pass_max = v; })} max={1} />
            <Num label="Repair below" value={s.decision.repair_max} onChange={(v) => set((d) => { d.decision.repair_max = v; })} max={1} />
            <Num label="Refurbish below" value={s.decision.refurbish_max} onChange={(v) => set((d) => { d.decision.refurbish_max = v; })} max={1} />
          </div>
          <label className="row small">
            <input type="checkbox" checked={s.decision.critical_override} onChange={(e) => set((d) => { d.decision.critical_override = e.target.checked; })} style={{ accentColor: "var(--accent)" }} />
            A Critical finding in either branch forces Replace
          </label>
        </section>

        <section className="card card-pad stack">
          <h2>Review triggers</h2>
          <div className="grid g-2">
            <Num label="Min screen confidence" value={s.decision.review_confidence} onChange={(v) => set((d) => { d.decision.review_confidence = v; })} max={1} hint="Below this, the result is flagged for review." />
            <Num label="Threshold margin" value={s.decision.review_threshold_margin} onChange={(v) => set((d) => { d.decision.review_threshold_margin = v; })} max={1} hint="Hardware scores within this fraction of the threshold are flagged." />
          </div>
          <div className="divider" />
          <h2>Screen severity</h2>
          <div className="grid g-3">
            <Num label="Grad-CAM threshold" value={s.mobile.gradcam_threshold} onChange={(v) => set((d) => { d.mobile.gradcam_threshold = v; })} max={1} />
            <Num label="Area at full scale" suffix="%" value={s.mobile.area_full_scale} step={1} onChange={(v) => set((d) => { d.mobile.area_full_scale = v; })} />
            <Num label="Area weight" value={s.mobile.area_weight} onChange={(v) => set((d) => { d.mobile.area_weight = v; })} max={1} />
          </div>
          <div className="grid g-3">
            {Object.entries(s.mobile.type_factors).map(([k, v]) => (
              <Num key={k} label={`${cap(k)} factor`} value={v} onChange={(x) => set((d) => { d.mobile.type_factors[k] = x; })} max={1.5} />
            ))}
          </div>
        </section>

        <section className="card card-pad stack">
          <h2>Cost rules</h2>
          <div className="grid g-3">
            <Num label="Default device value" value={s.cost.device_value_default} step={10} onChange={(v) => set((d) => { d.cost.device_value_default = v; })} />
            <Num label="Repair-to-value limit" value={s.cost.repair_to_value_limit} onChange={(v) => set((d) => { d.cost.repair_to_value_limit = v; })} max={2} hint={`Above ${money(s.cost.device_value_default * s.cost.repair_to_value_limit, s.cost.currency)} → Replace`} />
            <Num label="Labour rate / hour" value={s.cost.labor_rate_per_hour} step={1} onChange={(v) => set((d) => { d.cost.labor_rate_per_hour = v; })} />
          </div>
          <div className="table-wrap">
            <table className="table" style={{ fontSize: 13 }}>
              <thead><tr><th>Work item</th><th style={{ width: 110 }}>Parts</th><th style={{ width: 90 }}>Hours</th><th style={{ textAlign: "right" }}>Cost</th></tr></thead>
              <tbody>
                {Object.entries(s.cost.items).map(([k, it]) => (
                  <tr key={k}>
                    <td>{it.label}</td>
                    <td><input className="input num" style={{ height: 32 }} type="number" min={0} value={it.parts} aria-label={`${it.label} parts cost`}
                      onChange={(e) => set((d) => { d.cost.items[k].parts = +e.target.value; })} /></td>
                    <td><input className="input num" style={{ height: 32 }} type="number" min={0} step={0.25} value={it.hours} aria-label={`${it.label} labour hours`}
                      onChange={(e) => set((d) => { d.cost.items[k].hours = +e.target.value; })} /></td>
                    <td className="num" style={{ textAlign: "right" }}>{money(it.parts + it.hours * s.cost.labor_rate_per_hour, s.cost.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
