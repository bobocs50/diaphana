// The visit's summary as the first message of the take-home chat: what you have, what happens next, what to
// watch for, and the visit's topics as chips that can point the 3D view at the structure they are about.
// Every sentence comes from the server's summary of this visit, from its plain-word facts, or from the
// doctor's own sentences; nothing is written here (R3).
import { KNEE_IDS, partOf } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import { clock, sourcesOf, type Bubble, type Source, type Visit } from "./visit";

/** One topic of the visit, as POST /api/live/summary returns it (docs/CONTRACTS.md "Summarise a visit"). */
export interface Section { from: number | null; to: number | null; title: string; said: string; partIds: string[] }
/** A part of the body outside the visit's region that came up in the visit: the manifest's label and what was said about it (D-038). */
export interface Elsewhere { label: string; note: string }
export interface Summary { have: string[]; next: string[]; watch: string[]; sections: Section[]; elsewhere?: Elsewhere[]; /** Pages to read on about the visit's finding, when the route found some (D-023). */ sources?: Source[] }

/** A part of the visit the patient can tap: the chip's name, what was said, and the structures it is about. */
export interface Topic {
  key: string;
  title: string;
  /** The topic in a few sentences: the summary's restatement, or the doctor's own sentences. */
  said: string;
  /** Knee structures the topic is about, for the camera and the board. */
  partIds: string[];
  /** Seconds into the visit when this was said; null when the server had no times. */
  from: number | null;
  to: number | null;
}

/**
 * Where the words came from, so a stand-in is never shown as an AI summary (AGENTS.md): the model's summary,
 * the live visit's plain-word facts, the doctor's own sentences ("sample"), or the sample visit's own
 * summary, written for the demo ("demo").
 */
export type DigestSource = "summary" | "facts" | "sample" | "demo";
export interface Digest {
  source: DigestSource;
  /** The short lists of the message, each under its own small heading. */
  blocks: { key: string; kicker: string; lines: string[] }[];
  topics: Topic[];
  /** Questions the visit could not settle, kept for the next one. */
  forDoctor: string[];
}

/** More chips than this is the transcript again. */
export const MAX_TOPICS = 5;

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
  const elsewhere = (Array.isArray(j.elsewhere) ? (j.elsewhere as Record<string, unknown>[]) : [])
    .map((m) => ({ label: text(m?.label, 80), note: text(m?.note, 80) })).filter((m) => m.label).slice(0, 6);
  const summary = { have: texts(j.have), next: texts(j.next), watch: texts(j.watch), sections, elsewhere, sources: sourcesOf(j.sources) };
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

const ALSO = "Also mentioned in your visit";
/** Only the manifest's label and the note taken from the doctor's words: no sentence of our own about them (R3). */
function alsoSaid(list: Elsewhere[]): string {
  // A joint named as a whole comes back as its bones with one note between them: said once, after their names.
  const byNote = new Map<string, string[]>();
  for (const m of list) {
    const note = m.note.toLowerCase() === m.label.toLowerCase() ? "" : m.note.replace(/[.\s]+$/, "");
    byNote.set(note, [...(byNote.get(note) ?? []), m.label]);
  }
  return `${ALSO}: ${[...byNote].map(([note, labels]) => (note ? `${labels.join(", ")} (${note})` : labels.join(", "))).join("; ")}.`;
}

const block = (key: string, kicker: string, lines: string[]) => (lines.length ? [{ key, kicker, lines }] : []);

/** The doctor's sentences from the first one that names a structure: what a visit without a summary is told in. */
function sentencesFrom(bubbles: readonly Bubble[]): Bubble[] {
  const first = bubbles.findIndex((b) => findingsFromText(b.text, KNEE_IDS).length > 0);
  return bubbles.slice(Math.max(0, first));
}

/**
 * Without a summary a topic is a structure the doctor named: its chip carries the manifest's label and the
 * doctor's own sentences that name it.
 */
function topicsFromSentences(bubbles: readonly Bubble[]): Topic[] {
  const out: Topic[] = [];
  for (const b of bubbles) {
    for (const f of findingsFromText(b.text, KNEE_IDS)) {
      const had = out.find((t) => t.partIds[0] === f.id);
      if (had) {
        had.said = `${had.said} ${b.text}`;
        had.to = b.at;
      } else out.push({ key: `part-${f.id}`, title: partOf("knee", f.id)?.label ?? f.id, said: b.text, partIds: [f.id], from: b.at, to: b.at });
    }
  }
  return out.slice(0, MAX_TOPICS);
}

/**
 * The visit told again, for its page. The AI summary when the server gave one; else, for the sample visit,
 * the summary written for it (`demo`), labelled so; else the plain-word facts of the live visit; else the
 * doctor's own sentences, labelled as a sample.
 */
export function digestOf(summary: Summary | null, visit: Visit, demo: { summary: Summary; forDoctor: string[] } | null = null): Digest {
  const told = summary ?? demo?.summary;
  // The sample visit comes with the questions it left open; they stand before the patient's own.
  const forDoctor = [...new Set([...(summary ? [] : demo?.forDoctor ?? []), ...visit.asked.filter((a) => a.askDoctor).map((a) => a.question)])];
  if (told) {
    // The visit never left its region for them (D-038), so they close the deck: one slide, no structure to fly to.
    const also = told.elsewhere?.length ? [{ key: "elsewhere", title: ALSO, said: alsoSaid(told.elsewhere), partIds: [], from: null, to: null }] : [];
    const topics = [...told.sections.slice(0, MAX_TOPICS - also.length).map((s, i) => ({ key: `section-${i}`, title: s.title || s.said, said: s.said || s.title, partIds: s.partIds, from: s.from, to: s.to })), ...also];
    return {
      source: summary ? "summary" : "demo",
      blocks: [...block("have", "What you have", told.have), ...block("next", "What happens next", told.next), ...block("watch", "What to watch for", told.watch)],
      topics,
      forDoctor,
    };
  }
  const topics = topicsFromSentences(visit.bubbles);
  const facts = visit.facts.filter((f) => f.head || f.body).map((f) => f.body || f.head);
  if (facts.length) return { source: "facts", blocks: block("facts", "In plain words", facts.slice(0, 4)), topics, forDoctor };
  return { source: "sample", blocks: block("said", "Your doctor said", sentencesFrom(visit.bubbles).slice(0, 4).map((b) => b.text)), topics, forDoctor };
}

/** How near a sentence's time has to be to a topic's to belong to it: times are rounded to tenths on the way to the server. */
const NEAR = 0.06;

/**
 * The doctor's own words from the part of the visit a topic covers: the sentences spoken in its time, or,
 * when the server had no times, the ones that name its structures.
 */
export function wordsOf(topic: Pick<Topic, "from" | "to" | "partIds">, bubbles: readonly Bubble[]): Bubble[] {
  if (topic.from != null) {
    const from = topic.from - NEAR, to = (topic.to ?? topic.from) + NEAR;
    const timed = bubbles.filter((b) => b.at >= from && b.at <= to);
    if (timed.length) return timed;
  }
  const ids = new Set(topic.partIds);
  return bubbles.filter((b) => findingsFromText(b.text, KNEE_IDS).some((f) => ids.has(f.id)));
}

/** "0:08", or "0:08 to 0:22" when the topic ran on; empty when the server had no times. */
export function saidAt(topic: Pick<Topic, "from" | "to">): string {
  if (topic.from == null) return "";
  return topic.to == null || Math.floor(topic.to) <= Math.floor(topic.from) ? clock(topic.from) : `${clock(topic.from)} to ${clock(topic.to)}`;
}
