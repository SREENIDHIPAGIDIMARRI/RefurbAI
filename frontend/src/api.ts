export type Action = "PASS" | "REPAIR" | "REFURBISH" | "REPLACE";
export type Level = "None" | "Low" | "Moderate" | "High" | "Critical";
export type ScreenClass = "good" | "oil" | "scratch" | "stain";

export interface Region {
  x: number; y: number; width: number; height: number; area: number;
  nx: number; ny: number; nw: number; nh: number;
}

export interface Severity {
  level: Level;
  score: number;
  raw_score?: number;
  components: Record<string, number>;
  reason: string;
}

export interface Xai {
  method: string;
  target_layer?: string;
  heat_layer: string;
  mask_layer: string;
  grid: number[][];
  grid_label: string;
  spatial_p99?: number;
}

export interface ScreenResult {
  image: string;
  image_size: [number, number];
  predicted_class: ScreenClass;
  confidence: number;
  probabilities: Record<ScreenClass, number>;
  xai: Xai;
  localization: { affected_area_percent: number; affected_pixels: number; total_pixels: number; threshold: number; regions: Region[] };
  severity: Severity;
}

export interface HardwareResult {
  image: string;
  image_size: [number, number];
  anomaly_detected: boolean;
  anomaly_score: number;
  threshold: number;
  score_ratio: number;
  category: string | null;
  category_distances: Record<string, number> | null;
  reference: string;
  xai: Xai;
  localization: {
    affected_area_percent: number; affected_pixels: number; total_pixels: number;
    max_spatial_score: number; mean_spatial_score: number; regions: Region[];
  };
  severity: Severity;
}

export interface Rule { id: string; text: string; effect: Action }

export interface CostOption {
  action: Action; label: string; total: number;
  items: { key: string; label: string; parts: number; hours: number; cost: number }[];
}

export interface Explanation {
  source: "llm" | "template";
  model: string | null;
  generated_at: string;
  headline: string;
  summary: string;
  screen_assessment: string;
  hardware_assessment: string;
  decision_rationale: string;
  risks: string[];
  next_steps: string[];
  llm_error?: string;
}

export interface Feedback {
  verdict: "approved" | "corrected" | "rejected";
  engineer: string;
  corrected_screen_class: ScreenClass | null;
  corrected_hardware_anomaly: boolean | null;
  corrected_action: Action | null;
  notes: string;
  submitted_at?: string;
}

export interface Inspection {
  id: string;
  created_at: string;
  mode: "live" | "demo";
  device: { label: string; value: number | null; notes: string };
  screen: ScreenResult | null;
  hardware: HardwareResult | null;
  fusion: {
    mobile_normalized: number | null; mvtec_normalized: number | null;
    weights: Record<string, number>; configured_weights: { mobile: number; mvtec: number };
    unified_score: number; unified_level: Level;
  };
  decision: { action: Action; label: string; summary: string; rules: Rule[]; needs_review: boolean; review_reasons: string[] };
  cost: {
    currency: string; device_value: number; value_limit: number; options: CostOption[];
    recommended: Action; recommended_total: number; uneconomic_repair: boolean;
  };
  recommendations: { text: string; source: "screen" | "hardware" | "unified"; priority: "high" | "normal" }[];
  explanation: Explanation | null;
  feedback: Feedback | null;
  timings: Record<string, number>;
}

export interface InspectionSummary {
  id: string; created_at: string; mode: "live" | "demo";
  device: { label: string; value: number | null };
  thumbnail: string | null;
  screen_class: ScreenClass | null; screen_confidence: number | null;
  hardware_anomaly: boolean | null;
  unified_score: number; unified_level: Level; action: Action;
  needs_review: boolean; review_status: "pending" | "approved" | "corrected" | "rejected";
  estimated_cost: number; currency: string;
}

export interface Health {
  status: "ok" | "degraded";
  engine: {
    mobile: string; mvtec: string; errors: string[]; mode: "live" | "demo";
    categories: string[]; mvtec_reference: string | null; mvtec_bundle_source: string | null;
    mvtec_threshold: number; spatial_calibration: string; pca_components: number;
  };
  llm: { available: boolean; model: string };
  store: "file" | "mongodb";
  artifacts_dir: string;
}

export interface Stats {
  total: number; live: number;
  actions: Record<Action, number>;
  screen_classes: Record<ScreenClass, number>;
  hardware_anomalies: number; hardware_inspected: number;
  needs_review: number; reviewed: number; agreement_rate: number | null;
  top_corrections: [string, number][];
  mean_unified: number | null;
  recent: InspectionSummary[];
  trend: { created_at: string; score: number; action: Action }[];
}

// Settings are edited generically; the shape mirrors backend DEFAULT_SETTINGS.
export interface Settings {
  fusion: { mobile_weight: number; mvtec_weight: number };
  severity_bands: { none: number; low: number; moderate: number; high: number };
  decision: {
    pass_max: number; repair_max: number; refurbish_max: number; critical_override: boolean;
    review_confidence: number; review_threshold_margin: number;
  };
  mobile: { gradcam_threshold: number; area_full_scale: number; area_weight: number; confidence_weight: number; type_factors: Record<string, number> };
  mvtec: { area_full_scale: number; ratio_full_scale: number; intensity_full_scale: number; area_weight: number; intensity_weight: number; image_weight: number };
  cost: {
    currency: string; device_value_default: number; repair_to_value_limit: number; labor_rate_per_hour: number;
    items: Record<string, { label: string; parts: number; hours: number }>;
  };
}

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError("Cannot reach the inspection API. Is the backend (uvicorn) running?", 0);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch { /* non-JSON error */ }
    throw new ApiError(detail, res.status);
  }
  return res.json() as Promise<T>;
}

const json = (body: unknown): RequestInit => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  health: () => request<Health>("/api/health"),
  stats: () => request<Stats>("/api/stats"),
  modelCard: () => request<any>("/api/model-card"),
  list: (params: Record<string, string> = {}) =>
    request<InspectionSummary[]>("/api/inspections?" + new URLSearchParams(params)),
  get: (id: string) => request<Inspection>(`/api/inspections/${id}`),
  remove: (id: string) => request<{ deleted: string }>(`/api/inspections/${id}`, { method: "DELETE" }),
  create: (form: FormData) => request<Inspection>("/api/inspections", { method: "POST", body: form }),
  explain: (id: string) => request<Explanation>(`/api/inspections/${id}/explain`, { method: "POST" }),
  feedback: (id: string, fb: Omit<Feedback, "submitted_at">) =>
    request<Feedback>(`/api/inspections/${id}/feedback`, { method: "POST", ...json(fb) }),
  settings: () => request<Settings>("/api/settings"),
  saveSettings: (s: Settings) => request<Settings>("/api/settings", { method: "PUT", ...json(s) }),
  resetSettings: () => request<Settings>("/api/settings/reset", { method: "POST" }),
};
