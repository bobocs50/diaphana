// The slides of the take-home's deck: one answer, or one topic of the visit, drawn the way a surgeon
// sketches it at the desk: a headline, then two to four boxes joined by arrows that are drawn one after
// another, a slide each, and the knee drawing with the structure in question circled. While a box is on
// its slide, the 3D shows what it is about. Every word comes from the server's answer or summary, or from
// the doctor's own sentences; nothing is written here (R3).
import { KNEE_IDS, partOf } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import type { MotionName } from "../body3d/motions";
import { kneeIdFor } from "./sketch";
import type { Digest, Topic } from "./summary";
import type { Played } from "./treatment";
import type { Asked, BoardStep, Bubble } from "./visit";

/** Where a board's words came from; the board says so at its foot. */
export type BoardSource = "answer" | "sample" | "summary" | "doctor" | "demo";

export interface Explainer {
  /** A new key is a new board: it draws itself again. */
  key: string;
  /** What was asked: the patient's question, or the name of the topic they tapped. */
  title: string;
  /** The handwritten line at the top of the board. */
  headline: string;
  steps: BoardStep[];
  /** The structures the board is about: the first is circled on the drawing, all are lit in 3D. */
  partIds: string[];
  source: BoardSource;
  askDoctor: boolean;
}

export const MAX_STEPS = 4;

