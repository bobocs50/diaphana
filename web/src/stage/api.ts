// The stage's calls to the server. Each one is optional: without the route the stage still works on the
// plain rules of body3d/findings.js and on labelled samples (docs/CONTRACTS.md, docs/FRONTEND.md 9).
import { summaryFrom, type Summary } from "./slides";

export interface RouteFindings {
  /** The doctor's own short words per knee structure id ("partial tear"). */
  notes: Record<string, string>;
  facts: { head: string; body: string }[];
  /** "gemini" when a model read the transcript, "sample" when the server has no key and used the word rules. */
  source: string;
}

/** What the transcript route is told about a visit. With a visitId the server keeps it for the answer and summary routes. */
export interface VisitInput {
  visitId: string;
  transcript: string;
  /** "left-knee": the case's region, so the route does not have to read it from the words. */
  region?: string;
  /** The transcript as timed pieces, which lets the summary say when a topic was spoken. */
  segments?: { t: number; text: string }[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
/** The regions the route knows (docs/CONTRACTS.md); any other value would be a 400, so it is left out. */
const REGIONS = new Set(["left-knee", "right-knee", "lumbar-spine"]);

const post = (url: string, body: unknown, signal?: AbortSignal) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

/**
 * POST /api/live/prompt. The route's shape is moving (marks with `id` on the proposed one, `partId` on
 * the built one), so both are read; ids are normalised to the manifest's underscores. null when it fails.
 */
export async function routeFindings(visit: VisitInput, signal?: AbortSignal): Promise<RouteFindings | null> {
  try {
    const res = await post("/api/live/prompt", {
      visitId: visit.visitId, transcript: visit.transcript, level: "adult", language: "en",
      ...(visit.region && REGIONS.has(visit.region) ? { region: visit.region } : {}),
      ...(visit.segments ? { segments: visit.segments } : {}),
    }, signal);
    if (!res.ok) return null;
    const j = (await res.json()) as { marks?: unknown; facts?: unknown; source?: unknown };
    const notes: Record<string, string> = {};
    for (const m of Array.isArray(j.marks) ? (j.marks as Record<string, unknown>[]) : []) {
      const id = str(m?.id) || str(m?.partId);
      if (id && str(m?.note)) notes[id.toLowerCase().replace(/[^a-z0-9]+/g, "_")] = str(m.note);
    }
    const facts = (Array.isArray(j.facts) ? (j.facts as Record<string, unknown>[]) : []).map((f) => ({ head: str(f?.head), body: str(f?.body) })).filter((f) => f.head);
    return { notes, facts, source: str(j.source) };
  } catch {
    return null;
  }
}

/**
 * The visit in plain words: POST /api/live/summary. The route reads the latest transcript call of the
 * visit, and the last one of the live phase may have been cut short by "Finish visit", so the whole
 * transcript is sent once more first. null without a model key (the summary route would answer 503) or
 * when either call fails: the report then falls back to what it already has.
 */
export async function summaryFor(visit: VisitInput, signal?: AbortSignal): Promise<Summary | null> {
  const read = await routeFindings(visit, signal);
  if (read?.source !== "gemini") return null;
  try {
    const res = await post("/api/live/summary", { visitId: visit.visitId, level: "adult", language: "en" }, signal);
    return res.ok ? summaryFrom(await res.json()) : null;
  } catch {
    return null;
  }
}

export interface AnswerJson { head: string; body: string; askDoctor: boolean }

/** POST /api/live/answer; null when the route is not built or fails, so the caller falls back to the sample. */
export async function answerFor(visitId: string, question: string, signal?: AbortSignal): Promise<AnswerJson | null> {
  try {
    const res = await post("/api/live/answer", { visitId, question, partId: null, level: "adult", language: "en" }, signal);
    if (!res.ok) return null;
    const j = (await res.json()) as Partial<AnswerJson>;
    return typeof j.body === "string" && j.body ? { head: String(j.head ?? ""), body: j.body, askDoctor: j.askDoctor === true } : null;
  } catch {
    return null;
  }
}
