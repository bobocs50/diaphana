// The take-home report as a short run of slides: one idea each, in plain words, each able to point the 3D
// view at the structure it talks about. Every sentence on a slide comes from the server's summary of this
// visit, from its plain-word facts, or from the doctor's own sentences; nothing is written here (R3).
import { KNEE_IDS } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import { clock, type Bubble, type Visit } from "./visit";

/** One topic of the visit, as POST /api/live/summary returns it (docs/CONTRACTS.md "Summarise a visit"). */
export interface Section { from: number | null; to: number | null; title: string; said: string; partIds: string[] }
export interface Summary { have: string[]; next: string[]; watch: string[]; sections: Section[] }

export interface Slide {
  key: string;
  /** The small label over the line: which block of the summary this is, or the topic's title. */
  kicker: string;
  /** The one big sentence. */
  line: string;
  /** Further sentences of the same block, shown small. */
  more: string[];
  /** Knee structures the slide is about, for the camera. */
  partIds: string[];
  /** Seconds into the visit when this was said; null when the server had no times. */
  from: number | null;
  to: number | null;
}

/** Where the words came from, so a stand-in is never shown as an AI summary (AGENTS.md). */
export type DeckSource = "summary" | "facts" | "sample";
export interface Deck { source: DeckSource; slides: Slide[] }

/** A reader keeps three to five steps in mind; more than that is the transcript again. */
export const MAX_SLIDES = 5;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const texts = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => text(x, 200)).filter(Boolean).slice(0, 6);
const seconds = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const kneeIds = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((id): id is string => typeof id === "string" && KNEE_IDS.has(id)))];

/** Reads the summary route's answer. Anything malformed is dropped; an answer with nothing in it is null. */
export function summaryFrom(json: unknown): Summary | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  const sections = (Array.isArray(j.sections) ? (j.sections as Record<string, unknown>[]) : [])
    .map((s) => ({ from: seconds(s?.from), to: seconds(s?.to), title: text(s?.title, 60), said: text(s?.said, 300), partIds: kneeIds(s?.partIds) }))
    .filter((s) => s.title || s.said);
  const summary = { have: texts(j.have), next: texts(j.next), watch: texts(j.watch), sections };
  return summary.have.length || summary.next.length || summary.watch.length || sections.length ? summary : null;
}

/**
 * The transcript as timed pieces for POST /api/live/prompt, which lets the summary say when a topic was
 * spoken. undefined when it would break the route's limits: the call then goes without times.
 */
export function segmentsOf(bubbles: readonly Bubble[]): { t: number; text: string }[] | undefined {
  let last = 0, total = 0;
  const out = [];
  for (const b of bubbles) {
    const piece = b.text.trim().slice(0, 1000);
    if (!piece) continue;
    last = Math.max(last, Math.round(Math.max(0, b.at) * 10) / 10);
    total += piece.length + 1;
    out.push({ t: last, text: piece });
  }
  return out.length === 0 || out.length > 400 || total > 8000 ? undefined : out;
}

const block = (key: string, kicker: string, lines: string[], partIds: string[] = []): Slide[] =>
  lines.length ? [{ key, kicker, line: lines[0], more: lines.slice(1), partIds, from: null, to: null }] : [];

/** Too many to show: the ones that can point at a structure first, then in the order they were spoken. */
function pick<T>(items: T[], room: number, pointsAt: (item: T) => boolean): T[] {
  if (items.length <= room) return items;
  const keep = new Set([...items.filter(pointsAt), ...items].slice(0, Math.max(0, room)));
  return items.filter((x) => keep.has(x));
}

function fromSummary(summary: Summary, visit: Visit): Slide[] {
  // "What you have" is about the problem itself, so it points at what the doctor marked as damaged: in the
  // knee, since that is the pack the board's camera can fly into.
  const damaged = visit.findings.filter((f) => f.kind === "damaged" && KNEE_IDS.has(f.id)).map((f) => f.id);
  const have = block("have", "What you have", summary.have, damaged);
  const next = block("next", "What happens next", summary.next);
  const watch = block("watch", "What to watch for", summary.watch);
  const sections = pick(summary.sections, MAX_SLIDES - have.length - next.length - watch.length, (s) => s.partIds.length > 0);
  return [
    ...have,
    ...sections.map((s, i) => ({ key: `section-${i}`, kicker: s.title || "From your visit", line: s.said || s.title, more: [], partIds: s.partIds, from: s.from, to: s.to })),
    ...next,
    ...watch,
  ];
}

/** Without a summary: the doctor's own sentences, from the first one that names a structure. */
function fromSentences(bubbles: readonly Bubble[]): Slide[] {
  const said = bubbles.map((b) => ({ b, ids: findingsFromText(b.text, KNEE_IDS).map((f) => f.id) }));
  const first = said.findIndex((s) => s.ids.length > 0);
  return pick(said.slice(Math.max(0, first)), MAX_SLIDES, (s) => s.ids.length > 0)
    .map(({ b, ids }) => ({ key: `said-${b.id}`, kicker: "Your doctor said", line: b.text, more: [], partIds: ids, from: b.at, to: null }));
}

/**
 * The slides of a visit. The AI summary when the server gave one; else the plain-word facts of the live
 * visit; else the doctor's own sentences, which the stage labels as a sample. The patient's open
 * questions close the run.
 */
export function deckOf(summary: Summary | null, visit: Visit): Deck {
  const facts = visit.facts.filter((f) => f.head || f.body);
  const deck: Deck = summary
    ? { source: "summary", slides: fromSummary(summary, visit) }
    : facts.length
      ? { source: "facts", slides: facts.slice(0, MAX_SLIDES).map((f, i) => ({ key: `fact-${i}`, kicker: f.body ? f.head : "In plain words", line: f.body || f.head, more: [], partIds: [], from: null, to: null })) }
      : { source: "sample", slides: fromSentences(visit.bubbles) };
  const open = visit.asked.filter((a) => a.askDoctor).map((a) => a.question);
  return { ...deck, slides: [...deck.slides, ...block("questions", "Questions for your next visit", open)] };
}

/** "0:08", or "0:08 to 0:22" when the topic ran on; empty when the server had no times. */
export function saidAt(slide: Pick<Slide, "from" | "to">): string {
  if (slide.from == null) return "";
  return slide.to == null || Math.floor(slide.to) <= Math.floor(slide.from) ? clock(slide.from) : `${clock(slide.from)} to ${clock(slide.to)}`;
}
