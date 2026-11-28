import type { Health, Job, ModelResult, Plan } from "./types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface Api {
  health(): Promise<Health>;
  plan(text: string, language?: string): Promise<Plan>;
  createJob(plan: Plan): Promise<{ job_id: string }>;
  getJob(jobId: string, signal?: AbortSignal): Promise<Job>;
  // useLayout null leaves the field out: a D-014 backend forbids unknown fields, and only
  // a D-016 backend ever hands out a layout to switch on or off.
  model(svgId: string, thickness: number, useLayout?: boolean | null): Promise<ModelResult>;
}

// FastAPI puts its reason in `detail`, sometimes as a list of validation errors.
function describe(body: unknown, status: number): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d.length && typeof d[0]?.msg === "string") return d[0].msg;
  }
  if (status === 0) return "The server could not be reached.";
  if (status >= 500) return "The server ran into a problem.";
  return `The request failed (${status}).`;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("The server could not be reached.", 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(describe(body, res.status), res.status);
  return body as T;
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const httpApi: Api = {
  health: () => call("/api/health"),
  plan: (text, language = "en") => call("/api/plan", post({ text, language })),
  createJob: (plan) => call("/api/jobs", post({ plan })),
  getJob: (jobId, signal) => call(`/api/jobs/${encodeURIComponent(jobId)}`, { signal }),
  model: (svgId, thickness, useLayout) =>
    call("/api/model", post(useLayout == null ? { svg_id: svgId, thickness } : { svg_id: svgId, thickness, use_layout: useLayout })),
};

let active: Api = httpApi;

// The mock is dev-only so the production bundle never ships it.
export async function initApi(): Promise<{ mock: boolean }> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).get("mock") === "1") {
    const { mockApi } = await import("./mock");
    active = mockApi;
    return { mock: true };
  }
  return { mock: false };
}

export const api: Api = {
  health: () => active.health(),
  plan: (t, l) => active.plan(t, l),
  createJob: (p) => active.createJob(p),
  getJob: (j, s) => active.getJob(j, s),
  model: (s, t, u) => active.model(s, t, u),
};

// Every URL from the API or the query string ends up in an href or a loader; a
// `javascript:` URL there would run in our origin.
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url, location.href);
    return u.protocol === "http:" || u.protocol === "https:" || u.protocol === "blob:" ? u.href : null;
  } catch {
    return null;
  }
}
