// The 2D step between the profile and the 3D knee: the doctor taps or draws on a knee drawing while talking.
// Pure functions, so they can be tested: which drawing part a stroke means, which knee structure that part
// is, and which transcript line a mark belongs to.
import { KNEE_IDS, partOf } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import type { Bubble, Finding } from "./visit";

export interface Point { x: number; y: number }
/** A part's extent on the drawing, in drawing units. */
export interface Box { x: number; y: number; w: number; h: number }

/** One mark on the drawing: the drawing's own part name, the knee pack's id for it, and when it was made. */
export interface SketchMark {
  part: string;
  id: string;
  /** Seconds into the visit, on the same clock as the transcript. */
  at: number;
}

export interface Stroke { points: Point[]; at: number }

export interface Sketch { marks: SketchMark[]; strokes: Stroke[] }

export const EMPTY_SKETCH: Sketch = { marks: [], strokes: [] };

/**
 * The drawing's words for a part, where its name alone does not say which knee structure it is. The drawing
 * describes its articular cartilage as covering "the two rounded condyles of the femur"
 * (samples/knee-labelled.svg <desc>), which findings.js reads as the femoral cartilage.
 */
const DRAWING_WORDS: Record<string, string> = { "articular-cartilage": "condylar cartilage" };

/**
 * The knee pack's id for a part of the drawing. The words are read by the same rules that read the doctor's
 * transcript (body3d/findings.js), so the 2D and the 3D can never disagree on a name; null when they name
 * nothing in the knee manifest.
 */
export function kneeIdFor(part: string): string | null {
  const words = DRAWING_WORDS[part] ?? part.replace(/-/g, " ");
  return findingsFromText(words, KNEE_IDS)[0]?.id ?? null;
}

/** A stroke shorter than this, in drawing units, is a tap. */
const TAP = 8;
/** A stroke whose ends meet within this share of its size went round something. */
const CLOSED = 0.3;
/** A loop means a part only when the part fits in it, give or take this share of the loop's size: a loop
 * round the cruciate ligaments must not mean the cartilage whose middle happens to lie between them. */
const FITS = 0.25;
/** In a scribble, a part needs this share of the hits the most-hit part got to count as meant too. */
const ALSO_MEANT = 0.5;

const length = (pts: readonly Point[]) => pts.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

function inside(p: Point, poly: readonly Point[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

export type StrokeKind = "tap" | "loop" | "line";

export function strokeKind(points: readonly Point[]): StrokeKind {
  if (points.length < 2 || length(points) < TAP) return "tap";
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const first = points[0], last = points[points.length - 1];
  return Math.hypot(last.x - first.x, last.y - first.y) <= size * CLOSED ? "loop" : "line";
}

/**
 * The parts a stroke means. A tap means the part under it. A loop means every part whose centre it goes
 * round and that fits in it (FRONTEND.md 3.2 step 5). A line or scribble, or a loop round nothing whole,
 * means the part it crossed most, and any part it crossed nearly as often. `partAt` says which part lies
 * under a point; `boxes` where each part is.
 */
export function partsForStroke(points: readonly Point[], partAt: (p: Point) => string | null, boxes: Readonly<Record<string, Box>>): string[] {
  if (points.length === 0) return [];
  const kind = strokeKind(points);
  if (kind === "loop") {
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const slack = FITS * Math.max(x1 - x0, y1 - y0);
    const round = Object.entries(boxes)
      .filter(([, b]) => inside({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, points))
      .filter(([, b]) => b.x >= x0 - slack && b.x + b.w <= x1 + slack && b.y >= y0 - slack && b.y + b.h <= y1 + slack)
      .map(([part]) => part);
    if (round.length) return round;
  }
  if (kind === "tap") {
    const part = partAt(points[0]);
    return part ? [part] : [];
  }
  const hits = new Map<string, number>();
  for (const p of points) {
    const part = partAt(p);
    if (part) hits.set(part, (hits.get(part) ?? 0) + 1);
  }
  const top = Math.max(0, ...hits.values());
  return [...hits].filter(([, n]) => n >= top * ALSO_MEANT).sort((a, b) => b[1] - a[1]).map(([part]) => part);
}

export type SketchAction =
  | { type: "stroke"; points: Point[]; parts: string[]; at: number }
  | { type: "undo" }
  | { type: "clear" };

/**
 * The drawing's history, newest last, so Undo takes back exactly the last stroke. A tap on a marked part
 * takes its mark away; a drawn stroke stays as ink and only ever adds marks. Parts with no knee structure
 * (the drawing's background) mark nothing.
 */
export function sketchReduce(history: readonly Sketch[], action: SketchAction): Sketch[] {
  const now = history[history.length - 1] ?? EMPTY_SKETCH;
  switch (action.type) {
    case "undo":
      return history.slice(0, -1);
    case "clear":
      return now === EMPTY_SKETCH ? [...history] : [...history, EMPTY_SKETCH];
    case "stroke": {
      const tap = strokeKind(action.points) === "tap";
      const marks = [...now.marks];
      for (const part of action.parts) {
        const id = kneeIdFor(part);
        if (!id) continue;
        const at = marks.findIndex((m) => m.part === part);
        if (at >= 0 && tap) marks.splice(at, 1);
        else if (at < 0) marks.push({ part, id, at: action.at });
      }
      const strokes = tap ? now.strokes : [...now.strokes, { points: action.points, at: action.at }];
      if (marks.length === now.marks.length && marks.every((m, i) => m === now.marks[i]) && strokes === now.strokes) return [...history];
      return [...history, { marks, strokes }];
    }
  }
}

/** A mark made this soon after a sentence ended still belongs to it: the hand lags the voice a little. */
const LAG = 1.5;

/**
 * Which transcript line each mark belongs to: the sentence being spoken when it was made. A sentence is
 * stamped when it ends, so that is the first line stamped at or after the mark (less the hand's lag). A mark
 * made after the last line waits for the next one. Returns line id -> the knee ids marked during it.
 */
export function linkMarks(bubbles: readonly Bubble[], marks: readonly SketchMark[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const m of marks) {
    const line = bubbles.find((b) => b.at >= m.at - LAG);
    if (!line) continue;
    const ids = out.get(line.id) ?? [];
    if (!ids.includes(m.id)) out.set(line.id, [...ids, m.id]);
  }
  return out;
}

/**
 * What the doctor drew joins what they said: a structure marked by hand is the problem (red), whatever the
 * transcript called it, and keeps the transcript's note. Labels are the manifest's own.
 */
export function withSketch(findings: readonly Finding[], marks: readonly SketchMark[]): Finding[] {
  const out = [...findings];
  for (const m of marks) {
    const at = out.findIndex((f) => f.id === m.id);
    if (at >= 0) out[at] = { ...out[at], kind: "damaged" };
    else out.push({ id: m.id, pack: "knee", label: partOf("knee", m.id)?.label ?? m.id, kind: "damaged", note: "" });
  }
  return out;
}
