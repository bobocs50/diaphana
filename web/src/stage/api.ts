// The stage's calls to the server. Each one is optional: without the route the stage still works on the
// plain rules of body3d/findings.js and on labelled samples (docs/CONTRACTS.md, docs/FRONTEND.md 9).

export interface RouteFindings {
  /** The doctor's own short words per knee structure id ("partial tear"). */
  notes: Record<string, string>;
  facts: { head: string; body: string }[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * POST /api/live/prompt. The route's shape is moving (marks with `id` on the proposed one, `partId` on
 * the built one), so both are read; ids are normalised to the manifest's underscores. null when it fails.
 */
export async function routeFindings(transcript: string, signal?: AbortSignal): Promise<RouteFindings | null> {
  try {
    const res = await fetch("/api/live/prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId: "", transcript, level: "adult", language: "en" }),
      signal,
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { marks?: unknown; facts?: unknown };
    const notes: Record<string, string> = {};
    for (const m of Array.isArray(j.marks) ? (j.marks as Record<string, unknown>[]) : []) {
      const id = str(m?.id) || str(m?.partId);
      if (id && str(m?.note)) notes[id.toLowerCase().replace(/[^a-z0-9]+/g, "_")] = str(m.note);
    }
    const facts = (Array.isArray(j.facts) ? (j.facts as Record<string, unknown>[]) : []).map((f) => ({ head: str(f?.head), body: str(f?.body) })).filter((f) => f.head);
    return { notes, facts };
  } catch {
    return null;
  }
}

export interface AnswerJson { head: string; body: string; askDoctor: boolean }

/** POST /api/live/answer; null when the route is not built or fails, so the caller falls back to the sample. */
export async function answerFor(question: string, transcript: string, signal?: AbortSignal): Promise<AnswerJson | null> {
  try {
    const res = await fetch("/api/live/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId: "", question, partId: null, level: "adult", language: "en", transcript }),
      signal,
    });
    if (!res.ok) return null;
    const j = (await res.json()) as Partial<AnswerJson>;
    return typeof j.body === "string" && j.body ? { head: String(j.head ?? ""), body: j.body, askDoctor: j.askDoctor === true } : null;
  } catch {
    return null;
  }
}
