// The explainer board that stands in the 3D scene beside the knee: one answer, or one topic of the visit,
// drawn the way a surgeon sketches it at the desk: a headline, two to four boxes joined by arrows, and the
// knee drawing with the structure in question circled. Every word on it comes from the server's answer or
// summary, or from the doctor's own sentences; nothing is written here (R3).
import { KNEE_IDS } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import type { MotionName } from "../body3d/motions";
import { kneeIdFor } from "./sketch";
import type { Topic } from "./summary";
import type { Asked, BoardStep, Bubble } from "./visit";

/** Where a board's words came from; the board says so at its foot. */
export type BoardSource = "answer" | "sample" | "summary" | "doctor";

export interface Explainer {
  /** A new key is a new board: it draws itself again. */
  key: string;
  /** The small label over the headline: the patient's question, or the topic. */
  tag: string;
  headline: string;
  steps: BoardStep[];
  /** The structures the board is about: the first is circled on the drawing, all are lit in 3D. */
  partIds: string[];
  source: BoardSource;
  askDoctor: boolean;
}

export const MAX_STEPS = 4;
/** The board's size on the page in pixels; in the scene it is scaled to the room the camera left for it. */
export const BOARD = { width: 500, height: 386 };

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
 * The fixed movement of the knee that shows what a box is about, if the stage has one (stageApi.ts, D-028):
 * the shin sliding forward for the anterior cruciate ligament, the load on a meniscus, the knee bending for
 * a box that is only about its bones. Each is an illustration, and is labelled so where it is played.
 */
export function motionFor(partIds: readonly string[]): { name: MotionName; label: string } | null {
  if (partIds.includes("anterior_cruciate_ligament")) return { name: "anterior-drawer", label: "Show the shin sliding forward" };
  if (partIds.some((id) => id.endsWith("_meniscus"))) return { name: "meniscus-load", label: "Show the meniscus under load" };
  if (partIds.some((id) => id === "femur" || id === "tibia" || id === "patella")) return { name: "knee-bend", label: "Show the knee bending" };
  return null;
}

/**
 * The board of an answer. The route's own steps when it drew them; otherwise the answer's sentences, one a
 * box (docs/CONTRACTS.md "Answer a patient's question": "the page then splits head and body itself").
 */
export function boardOfAnswer(asked: Asked, key: string): Explainer {
  const steps = asked.board
    ? asked.board.steps.slice(0, MAX_STEPS).map((s) => ({ text: s.text, partIds: knee(s.partIds) }))
    : boxes(sentencesOf(asked.body)).map(boxOf);
  return {
    key,
    tag: asked.question,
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
export function boardOfTopic(topic: Topic, words: readonly Bubble[], fromSummary: boolean, key: string): Explainer {
  const lines = fromSummary ? sentencesOf(topic.said) : words.map((b) => `"${b.text}"`);
  return {
    key,
    tag: fromSummary ? "From your visit" : "Your doctor said",
    headline: topic.title,
    steps: boxes(lines.length ? lines : sentencesOf(topic.said)).map(boxOf),
    partIds: knee(topic.partIds),
    source: fromSummary ? "summary" : "doctor",
    askDoctor: false,
  };
}

/** The knee structures a drawing shows, each with the drawing's own names for it (its `data-part` groups). */
export function partsOnDrawing(svg: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of svg.matchAll(/data-part="([^"]+)"/g)) {
    const id = kneeIdFor(m[1]);
    if (id && !out.get(id)?.includes(m[1])) out.set(id, [...(out.get(id) ?? []), m[1]]);
  }
  return out;
}
