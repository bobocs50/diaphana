// What a visit gathers while the doctor talks, and what the patient takes home: the transcript, the
// findings the doctor named, and the questions asked afterwards. Pure functions, so they can be tested.
import { KNEE_IDS, partOf } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import type { Fact } from "../live/types";
import type { Patient } from "./profile";

export interface Bubble { id: number; at: number; text: string }

/** A structure the doctor talked about, by its name in the knee pack's manifest. */
export interface Finding {
  /** Mesh name in the knee pack. */
  id: string;
  /** The manifest's label; never a name of our own. */
  label: string;
  kind: "damaged" | "important";
  /** The doctor's own words for it ("partial tear"), when the transcript route gave them. */
  note: string;
}

export interface Asked { question: string; head: string; body: string; askDoctor: boolean; sample: boolean; /** Knee structures the question names. */ lookAt: string[] }

export interface Visit {
  bubbles: Bubble[];
  findings: Finding[];
  facts: Fact[];
  asked: Asked[];
}

export const EMPTY_VISIT: Visit = { bubbles: [], findings: [], facts: [], asked: [] };

export const transcriptOf = (bubbles: readonly Bubble[]) => bubbles.map((b) => b.text).join(" ");

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/**
 * The structures the transcript names, by the plain rules of body3d/findings.js (no model, no network):
 * "torn", "ruptured"... mark the problem itself, anything else named is a part worth pointing at.
 * `notes` are the doctor's own short words per structure, when the transcript route supplied them.
 */
export function findingsOf(transcript: string, notes: Readonly<Record<string, string>> = {}): Finding[] {
  return findingsFromText(transcript, KNEE_IDS).map((f) => ({
    id: f.id,
    label: partOf("knee", f.id)?.label ?? f.id,
    kind: f.kind === "damaged" ? "damaged" : "important",
    note: notes[f.id] ?? "",
  }));
}

/** What the doctor did to a structure with the marking tool: marked it, or took a mark away. */
export type ManualMark = "damaged" | "important" | "none";

/** Marks from the transcript and marks set by hand are one list; the doctor's hand has the last word. */
export function withManual(found: readonly Finding[], manual: Readonly<Record<string, ManualMark>>): Finding[] {
  const out = found.filter((f) => manual[f.id] !== "none").map((f) => (manual[f.id] ? { ...f, kind: manual[f.id] as Finding["kind"] } : f));
  for (const [id, kind] of Object.entries(manual)) {
    if (kind === "none" || out.some((f) => f.id === id)) continue;
    const part = partOf("knee", id);
    if (part) out.push({ id, label: part.label, kind, note: "Marked by the doctor" });
  }
  return out;
}

const STOP = new Set(["what", "when", "where", "which", "will", "with", "does", "have", "this", "that", "from", "your", "about", "need", "should", "could", "would", "long", "until", "again", "itself", "myself", "them", "they", "there", "then", "than", "into", "more"]);

/**
 * A stand-in for POST /api/live/answer until that route exists: it answers only with the doctor's own
 * sentences from this visit. When none fits, it says so and sends the question to the next visit.
 */
export function sampleAnswer(question: string, visit: Visit): Asked {
  const named = findingsFromText(question, KNEE_IDS);
  const words = (question.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w));
  const ids = new Set(named.map((f) => f.id));
  // A sentence fits when it names the same structure (whatever word was used for it) or shares a word.
  const said = visit.bubbles.filter((b) => findingsFromText(b.text, KNEE_IDS).some((f) => ids.has(f.id)) || words.some((w) => new RegExp(`\\b${w}`, "i").test(b.text)));
  const lookAt = named.map((f) => f.id);
  if (said.length === 0) {
    return { question, head: "Not covered in this visit", body: "Your doctor did not talk about this. It is saved as a question for your next visit.", askDoctor: true, sample: true, lookAt };
  }
  return { question, head: "From your visit", body: said.map((b) => `"${b.text}"`).join(" "), askDoctor: false, sample: true, lookAt };
}

/** The take-home report as plain text, for copy and download. */
export function reportText(patient: Patient, visit: Visit, date: string): string {
  const lines = [`Visit report: ${patient.name}, ${patient.caseLabel}`, date, patient.sample ? "SAMPLE DATA" : "", ""];
  if (visit.findings.length) {
    lines.push("What your doctor pointed at");
    for (const f of visit.findings) lines.push(`- ${f.label}${f.kind === "damaged" ? " (the problem)" : ""}${f.note ? `: ${f.note}` : ""}`);
    lines.push("");
  }
  if (visit.facts.length) {
    lines.push("In plain words");
    for (const f of visit.facts) lines.push(`- ${f.head}${f.body ? `. ${f.body}` : ""}`);
    lines.push("");
  }
  lines.push("What your doctor said");
  for (const b of visit.bubbles) lines.push(`${clock(b.at)}  ${b.text}`);
  const open = visit.asked.filter((a) => a.askDoctor);
  if (open.length) {
    lines.push("", "Questions for your next visit");
    for (const a of open) lines.push(`- ${a.question}`);
  }
  lines.push("", "This report repeats what was said in the visit. It is not medical advice.");
  return lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n");
}
