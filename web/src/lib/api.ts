// vuoto = stesso indirizzo della webapp (le chiamate /api e /d passano dal proxy di Next)
export const WORKER = process.env.NEXT_PUBLIC_WORKER_URL ?? "";

export type Stage = "queued" | "extract" | "design" | "story" | "scenes" | "render" | "review" | "done";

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

export type ChatMessage = { role: "user" | "assistant"; text: string; at: number };

export type Product = "motion" | "report";
export type VideoState = { state: "none" | "working" | "done" | "error"; progress?: number; error?: string; seconds?: number; size?: number };

export type JobStatus = {
  id: string;
  product?: Product;
  bound?: boolean;
  video?: VideoState;
  timings?: Record<string, number>;
  stage: Stage;
  progress: number;
  message?: string;
  error?: string;
  notes?: string[];
  size?: number;
  title?: string;
  usage?: Usage;
  slug?: string;
  has_pin?: boolean;
  updated?: number;
  result_at?: number;
  messages?: ChatMessage[];
};

export type Options = {
  product: Product;
  preset: string | null;
  kit: string | null;
  density: "minimal" | "balanced" | "detailed";
  craft: "fast" | "custom";
  audience: "executive" | "technical" | "general";
  length: "short" | "medium" | "full";
  motion: "off" | "subtle" | "full";
  illustrations: "auto" | "charts" | "none";
  language: string;
  mode: "auto" | "light" | "dark";
  nav: boolean;
  sources: boolean;
  instructions: string;
};

export type Look = { id: string; name: string; mode: "light" | "dark"; colors: { accent: string; deep: string; surface: string; accent2?: string | null } };
export type Preset = Look & { text: string };
export type Kit = Look & { created: number; source: "file" | "model"; has_logo: boolean; has_fonts: boolean };
export type KitDraft = { name: string; logo: File[]; template: File[]; fonts: File[]; accent: string; useAccent: boolean };

export type User = { email: string; name: string | null; active: boolean };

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
  product: Product;
  ready: boolean;
};

