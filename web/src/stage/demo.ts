// The demo mode (captain, 2026-11-28): the whole flow from the home screen to the take-home with no key on
// the server and no microphone. The doctor's talk is played from a script as if it were spoken, the scan
// that is sent in gets the sample case's reading, and the take-home is the sample visit's (sample.ts).
// It is on with `?demo` in the address, and by itself when the server reports no model key; `?demo=off`
// keeps it off. Nothing on screen says so (D-031): what is sample stays marked in the data and here.
// The only thing it still asks the server for is the treatment scripts (GET /api/treatments, D-029),
// which need no key.
import { useEffect, useState } from "react";
import { KNEE_IDS, partOf } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import type { SentScan } from "../live/MriSubmit";
import type { Shot } from "./liveAnimation";
import { loadMriCase, type MriCase } from "./mri";
import { SAMPLE_PATIENT, SAMPLE_SCRIPT } from "./sample";
import type { Step } from "./treatment";

export type DemoWish = "on" | "off" | "auto";

/** What the address asks for. `?demo=spine` is the spine visit's own switch (Stage.tsx), not this one. */
export function demoWish(search: string): DemoWish {
  const value = new URLSearchParams(search).get("demo");
  if (value === null || value === "spine") return "auto";
  return value === "off" || value === "0" ? "off" : "on";
}

/** Whether GET /api/health reports the key the visit's hearing, summary and answers need. */
export function hasModelKey(health: unknown): boolean {
  return (health as { gemini?: unknown } | null)?.gemini === true;
}

// Asked once per page. A server that cannot be reached has no key either.
let keys: Promise<boolean> | null = null;
function serverHasKeys(): Promise<boolean> {
  keys ??= fetch("/api/health").then((r) => r.json()).then(hasModelKey).catch(() => false);
  return keys;
}

/** Whether the stage plays as a demo. Without a wish in the address it is false until the server has answered. */
export function useDemoMode(): boolean {
  const [wish] = useState(() => demoWish(window.location.search));
  const [on, setOn] = useState(wish === "on");
  useEffect(() => {
    if (wish !== "auto") return;
    let live = true;
    void serverHasKeys().then((has) => {
      if (live) setOn(!has);
    });
    return () => {
      live = false;
    };
  }, [wish]);
  return on;
}

// SAMPLE. The scripted doctor's own lines are the sample visit's (sample.ts): how the visit opens, how the
// treatment is named, how it ends. Between them the doctor says each step of the problem and of the
// treatment in the script's own sentence (server/treatments/knee.json), so nothing is worded here.
const line = (start: string) => SAMPLE_SCRIPT.find((l) => l.text.startsWith(start))?.text ?? "";
export const DEMO_OPENING = [line("Hello"), line("So I have looked"), line("Your left knee has")];
export const DEMO_TREATMENT_LINES = [line("The treatment is"), line("The torn ligament is replaced"), line("The graft comes from")];
export const DEMO_CLOSING = [line("Write down your questions")];

/** How long a sentence stands before the next: a little faster than it is spoken, so a demo does not wait. */
export function readingMs(text: string): number {
  return Math.min(6500, Math.max(2400, 1200 + text.length * 34));
}
/** A step of a walk-through stays at least this long: time for the camera to arrive and the knee to move. */
export const SHOT_MS = 4200;

/** What the scripted doctor needs of the stage: to say a sentence, to see where the visit is, and the visit's own buttons. */
export interface Conducted {
  /** A sentence of the doctor. `led` is one the walk-through is already on: it moves nothing by itself. */
  say(text: string, led?: boolean): void;
  part(): "problem" | "treatment";
  walk(): { part: "problem" | "treatment"; steps: readonly Step[]; shots: readonly Shot[]; at: number } | null;
  showProblem(): void;
  startTreatment(): void;
  goTo(shot: number): void;
  /** Resolves true after `ms`, or false when the visit was left meanwhile. */
  wait(ms: number): Promise<boolean>;
}

/** How long a part's script may take to arrive before the doctor talks on without it. */
const LOAD_TRIES = 40, LOAD_MS = 150;

