// The live visit as a recording: what the doctor said and what they showed on the knee, each with the
// moment it happened. The patient's "Replay your visit" plays exactly this back: the same sentences, marks,
// switches and views, in step. Nothing here is generated: a replay can only show what was recorded.
import type { ViewAngle } from "../body3d/cameraView";
import type { RouteMark } from "./api";
import type { SketchMark } from "./sketch";

/** A sentence, with when it was said in the recording and the visit clock it was stamped with. */
export interface RecLine { at: number; id: number; text: string; said: number }
/** Where the camera stood and what it looked at, in metres. */
export interface RecPose { at: number[]; look: number[] }
/** What the transcript route had answered. */
export interface RecRoute { pack: string; marks: RouteMark[]; context: string[] }
/** A view given by what it shows, for a recording written by hand instead of taken from a camera. */
export interface RecView { parts: string[]; angle?: ViewAngle }

/** Something that changed at a moment of the visit. Each key holds the whole new value, not a difference. */
export type RecChange =
  | { at: number; key: "step"; value: "mark" | "live" }
  | { at: number; key: "marked"; value: SketchMark[] }
  | { at: number; key: "route"; value: RecRoute | null }
  | { at: number; key: "hidden"; value: string[] }
  | { at: number; key: "apart"; value: number }
  | { at: number; key: "pose"; value: RecPose }
  | { at: number; key: "view"; value: RecView };

export interface Recording {
  /** true when the visit was the sample visit, or the recording itself is a sample: it is then labelled so. */
  sample: boolean;
  /** Seconds from its start to its end. */
  duration: number;
  lines: RecLine[];
  changes: RecChange[];
}

/** Everything that holds at one moment of a recording. */
export interface Frame {
  step: "mark" | "live";
  /** The sentences said so far, oldest first. */
  lines: RecLine[];
  marked: SketchMark[];
  route: RecRoute | null;
  hidden: string[] | null;
  apart: number;
  /** Where the camera was last put, and when: by its own pose or by a view. null before the first. */
  camera: { at: number; pose?: RecPose; view?: RecView } | null;
}

/** The state of the visit `t` seconds into the recording. */
export function frameAt(rec: Recording, t: number): Frame {
  const frame: Frame = { step: "mark", lines: rec.lines.filter((l) => l.at <= t), marked: [], route: null, hidden: null, apart: 0, camera: null };
  for (const c of rec.changes) {
    if (c.at > t) continue;
    if (c.key === "step") frame.step = c.value;
    else if (c.key === "marked") frame.marked = c.value;
    else if (c.key === "route") frame.route = c.value;
    else if (c.key === "hidden") frame.hidden = c.value;
    else if (c.key === "apart") frame.apart = c.value;
    else if (c.key === "pose") frame.camera = { at: c.at, pose: c.value };
    else frame.camera = { at: c.at, view: c.value };
  }
  return frame;
}

/**
 * The recording without its dead air: it starts `lead` seconds before the first thing happens, and a stretch
 * in which nothing happens is cut down to `longest` seconds. What happens, and in which order, is untouched.
 */
export function tighten(rec: Recording, longest = 3, lead = 0.6): Recording {
  const moments = [...new Set([...rec.lines.map((l) => l.at), ...rec.changes.map((c) => c.at)])].sort((a, b) => a - b);
  if (!moments.length) return { ...rec, duration: 0 };
  const moved = new Map<number, number>();
  let now = lead, last = moments[0];
  for (const m of moments) {
    now += Math.min(longest, m - last);
    moved.set(m, +now.toFixed(3));
    last = m;
  }
  const end = now + Math.min(longest, Math.max(0, rec.duration - last));
  return { ...rec, duration: +end.toFixed(3), lines: rec.lines.map((l) => ({ ...l, at: moved.get(l.at)! })), changes: rec.changes.map((c) => ({ ...c, at: moved.get(c.at)! })) };
}

/** Whether there is anything to play back: a recording without a sentence is not a visit. */
export function hasVisit(rec: Recording | null): rec is Recording {
  return !!rec && rec.lines.length > 0;
}

/** How far two camera poses are apart, in metres: the larger of the camera's own move and the move of what it looks at. */
export function poseMoved(a: RecPose, b: RecPose): number {
  const far = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  return Math.max(far(a.at, b.at), far(a.look, b.look));
}

/** A view written by hand for the sample recording, tied to the sentence it goes with. */
export interface SampleCue { when: RegExp; after: number; change: { key: "step"; value: "mark" | "live" } | { key: "marked"; value: Omit<SketchMark, "at">[] } | { key: "view"; value: RecView } | { key: "hidden"; value: string[] } }

/**
 * A sample recording for the demo, built from a script: its sentences at the pace the sample visit is played
 * at, and the cues that go with them, each `after` seconds behind the first sentence that matches `when`.
 * It is a sample and says so; a real visit replaces it.
 */
export function sampleRecording(script: readonly { at: number; text: string }[], pace: number, cues: readonly SampleCue[]): Recording {
  const lines = script.map((l, id) => ({ at: +(l.at * pace).toFixed(3), id, text: l.text, said: l.at }));
  const changes: RecChange[] = [{ at: 0, key: "step", value: "mark" }];
  for (const cue of cues) {
    const line = lines.find((l) => cue.when.test(l.text));
    if (!line) continue;
    const at = +(line.at + cue.after).toFixed(3);
    if (cue.change.key === "marked") changes.push({ at, key: "marked", value: cue.change.value.map((m) => ({ ...m, at: line.said })) });
    else changes.push({ at, ...cue.change } as RecChange);
  }
  changes.sort((a, b) => a.at - b.at);
  const last = Math.max(0, ...lines.map((l) => l.at), ...changes.map((c) => c.at));
  return { sample: true, duration: +(last + 3).toFixed(3), lines, changes };
}