function readDetail(raw: string, status: number): string {
  if (status === 413) return "The file is too large to send. Keep each file under 200 MB and try again.";
  if (!raw.trim() || raw.trim().startsWith("<")) return `Error ${status}`;
  try {
    const body = JSON.parse(raw) as { detail?: unknown };
    const detail = body.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (Array.isArray(detail)) {
      const msgs = detail.map((item) => (item && typeof item === "object" && "msg" in item && typeof item.msg === "string" ? item.msg : "")).filter(Boolean);
      if (msgs.length) return msgs.join(" ");
    }
  } catch {
    return raw.slice(0, 240);
  }
  return `Error ${status}`;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${WORKER}${path}`, { cache: "no-store", credentials: "include", ...init });
  } catch {
    throw new Error("The server cannot be reached. Check that it is running.");
  }
  if (!res.ok) throw new Error(readDetail(await res.text(), res.status));
  return res.json();
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

// ---------------------------------------------------------------- account
export const me = () => call<{ user: User | null }>("/api/auth/me").then((r) => r.user);
export const login = (email: string, password: string) => call("/api/auth/login", json("POST", { email, password }));
export const signup = (email: string, password: string, name: string) => call("/api/auth/signup", json("POST", { email, password, name }));
export const logout = () => call("/api/auth/logout", { method: "POST" });
export const activate = (code: string) => call("/api/auth/activate", json("POST", { code }));
export const authOptions = () => call<{ google: boolean }>("/api/auth/options");
export const googleUrl = (next: string) => `${WORKER}/api/auth/google?next=${encodeURIComponent(next)}`;

// Cloud Run rifiuta un body sopra i 32 MB. Ogni file viaggia a pezzi da 8 MB, poi la creazione manda solo gli id.
const PART = 6 * 1024 * 1024;
const MAX_FILE = 200 * 1024 * 1024;

// Un file si carica una volta sola: serve prima per suggerire la lingua, poi per la creazione.
const staged = new WeakMap<File, Promise<string>>();
function stageFile(file: File): Promise<string> {
  let task = staged.get(file);
  if (!task) {
    task = uploadFile(file);
    staged.set(file, task);
    task.catch(() => staged.delete(file));
  }
  return task;
}

async function uploadFile(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new Error(`${file.name} is larger than 200 MB`);
  let id = "";
  let offset = 0;
  for (;;) {
    const end = Math.min(offset + PART, file.size);
    const headers: Record<string, string> = {
      "x-upload-name": encodeURIComponent(file.name),
      "x-upload-type": file.type || "application/octet-stream",
      "x-upload-total": String(file.size),
      "x-upload-offset": String(offset),
    };
    if (id) headers["x-upload-id"] = id;
    const res = await fetch(`${WORKER}/api/uploads`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers,
      body: file.slice(offset, end),
    });
    if (!res.ok) throw new Error(readDetail(await res.text(), res.status));
    const data = (await res.json()) as { id: string; received: number };
    if (!data.id || (file.size > 0 && data.received <= offset)) throw new Error(`${file.name} could not be uploaded`);
    id = data.id;
    offset = data.received;
    if (offset >= file.size) return id;
  }
}

// ---------------------------------------------------------------- lavori
export type NewJob = { content: File[]; text: string; options: Options; pin: string };

export async function createJob(job: NewJob): Promise<{ id: string; slug: string }> {
  const fd = new FormData();
  for (const f of job.content) fd.append("file_ids", await stageFile(f));
  fd.append("text", job.text);
  fd.append("options", JSON.stringify(job.options));
  fd.append("pin", job.pin);
  return call("/api/jobs", { method: "POST", body: fd });
}

export type LanguageHint = { lang: string; name: string };

/** Lingua del contenuto (testo e file), letta dal worker senza chiamare il modello. */
export async function suggestLanguage(files: File[], text: string): Promise<LanguageHint | null> {
  const fd = new FormData();
  for (const f of files) fd.append("file_ids", await stageFile(f));
  fd.append("text", text);
  return call<{ suggested: LanguageHint | null }>("/api/language", { method: "POST", body: fd }).then((r) => r.suggested);
}

export const getStatus = (id: string) => call<JobStatus>(`/api/jobs/${id}`);
export const sendEdit = (id: string, text: string) => call<{ ok: boolean; messages: ChatMessage[] }>(`/api/jobs/${id}/chat`, json("POST", { text }));
export const listDashboards = () => call<{ items: Dashboard[] }>("/api/dashboards").then((r) => r.items);
export const updateDashboard = (id: number, patch: { pin?: string; remove_pin?: boolean; title?: string }) => call<Dashboard>(`/api/dashboards/${id}`, json("PATCH", patch));
export const deleteDashboard = (id: number) => call(`/api/dashboards/${id}`, { method: "DELETE" });

/** Report: stessi grafici, numeri riletti dal file nuovo (nessuna chiamata al modello). */
export async function refreshData(id: string, files: File[]): Promise<{ ok: boolean; messages: ChatMessage[] }> {
  const fd = new FormData();
  for (const f of files) fd.append("file_ids", await stageFile(f));
  return call(`/api/jobs/${id}/data`, { method: "POST", body: fd });
}

export const startVideo = (id: string) => call<VideoState>(`/api/jobs/${id}/video`, { method: "POST" });
export const videoUrl = (id: string) => `${WORKER}/api/jobs/${id}/video`;

// ---------------------------------------------------------------- stili
export const listPresets = () => call<{ items: Preset[]; default: string }>("/api/presets");
export const listKits = () => call<{ items: Kit[] }>("/api/kits").then((r) => r.items);
export const deleteKit = (id: string) => call(`/api/kits/${id}`, { method: "DELETE" });

export async function createKit(kit: KitDraft): Promise<Kit> {
  const fd = new FormData();
  fd.append("name", kit.name);
  if (kit.logo[0]) fd.append("logo_id", await stageFile(kit.logo[0]));
  if (kit.template[0]) fd.append("template_id", await stageFile(kit.template[0]));
  for (const f of kit.fonts) fd.append("font_ids", await stageFile(f));
  fd.append("colors", JSON.stringify(kit.useAccent ? { accent: kit.accent } : {}));
  return call("/api/kits", { method: "POST", body: fd });
}

export const resultUrl = (id: string) => `${WORKER}/api/jobs/${id}/result`;
export const downloadUrl = (id: string) => `${WORKER}/api/jobs/${id}/download`;
/** Esempi senza modello. `frame` chiede il fotogramma 16:9 dell'animazione, animato. */
export const demoUrl = (q: Record<string, string> = {}, frame = false) => `${WORKER}/api/demo?${new URLSearchParams(q)}${frame ? "&frame=1" : ""}`;
