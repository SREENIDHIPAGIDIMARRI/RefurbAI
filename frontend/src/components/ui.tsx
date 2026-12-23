import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertOctagon, AlertTriangle, CheckCircle2, CircleDot, Loader2, RefreshCw, ShieldAlert,
  Sparkles, Wrench, type LucideIcon,
} from "lucide-react";
import type { Action, Level } from "../api";

/* ------------------------------------------------------------ formatting */
export const pct = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${(v * 100).toFixed(d)}%`);
export const fixed = (v: number | null | undefined, d = 2) => (v == null ? "—" : v.toFixed(d));
export const money = (v: number, currency = "USD") =>
  new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(v);
export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ------------------------------------------------------------ status mapping */
export const ACTION_META: Record<Action, { label: string; tone: string; icon: LucideIcon; color: string; blurb: string }> = {
  PASS: { label: "Pass", tone: "tone-good", icon: CheckCircle2, color: "var(--good)", blurb: "No actionable defect" },
  REPAIR: { label: "Repair", tone: "tone-warning", icon: Wrench, color: "var(--warning)", blurb: "Minor damage" },
  REFURBISH: { label: "Refurbish", tone: "tone-serious", icon: Sparkles, color: "var(--serious)", blurb: "Moderate damage" },
  REPLACE: { label: "Replace", tone: "tone-critical", icon: AlertOctagon, color: "var(--critical)", blurb: "Severe damage" },
};

export const LEVEL_META: Record<Level, { tone: string; icon: LucideIcon; color: string }> = {
  None: { tone: "tone-good", icon: CheckCircle2, color: "var(--good)" },
  Low: { tone: "tone-warning", icon: CircleDot, color: "var(--warning)" },
  Moderate: { tone: "tone-serious", icon: AlertTriangle, color: "var(--serious)" },
  High: { tone: "tone-critical", icon: ShieldAlert, color: "var(--critical)" },
  Critical: { tone: "tone-critical", icon: AlertOctagon, color: "var(--critical)" },
};

export function ActionChip({ action, large }: { action: Action; large?: boolean }) {
  const m = ACTION_META[action];
  const Icon = m.icon;
  return (
    <span className={`chip ${m.tone} ${large ? "chip-lg" : ""}`}>
      <Icon size={large ? 15 : 13} aria-hidden /> {m.label}
    </span>
  );
}

export function LevelChip({ level, prefix }: { level: Level; prefix?: string }) {
  const m = LEVEL_META[level];
  const Icon = m.icon;
  return (
    <span className={`chip ${m.tone}`}>
      <Icon size={13} aria-hidden /> {prefix ? `${prefix} ` : ""}{level}
    </span>
  );
}

/* ------------------------------------------------------------ severity scale */
export const DEFAULT_BANDS = { none: 0.1, low: 0.3, moderate: 0.6, high: 0.8 };

export function SeverityScale({ score, bands = DEFAULT_BANDS, label }: {
  score: number; bands?: typeof DEFAULT_BANDS; label?: string;
}) {
  const edges = [0, bands.none, bands.low, bands.moderate, bands.high, 1];
  const colors = ["var(--good)", "var(--warning)", "var(--serious)", "var(--critical)", "var(--critical)"];
  const names = ["None", "Low", "Mod.", "High", "Crit."];
  return (
    <div role="img" aria-label={`${label ?? "Severity"} ${score.toFixed(2)} on a 0 to 1 scale`}>
      <div style={{ position: "relative" }}>
        <div className="bands">
          {colors.map((c, i) => (
            <span key={i} style={{ width: `${(edges[i + 1] - edges[i]) * 100}%`, background: c, opacity: i === 4 ? 1 : 0.55 }} />
          ))}
        </div>
        <div
          title={score.toFixed(3)}
          style={{
            position: "absolute", top: -5, left: `calc(${Math.min(score, 1) * 100}% - 7px)`, width: 14, height: 18,
            borderRadius: 5, background: "var(--text)", border: "2px solid var(--surface)", transition: "left .6s cubic-bezier(.2,.8,.2,1)",
          }}
        />
      </div>
      <div className="band-labels">
        {names.map((n, i) => (
          <span key={n} style={{ left: `${((edges[i] + edges[i + 1]) / 2) * 100}%` }}>{n}</span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ semicircle gauge */
export function Gauge({ value, size = 220, bands = DEFAULT_BANDS, caption }: {
  value: number; size?: number; bands?: typeof DEFAULT_BANDS; caption?: string;
}) {
  const r = size / 2 - 14;
  const cx = size / 2, cy = size / 2;
  const pt = (t: number) => {
    const a = Math.PI * (1 - t);
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  };
  const arc = (a: number, b: number) => {
    const [x1, y1] = pt(a), [x2, y2] = pt(b);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const edges = [0, bands.none, bands.low, bands.moderate, bands.high, 1];
  const colors = ["var(--good)", "var(--warning)", "var(--serious)", "var(--critical)", "var(--critical)"];
  const v = Math.max(0, Math.min(1, value));
  const [nx, ny] = pt(v);
  return (
    <svg width="100%" viewBox={`0 0 ${size} ${size / 2 + (caption ? 52 : 34)}`} role="img" aria-label={`Unified severity ${v.toFixed(2)}`}>
      <path d={arc(0, 1)} stroke="var(--surface-3)" strokeWidth={16} fill="none" strokeLinecap="round" />
      {colors.map((c, i) => (
        <path key={i} d={arc(edges[i] + (i ? 0.006 : 0), edges[i + 1] - (i < 4 ? 0.006 : 0))} stroke={c}
          strokeWidth={16} fill="none" opacity={v >= edges[i] ? 0.95 : 0.22} strokeLinecap={i === 0 || i === 4 ? "round" : "butt"} />
      ))}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--text)" strokeWidth={3} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={7} fill="var(--text)" />
      <circle cx={cx} cy={cy} r={3} fill="var(--surface)" />
      <text x={cx} y={cy + 30} textAnchor="middle" fontSize={26} fontWeight={700} fill="var(--text)" fontFamily="var(--mono)">
        {v.toFixed(2)}
      </text>
      {caption && <text x={cx} y={cy + 48} textAnchor="middle" fontSize={11} fill="var(--muted)">{caption}</text>}

    </svg>
  );
}

/* ------------------------------------------------------------ states */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="row muted" style={{ padding: 40, justifyContent: "center" }}>
      <Loader2 size={18} className="spin" /> {label}…
    </div>
  );
}

export function ErrorState({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <div className="banner danger">
      <AlertTriangle size={18} />
      <div style={{ flex: 1 }}>
        <strong>Something went wrong.</strong> <span className="text-2">{error}</span>
      </div>
      {retry && <button className="btn btn-sm" onClick={retry}><RefreshCw size={14} /> Retry</button>}
    </div>
  );
}

export function Empty({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="stack" style={{ alignItems: "center", textAlign: "center", padding: "48px 20px" }}>
      <div className="stat"><div className="icon" style={{ width: 44, height: 44 }}><Icon size={22} /></div></div>
      <h2>{title}</h2>
      <p className="text-2" style={{ maxWidth: 46 + "ch" }}>{body}</p>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------ data hook */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const run = useCallback(() => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    fn().then(
      (d) => { if (id === seq.current) { setData(d); setLoading(false); } },
      (e: Error) => { if (id === seq.current) { setError(e.message); setLoading(false); } },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(run, [run]);
  return { data, error, loading, reload: run, setData };
}

/* ------------------------------------------------------------ toast */
const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastCtx.Provider>
  );
}
