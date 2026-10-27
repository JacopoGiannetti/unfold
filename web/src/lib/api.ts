// vuoto = stesso indirizzo della webapp (le chiamate /api e /d passano dal proxy di Next)
export const WORKER = process.env.NEXT_PUBLIC_WORKER_URL ?? "";

export type Stage = "queued" | "extract" | "design" | "story" | "render" | "review" | "done";

export type Usage = {
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cache_write_tokens: number;
  cache_read_tokens: number;
  total_tokens: number;
  cost_usd: number;
  cost_complete: boolean;
  by_model: Record<string, { input: number; output: number; cache_write: number; cache_read: number; cost_usd: number }>;
};

export type JobStatus = {
  id: string;
  stage: Stage;
  progress: number;
  message?: string;
  error?: string;
  notes?: string[];
  size?: number;
  title?: string;
  usage?: Usage;
};

export type Options = {
  audience: "executive" | "technical" | "general";
  length: "short" | "medium" | "full";
  motion: "off" | "subtle" | "full";
  illustrations: "isometric" | "none";
  language: string;
  mode: "auto" | "light" | "dark";
  nav: boolean;
  sources: boolean;
  instructions: string;
};

export type Brand = {
  logo: File[];
  template: File[];
  fonts: File[];
  accent: string;
  deep: string;
  useColors: boolean;
};

export type Style = { refs: File[]; urls: string };

export type User = { email: string; name: string | null };

export type Dashboard = {
  id: number;
  job_id: string;
  slug: string;
  title: string;
  has_pin: boolean;
  created: number;
  updated: number;
  stage: Stage | null;
  message?: string;
  error?: string;
  usage?: Usage | null;
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${WORKER}${path}`, { cache: "no-store", credentials: "include", ...init });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(typeof body.detail === "string" ? body.detail : `Errore ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json();
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

// ---------------------------------------------------------------- account
export const me = () => call<{ user: User | null }>("/api/auth/me").then((r) => r.user);
export const login = (email: string, password: string) => call("/api/auth/login", json("POST", { email, password }));
export const signup = (email: string, password: string, name: string) => call("/api/auth/signup", json("POST", { email, password, name }));
export const logout = () => call("/api/auth/logout", { method: "POST" });

// ---------------------------------------------------------------- dashboard
export async function createJob(content: File[], brand: Brand, style: Style, options: Options, pin: string): Promise<{ id: string; slug: string }> {
  const fd = new FormData();
  content.forEach((f) => fd.append("files", f));
  if (brand.logo[0]) fd.append("logo", brand.logo[0]);
  if (brand.template[0]) fd.append("template", brand.template[0]);
  brand.fonts.forEach((f) => fd.append("fonts", f));
  style.refs.forEach((f) => fd.append("refs", f));
  fd.append("ref_urls", style.urls);
  fd.append("options", JSON.stringify(options));
  fd.append("colors", JSON.stringify(brand.useColors ? { accent: brand.accent, deep: brand.deep } : {}));
  fd.append("pin", pin);
  return call("/api/jobs", { method: "POST", body: fd });
}

export const getStatus = (id: string) => call<JobStatus>(`/api/jobs/${id}`);
export const listDashboards = () => call<{ items: Dashboard[] }>("/api/dashboards").then((r) => r.items);
export const updateDashboard = (id: number, patch: { pin?: string; remove_pin?: boolean; title?: string }) => call<Dashboard>(`/api/dashboards/${id}`, json("PATCH", patch));
export const deleteDashboard = (id: number) => call(`/api/dashboards/${id}`, { method: "DELETE" });

export const resultUrl = (id: string) => `${WORKER}/api/jobs/${id}/result`;
export const downloadUrl = (id: string) => `${WORKER}/api/jobs/${id}/download`;
export const demoUrl = (q: Record<string, string> = {}) => `${WORKER}/api/demo?${new URLSearchParams(q)}`;
