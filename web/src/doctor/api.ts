// Calls into server/server.mjs. The request shapes follow the server as it stands, which reads
// { request } for /api/diagram rather than the { brief, kind } draft in docs/CONTRACTS.md.

type Reply<T> = { ok: true; body: T } | { ok: false; status: number; code: string; message: string };

async function postJson<T>(url: string, body: unknown, timeoutMs: number): Promise<Reply<T>> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, status: 0, code: "offline", message: "The server did not answer." };
  }
  const json = await r.json().catch(() => ({}));
  if (r.ok) return { ok: true, body: json as T };
  return {
    ok: false,
    status: r.status,
    code: json?.error?.code ?? "error",
    message: json?.error?.message ?? `The server answered ${r.status}.`,
  };
}

// F13 can take minutes for a large drawing; the server itself gives up after 300 s.
export const drawDiagram = (request: string) =>
  postJson<{ svg: string; seconds: number }>("/api/diagram", { request, labels: true }, 310_000);

export type VisitBody = {
  patientName: string;
  phone: string;
  diagnosis: string;
  level: string;
  marked: string[];
  diagramSvg: string;
};

export const createVisit = (visit: VisitBody) =>
  postJson<{ visitId: string; link?: string }>("/api/visits", visit, 20_000);

export const startCode = (visitId: string) => postJson<{ sent: boolean }>("/api/verify/start", { visitId }, 25_000);

export async function loadSample(path: string): Promise<string | null> {
  try {
    const r = await fetch(path);
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}
