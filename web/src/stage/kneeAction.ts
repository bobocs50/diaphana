// What the 3D knee shows while a slide of the take-home is up. One rule, read from the slide's own sentence
// and the structures it names, so the knee never shows something the slide does not say. Most slides are a
// still knee from a good side, what the slide is about lit and what lies over it taken out. A slide moves
// only where the movement is the explanation (captain, 2026-11-29): the shin sliding forward with no ACL to
// hold it, what the operation puts into the knee going in, and a structure coming out from under what
// covers it. It is always the stage's own knee, inside the see-through person. Kept apart from the stage so
// the rule can be tested.
import { ATLAS, KNEE_IDS, partOf } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import { jointSide, type MotionName } from "../body3d/motions";
import type { ViewAngle } from "./stageApi";
import { actionFor } from "./board";
import { angleFor, liftedFor } from "./liveAnimation";
import type { Step } from "./treatment";
import type { BoardStep } from "./visit";

/** The one picture the camera takes of the knee for a slide: from which side, and of which structures when not of all the slide is about. */
export interface KneeView { angle?: ViewAngle; parts?: string[] }

/** The one thing a slide animates; its slider runs over it and nothing else. `seconds` is how long it takes played. */
export type KneeAnimation =
  /** The shin slides forward under the thigh, with no ACL to hold it. */
  | { kind: "slides"; motion: MotionName; seconds: number }
  /** What this step of the operation puts into the knee goes in, by the script's own ids, in the script's order. */
  | { kind: "goes-in"; ids: string[]; seconds: number }
  /** What lies over the slide's structure comes off it. */
  | { kind: "uncovers"; ids: string[]; seconds: number };

export interface KneeAction {
  /** The structures the slide is about, by the knee pack's ids: at most three. They stand in the knee whatever else is taken out. */
  named: string[];
  /** Where the camera stands while the slide is up. Without a side named it picks the side the structures lie on. */
  view: KneeView;
  /** What stands in front of the structures and is taken away while they are shown: the kneecap, or for the menisci the thigh bone and what belongs to it. */
  lifted: string[];
  /** The structures lit in the colour of a part pointed at: what the slide is about. A bone only where it is what moves. */
  lit: string[];
  /** What the slide animates, or null: the knee then stands still. */
  animation: KneeAnimation | null;
}

const GIVES_WAY = /\bgiv(e|es|ing) way\b|\bunstable\b|\binstability\b|\bbuckl\w*/i;
/** A sentence that says what keeps the shin in place tells of no sliding: the knee would show the opposite of it. */
const HELD_BACK = /\b(keep|stop|prevent|hold)(s|ing)?\b[^.!?]{0,40}\bfrom (slid|slipp|shift|mov)ing forward\b/i;
const group = (id: string) => partOf("knee", id)?.group ?? "";
const unique = (ids: readonly string[]) => [...new Set(ids.filter((id) => KNEE_IDS.has(id)))];

// The two bones of the joint in the plain words the visit and the treatment script use for them
// (sample.ts and server/treatments/knee.json say "thigh bone" and "shin bone"; findings.js reads the Latin names).
const PLAIN_BONES: [RegExp, string][] = [[/\bthigh ?bones?\b/i, "femur"], [/\bshin ?bones?\b/i, "tibia"]];

/** Everything on the thigh's side of the joint: taken off, it leaves the top of the shin bone open to the eye. */
const UPPER = ATLAS.knee.filter((p) => jointSide(p.id, p.group) === "upper").map((p) => p.id);

/** Seconds the shin takes to slide forward, each shape of an operation to go in, and a cover to come off. */
const SLIDES_SECONDS = 2.4, SHAPE_SECONDS = 1.8, UNCOVERS_SECONDS = 1.6;

/** The knee structures a sentence is about: the ones it was given, and the ones its own words name. */
export function aboutOf(step: BoardStep): string[] {
  const plain = PLAIN_BONES.filter(([said]) => said.test(step.text)).map(([, id]) => id);
  return unique([...step.partIds, ...findingsFromText(step.text, KNEE_IDS).map((f: { id: string }) => f.id), ...plain]);
}

/**
 * What the knee shows for one slide. `operation` is the step of the treatment script the slide tells, when it
 * tells one; `stood` is what stood in the knee on the slide before (left out: the whole joint), which
 * decides whether a cover is still there to come off.
 * - A step of the operation that puts something into the knee: that goes in, seen from the side that shows it.
 * - "Gives way", "unstable", "slides forward", unless the sentence says what keeps it from sliding: the shin
 *   slides forward under the thigh, seen from the side, the only side the sliding shows from.
 * - The menisci alone: seen from above; the thigh bone lies over them and comes off, once.
 * - Anything else stands still: the structures named lit, with what hides them taken out.
 */
export function kneeActionFor(step: BoardStep, operation?: Step, stood?: readonly string[] | null): KneeAction {
  const about = aboutOf(step);
  const soft = about.filter((id) => group(id) !== "bone"), bones = about.filter((id) => group(id) === "bone");
  // What is named first is what the sentence is about: the soft structures, then the bones.
  const named = [...soft, ...bones].slice(0, 3);
  if (operation) {
    const puts = operation.actions.filter((a) => !!a.id && (a.do === "add_tube" || (a.do === "add_pin" && (a.in === "femur" || a.in === "tibia")))).map((a) => a.id!);
    return { named: named.slice(0, 2), lit: [], view: viewOf(operation), lifted: liftedFor(about), animation: puts.length ? { kind: "goes-in", ids: puts, seconds: Math.max(2.4, puts.length * SHAPE_SECONDS) } : null };
  }
  const slides = (GIVES_WAY.test(step.text) || actionFor(step).motion === "anterior-drawer") && !HELD_BACK.test(step.text);
  // The shin bone is what moves, so here it is lit too: glass against glass, the sliding could not be seen.
  if (slides) return { named, lit: unique([...soft, "tibia"]), view: { angle: "outer" }, lifted: liftedFor(about), animation: { kind: "slides", motion: "anterior-drawer", seconds: SLIDES_SECONDS } };
  // The menisci lie flat on the shin bone, under the thigh bone: alone, they are seen from above with the thigh
  // bone and the kneecap off them. A sentence that names a bone with them shows them between the bones instead.
  if (soft.length > 0 && bones.length === 0 && soft.every((id) => group(id) === "meniscus")) {
    const lifted = [...new Set([...UPPER, ...liftedFor(about)])].filter((id) => !soft.includes(id));
    const covers = lifted.filter((id) => UPPER.includes(id) && (!stood || stood.includes(id)));
    return { named: soft.slice(0, 3), lit: soft, view: { angle: "above" }, lifted, animation: covers.length ? { kind: "uncovers", ids: covers, seconds: UNCOVERS_SECONDS } : null };
  }
  // A structure inside the joint is only seen from the front, between the bones.
  return { named, lit: soft, view: { angle: soft.length ? "front" : undefined }, lifted: liftedFor(about), animation: null };
}

/**
 * Where the camera stands for a step of the operation, read from what the script does in it: the tunnels,
 * the graft in them and what fixes it from the outer side, where all of them run through the two bones and
 * one picture holds them, so the camera does not move between those slides. Any other step from its own
 * best side (liveAnimation.ts).
 */
function viewOf(operation: Step): KneeView {
  if (operation.actions.some((a) => a.do === "add_tube" || a.do === "add_pin")) return { angle: "outer" };
  return { angle: angleFor(operation) ?? "front" };
}
