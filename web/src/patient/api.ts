// Calls to server/server.mjs. Shapes: docs/CONTRACTS.md.
import type { Level } from "./sample";

export type Visit = { patientName: string; diagnosis: string; level: string; marked: string[] };

type Failure = { ok: false; status: number; message: string };
type Result<T> = { ok: true; value: T } | Failure;

async function post<T>(url: string, body: unknown, timeoutMs = 60_000): Promise<Result<T>> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, status: r.status, message: json?.error?.message || `The server answered ${r.status}.` };
    return { ok: true, value: json as T };
  } catch {
    return { ok: false, status: 0, message: "The server did not answer." };
  }
}

// F13 draws in about 1 to 3 s (docs/LANES.md 3); the server itself waits up to 300 s.
export function drawDiagram(request: string) {
  return post<{ svg: string; seconds: number }>("/api/diagram", { request, labels: true }, 45_000);
}

export function startCode(visitId: string) {
  return post<{ sent: boolean }>("/api/verify/start", { visitId });
}

export async function checkCode(visitId: string, code: string): Promise<Result<Visit>> {
  const r = await post<{ ok: boolean; visit?: Visit }>("/api/verify/check", { visitId, code });
  if (!r.ok) return r;
  if (!r.value.ok || !r.value.visit) return { ok: false, status: 200, message: "That code is not right. Check the text message and try again." };
  return { ok: true, value: r.value.visit };
}

export type EventType = "open" | "tap" | "why" | "simpler" | "next" | "listen" | "back";

// Every tap and question goes back to the doctor (docs/PRODUCT.md 4.2). Fire and forget: a missing
// events route must never stop the patient exploring, and once the server says it has none we stop asking.
let eventsRoute = true;
export function logEvent(visitId: string, type: EventType, detail = "") {
  if (!eventsRoute) return;
  void post("/api/events", { visitId, type, detail }, 5_000).then((r) => {
    if (!r.ok && (r.status === 404 || r.status === 405)) eventsRoute = false;
  });
}

export const isLevel = (v: string): v is Level => v === "kid" || v === "adult" || v === "senior";