/** Sentences of a text, each with its closing mark and any closing quote. */
export function sentencesOf(text: string): string[] {
  return (text.replace(/\s+/g, " ").match(/[^.!?]+(?:[.!?]+["'”’)]*|$)/g) ?? []).map((s) => s.trim()).filter(Boolean);
}

/** At most four boxes: a longer text keeps every sentence, the last box takes the rest. */
function boxes(sentences: string[]): string[] {
  if (sentences.length <= MAX_STEPS) return sentences;
  return [...sentences.slice(0, MAX_STEPS - 1), sentences.slice(MAX_STEPS - 1).join(" ")];
}

const knee = (ids: readonly string[]) => [...new Set(ids.filter((id) => KNEE_IDS.has(id)))];
/** A sentence as a box, with the knee structures it names: read by the rules that read the doctor's words. */
const boxOf = (text: string): BoardStep => ({ text, partIds: findingsFromText(text, KNEE_IDS).map((f) => f.id) });

/**
 * The board of an answer. The route's own steps when it drew them; otherwise the answer's sentences, one a
 * box (docs/CONTRACTS.md "Answer a patient's question": "the page then splits head and body itself").
 */
export function boardOfAnswer(asked: Asked, key: string): Explainer {
  // An answer the visit could not settle is one slide: what the answer says, and to ask the doctor.
  const steps = asked.askDoctor
    ? [boxOf(asked.body)]
    : asked.board
      ? asked.board.steps.slice(0, MAX_STEPS).map((s) => ({ text: s.text, partIds: knee(s.partIds) }))
      : boxes(sentencesOf(asked.body)).map(boxOf);
  return {
    key,
    title: asked.question,
    headline: asked.board?.headline || asked.head,
    steps,
    partIds: knee([...asked.lookAt, ...steps.flatMap((s) => s.partIds)]),
    source: asked.sample ? "sample" : "answer",
    askDoctor: asked.askDoctor,
  };
}

/**
 * The board of a topic of the visit: the summary's restatement of it, or, when there is no summary, the
 * doctor's own sentences from that part of the visit.
 */
export function boardOfTopic(topic: Topic, words: readonly Bubble[], told: "summary" | "demo" | "doctor", key: string): Explainer {
  const lines = told === "doctor" ? words.map((b) => `"${b.text}"`) : sentencesOf(topic.said);
  return {
    key,
    title: topic.title,
    headline: topic.title,
    steps: boxes(lines.length ? lines : sentencesOf(topic.said)).map(boxOf),
    partIds: knee(topic.partIds),
    source: told,
    askDoctor: false,
  };
}

/** The board of one of the sample visit's ready explanations (sample.ts), labelled as written for the demo. */
export function boardOfSample(sample: { question: string; headline: string; steps: readonly BoardStep[] }, key: string): Explainer {
  const steps = sample.steps.slice(0, MAX_STEPS).map((s) => ({ text: s.text, partIds: knee(s.partIds) }));
  return { key, title: sample.question, headline: sample.headline, steps, partIds: knee(steps.flatMap((s) => s.partIds)), source: "demo", askDoctor: false };
}

/** The knee structures a drawing shows, each with the drawing's own names for it (its `data-part` groups). */
export function partsOnDrawing(svg: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of svg.matchAll(/data-part="([^"]+)"/g)) {
    const id = partOf("body", m[1])?.id ?? kneeIdFor(m[1]);
    if (id && !out.get(id)?.includes(m[1])) out.set(id, [...(out.get(id) ?? []), m[1]]);
  }
  return out;
}

/** What the 3D does while a box is told: one of the knee's fixed movements, and the damaged structure shown healthy or as it is. */
export interface StepAction { motion: MotionName | null; compare: "healthy" | "yours" | null }

// The words that call for a movement or a look, read from the box's own sentence and nothing else. A
// sentence that says none of them moves nothing: the 3D then only shows the structures the box is about.
const SLIDES_FORWARD = /\b(slid(e|es|ing)|slip(s|ping)?|shift(s|ing)?|mov(e|es|ing)) forward\b|\bgiv(e|es|ing) way\b|\bunstable\b|\binstability\b|\bbuckl\w*/i;
const UNDER_LOAD = /\b(load\w*|weight|press\w*|cushion\w*|shock|absorb\w*)\b/i;
const MENISCUS = /\bmenisc\w*/i;
const BENDS = /\b(bend(s|ing)?|bent|flex\w*|straighten\w*)\b/i;
const AS_IT_IS = /\b(torn|tears?|ruptur\w*|damaged?|injur\w*)\b/i;
const HEALTHY = /\b(healthy|intact|normal(ly)?)\b/i;

/**
 * The 3D for one box, from its own words: "keeps the shin bone from sliding forward" plays the shin sliding
 * forward, a meniscus under load is pressed, a knee that bends is bent; "torn" shows the damaged structure
 * as it is and "healthy" as a healthy one looks. The movements are illustrations and are labelled so (D-028).
 */
export function actionFor(step: BoardStep): StepAction {
  const text = step.text;
  const meniscus = MENISCUS.test(text) || step.partIds.some((id) => id.endsWith("_meniscus"));
  const motion: MotionName | null = SLIDES_FORWARD.test(text) ? "anterior-drawer" : meniscus && UNDER_LOAD.test(text) ? "meniscus-load" : BENDS.test(text) ? "knee-bend" : null;
  return { motion, compare: AS_IT_IS.test(text) ? "yours" : HEALTHY.test(text) ? "healthy" : null };
}

/** The structures the 3D shows alone while a box is told: the box's own, or the board's when it names none. */
export function stepParts(explainer: Explainer, at: number): string[] {
  const own = explainer.steps[at]?.partIds ?? [];
  return own.length ? own : explainer.partIds;
}

/**
 * The visit's own explanation as one board: its topics, one a box, in the order they were spoken. The
 * summary's restatement of each, or, when there is no summary, the doctor's own sentences. null for a
 * visit with no topic to draw.
 */
export function boardOfVisit(digest: Digest, key: string): Explainer | null {
  // A summary restates the visit; without one the boxes are the doctor's own sentences, in quotes.
  const source = digest.source === "summary" ? "summary" : digest.source === "demo" ? "demo" : "doctor";
  // What was mentioned outside the visit's region is the deck's last slide, so a long visit cannot push it out (D-038).
  const also = digest.topics.filter((t) => t.key === "elsewhere");
  const shown = [...digest.topics.filter((t) => t.key !== "elsewhere").slice(0, MAX_STEPS - also.length), ...also];
  const steps = shown.map((t) => ({ text: source === "doctor" ? `"${t.said}"` : t.said, partIds: knee(t.partIds) }));
  if (steps.length === 0) return null;
  return { key, title: "Your doctor, in the visit", headline: "Your visit", steps, partIds: knee(steps.flatMap((s) => s.partIds)), source, askDoctor: false };
}

/** The deck never holds more slides than this (captain, 2026-11-28). */
export const MAX_SLIDES = 10;
/** An answer to a question is at most this many slides, so the visit, its treatment and the newest answer fit the deck together. */
export const MAX_ASKED = 3;

/** An explanation in at most `max` slides: nothing is left out, the last slide takes the rest of the sentences. */
export function capBoard(explainer: Explainer, max = MAX_ASKED): Explainer {
  if (explainer.steps.length <= max) return explainer;
  const rest = explainer.steps.slice(max - 1);
  return { ...explainer, steps: [...explainer.steps.slice(0, max - 1), { text: rest.map((s) => s.text).join(" "), partIds: [...new Set(rest.flatMap((s) => s.partIds))] }] };
}

/**
 * The deck within its ten slides: the visit and its treatment stay, they are what the deck is there to
 * tell; of what was asked the oldest goes first, and the newest always stays.
 */
export function capDeck<T extends { kind: string; explainer: Explainer }>(turns: readonly T[], max = MAX_SLIDES): T[] {
  const all = [...turns];
  const slides = () => all.reduce((n, t) => n + t.explainer.steps.length, 0);
  while (slides() > max) {
    const oldest = all.findIndex((t) => t.kind !== "visit" && t.kind !== "treatment");
    if (oldest < 0 || oldest === all.length - 1) break;
    all.splice(oldest, 1);
  }
  return all;
}

/** One sheet of the treatment in the deck: its explanation, and which step of the script each of its slides is. */
export interface Chapter { explainer: Explainer; at: number[]; /** What the sheet is called where there is little room: under its ticks on the slide. */ short: string }

// What a step does in the knee, by its actions (treatment.ts): something is taken or put in, or the step
// only points and talks.
const TAKES_OR_PUTS = new Set(["move", "add_pin", "add_tube"]);
const PUTS = new Set(["add_pin", "add_tube"]);
const ONLY_TALK = new Set(["mark", "caption"]);
const does = (played: Played, i: number, set: Set<string>) => played.steps[i].actions.some((a) => set.has(a.do));

/**
 * The treatment as the deck tells it (captain, 2026-11-28): step by step, so the patient sees how it goes,
 * before, during and after. Every sentence is the treatment script's own (D-029), in the script's order; a
 * step that only points at something or adds a remark is left out, the first and the last never are. An
 * operation is three sheets: what comes before anything is taken or put in, the operation itself up to the
 * last thing put in, and what follows. A treatment that puts nothing into the knee is told four steps a sheet.
 */
export function chaptersOfTreatment(played: Played, key: string): Chapter[] {
  const last = played.steps.length - 1;
  const told = played.steps.map((_, i) => i).filter((i) => i === 0 || i === last || !played.steps[i].actions.every((a) => ONLY_TALK.has(a.do)));
  if (told.length === 0) return [];
  const sheet = (name: string, title: string, short: string, at: number[]): Chapter => {
    const steps = at.map((i) => ({ text: played.steps[i].text, partIds: knee(played.steps[i].partIds) }));
    return { at, short, explainer: { key: `${key}-${name}`, title, headline: played.title, steps, partIds: knee(steps.flatMap((s) => s.partIds)), source: "doctor", askDoctor: false } };
  };
  const begins = told.find((i) => does(played, i, TAKES_OR_PUTS)), ends = [...told].reverse().find((i) => does(played, i, PUTS));
  if (begins === undefined || ends === undefined) {
    const sheets: Chapter[] = [];
    for (let n = 0; n < told.length; n += MAX_STEPS) sheets.push(sheet(String(sheets.length + 1), "Your treatment", "Your treatment", told.slice(n, n + MAX_STEPS)));
    return sheets;
  }
  return [
    sheet("before", "Before the operation", "Before", told.filter((i) => i < begins)),
    sheet("during", "The operation", "The operation", told.filter((i) => i >= begins && i <= ends)),
    sheet("after", "After the operation", "After", told.filter((i) => i > ends)),
  ].filter((c) => c.at.length > 0);
}
