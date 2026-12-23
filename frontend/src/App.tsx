import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import {
  Activity, BookOpen, Boxes, History as HistoryIcon, LayoutDashboard, Moon, ScanLine,
  Settings as SettingsIcon, Sun, TriangleAlert,
} from "lucide-react";
import { api, type Health } from "./api";
import { ToastProvider } from "./components/ui";
import Dashboard from "./pages/Dashboard";
import NewInspection from "./pages/NewInspection";
import InspectionDetail from "./pages/InspectionDetail";
import HistoryPage from "./pages/History";
import ModelCard from "./pages/ModelCard";
import Architecture from "./pages/Architecture";
import SettingsPage from "./pages/Settings";

const HealthCtx = createContext<{ health: Health | null; refresh: () => void }>({ health: null, refresh: () => {} });
export const useHealth = () => useContext(HealthCtx);

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/inspect", label: "New inspection", icon: ScanLine },
  { to: "/history", label: "Inspections", icon: HistoryIcon },
  { to: "/models", label: "Model card", icon: BookOpen },
  { to: "/architecture", label: "Architecture", icon: Boxes },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

function ThemeToggle() {
  const [theme, setTheme] = useState<string>(() => document.documentElement.dataset.theme
    ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  const flip = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch { /* storage unavailable */ }
    setTheme(next);
  };
  return (
    <button className="btn btn-ghost icon-btn" onClick={flip} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

function StatusBlock({ health }: { health: Health | null }) {
  if (!health) return <div className="skeleton" style={{ height: 88 }} />;
  const live = health.engine.mode === "live";
  return (
    <div className="card" style={{ padding: 12, boxShadow: "none" }}>
      <div className="row between">
        <span className="upper">Engine</span>
        <span className={`chip ${live ? "tone-good" : "tone-warning"}`}><span className="dot" />{live ? "Live models" : "Demo mode"}</span>
      </div>
      <dl className="kv tiny" style={{ marginTop: 8 }}>
        <dt>Screen</dt><dd>{health.engine.mobile}</dd>
        <dt>Hardware</dt><dd>{health.engine.mvtec}</dd>
        <dt>LLM</dt><dd>{health.llm.available ? "on" : "template"}</dd>
        <dt>Store</dt><dd>{health.store}</dd>
      </dl>
    </div>
  );
}

function Crumb() {
  const { pathname } = useLocation();
  const item = NAV.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  const detail = pathname.startsWith("/inspections/");
  return (
    <div className="crumbs">
      <Activity size={15} />
      <span>Refurb AI</span><span>/</span>
      <strong>{detail ? "Inspection result" : item?.label ?? "Overview"}</strong>
    </div>
  );
}

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [offline, setOffline] = useState(false);
  const refresh = () => api.health().then((h) => { setHealth(h); setOffline(false); }, () => setOffline(true));
  useEffect(() => { refresh(); }, []);

  const links = NAV.map((n) => (
    <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
      <n.icon size={17} /> {n.label}
    </NavLink>
  ));

  return (
    <ToastProvider>
      <HealthCtx.Provider value={{ health, refresh }}>
        <div className="shell">
          <aside className="sidebar" aria-label="Primary">
            <div className="brand">
              <div className="brand-mark"><ScanLine size={19} /></div>
              <div>
                <div className="brand-name">Refurb AI</div>
                <div className="brand-sub">Inspection & decision console</div>
              </div>
            </div>
            <nav className="stack-sm" style={{ gap: 2 }}>{links}</nav>
            <div className="sidebar-foot"><StatusBlock health={health} /></div>
          </aside>
          <div className="main">
            <header className="topbar">
              <Crumb />
              <div className="spacer" />
              {health?.engine.mode === "demo" && (
                <NavLink to="/models" className="chip tone-warning" title="Trained artifacts not loaded">
                  <TriangleAlert size={13} /> Simulated results
                </NavLink>
              )}
              <ThemeToggle />
            </header>
            <nav className="mobile-nav" aria-label="Primary">{links}</nav>
            {offline && (
              <div className="page" style={{ paddingBottom: 0 }}>
                <div className="banner danger"><TriangleAlert size={18} /><span>Cannot reach the API. Start the backend (<span className="mono">uvicorn app.main:app --port 8010</span>) and reload.</span></div>
              </div>
            )}
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/inspect" element={<NewInspection />} />
              <Route path="/inspections/:id" element={<InspectionDetail />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/models" element={<ModelCard />} />
              <Route path="/architecture" element={<Architecture />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </div>
        </div>
      </HealthCtx.Provider>
    </ToastProvider>
  );
}