/**
 * Says a part's steps one after another, each as its shot comes up. The walk-through is started as its
 * button would start it, unless it is up already. A step someone has tapped ahead to is not gone back
 * from, and a part someone has left is not talked over. false when the visit was left.
 */
async function walkThrough(io: Conducted, part: "problem" | "treatment", start: () => void): Promise<boolean> {
  if (io.walk()?.part !== part) {
    start();
    for (let i = 0; i < LOAD_TRIES && io.walk()?.part !== part; i++) if (!(await io.wait(LOAD_MS))) return false;
  }
  let told = -1, last = "";
  for (;;) {
    const w = io.walk();
    if (!w || w.part !== part || io.part() !== part) return true;
    const k = Math.max(told + 1, w.at);
    if (k >= w.shots.length) return true;
    if (w.at !== k) io.goTo(k);
    // The last shot of the treatment shows its last step again, in the other knee: the sentence is said once.
    const text = w.steps[w.shots[k].index]?.text ?? "";
    const fresh = text !== "" && text !== last;
    if (fresh) io.say(text, true);
    last = text || last;
    told = k;
    if (!(await io.wait(Math.max(SHOT_MS, fresh ? readingMs(text) : 0)))) return false;
  }
}

/**
 * The scripted visit, from the greeting to the last word: the doctor's sentences arrive as if spoken, the
 * problem is shown and walked through, the treatment is named and walked through. Resolves when the talk is
 * over or the visit was left; "Finish visit" stays the presenter's to press.
 */
export async function conduct(io: Conducted): Promise<void> {
  const speak = async (lines: readonly string[]) => {
    for (const text of lines) {
      if (!text) continue;
      io.say(text);
      if (!(await io.wait(readingMs(text)))) return false;
    }
    return true;
  };
  if (!(await speak(DEMO_OPENING))) return;
  if (io.part() === "problem") {
    if (!(await walkThrough(io, "problem", io.showProblem))) return;
    // Someone who went on to the treatment themselves has named it by doing so.
    if (io.part() === "problem" && !(await speak(DEMO_TREATMENT_LINES))) return;
  }
  if (!(await walkThrough(io, "treatment", io.startTreatment))) return;
  await speak(DEMO_CLOSING);
}

/** The sentence of a report that names a structure, in the report's own words, or "". */
function saidOf(report: string, id: string): string {
  const sentences = report.match(/[^.!?]+[.!?]?/g) ?? [];
  return sentences.map((s) => s.trim()).find((s) => findingsFromText(s, KNEE_IDS).some((f) => f.id === id)) ?? "";
}

/**
 * SAMPLE. What a scan sent in during the demo comes back as: the sample case's pictures and what the plain
 * word rules find in its report (the same rules as mri.ts `sampleRead`), under the name of the file that
 * was picked. No reader runs, and the file itself is not looked at.
 */
export function demoScanOf(mri: MriCase, name: string): SentScan {
  const found = findingsFromText(mri.report, KNEE_IDS).filter((f) => partOf("knee", f.id));
  // The damaged structure first: the first place is what the card and the body show as the problem.
  const ordered = [...found.filter((f) => f.kind === "damaged"), ...found.filter((f) => f.kind !== "damaged")];
  return {
    name,
    region: SAMPLE_PATIENT.regionId,
    pack: "knee",
    items: ordered.map((f, i) => ({ id: f.id, pack: "knee" as const, label: partOf("knee", f.id)!.label, note: saidOf(mri.report, f.id), rank: i + 1, flagged: f.kind === "damaged" })),
    context: ["femur", "tibia", "fibula", "patella"].filter((id) => KNEE_IDS.has(id)),
    images: mri.slices.map((s) => s.src),
  };
}

/** The demo's answer to a scan sent in, after a moment that reads as the scan being read; null when the sample case is not there. */
export async function demoScan(name: string): Promise<SentScan | null> {
  const [mri] = await Promise.all([loadMriCase(SAMPLE_PATIENT.mriBase), new Promise((done) => window.setTimeout(done, 1400))]);
  return mri && mri.slices.length ? demoScanOf(mri, name) : null;
}
