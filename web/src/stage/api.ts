// The stage's calls to the server. Each one is optional: without the route the stage still works on the
// plain rules of body3d/findings.js and on labelled samples (docs/CONTRACTS.md).

export interface RouteMark { id: string; kind: "damaged" | "important"; note: string }

/** What POST /api/live/prompt found in the transcript so far (docs/CONTRACTS.md "Transcript to the structures to point at"). */
export interface RouteFindings {
  /** Where the marks are: a region of regions.json, "body" for anywhere on the whole body (D-026), or "" when nothing was named. Read from the answer: it can differ from what was asked. */
  region: string;
  /** The manifest the ids come from: "knee" or "body". */
  pack: string;
  marks: RouteMark[];
  facts: { head: string; body: string }[];
  /** The structures to keep visible, faded, around the marks. */
  context: string[];
  /** "gemini", or "sample" when the server has no key and used its word rules. */
  source: string;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Reads the route's answer defensively: a field of the wrong kind is dropped, never passed on. */
export function parseRouteFindings(json: unknown): RouteFindings {
  const j = (json ?? {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  return {
    region: str(j.region),
    pack: str(j.pack),
    marks: list(j.marks).filter((m) => str(m?.id)).map((m) => ({ id: str(m.id), kind: m.kind === "important" ? "important" : "damaged", note: str(m.note) })),
    facts: list(j.facts).map((f) => ({ head: str(f?.head), body: str(f?.body) })).filter((f) => f.head),
    context: (Array.isArray(j.context) ? j.context : []).filter((id): id is string => typeof id === "string"),
    source: str(j.source),
  };
}

/** null when the route is not reachable or fails: the stage then works on the plain rules alone. */
export async function routeFindings(visitId: string, transcript: string, region: string, signal?: AbortSignal): Promise<RouteFindings | null> {
  try {
    const res = await fetch("/api/live/prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId, transcript, region, level: "adult", language: "en" }),
      signal,
    });
    return res.ok ? parseRouteFindings(await res.json()) : null;
  } catch {
    return null;
  }
}

export interface AnswerJson { head: string; body: string; askDoctor: boolean; /** The structure the answer is about, by its manifest id, or "". */ partId: string }

/**
 * POST /api/live/answer, grounded on the server in what the prompt route was told for this visit id.
 * null when the route is not reachable, has no key or does not know the visit: the caller then falls back
 * to the labelled sample.
 */
export async function answerFor(visitId: string, question: string, signal?: AbortSignal): Promise<AnswerJson | null> {
  try {
    const res = await fetch("/api/live/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId, question, partId: null, level: "adult", language: "en" }),
      signal,
    });
    if (!res.ok) return null;
    const j = (await res.json()) as Partial<AnswerJson>;
    const partId = typeof j.partId === "string" && j.partId !== "none" ? j.partId : "";
    return typeof j.body === "string" && j.body ? { head: String(j.head ?? ""), body: j.body, askDoctor: j.askDoctor === true, partId } : null;
  } catch {
    return null;
  }
}
