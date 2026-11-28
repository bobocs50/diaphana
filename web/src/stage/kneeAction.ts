// What the 3D knee does while a slide of the take-home is up (captain, 2026-11-28: "every slide = a visible
// knee action in sync"). One rule, read from the slide's own sentence and the structures it names, so the
// knee never shows something the slide does not say: the parts named and lit from their best side, what
// hides them taken away, a step of the operation where it happens, and the movement the sentence tells.
// It is always the stage's own knee, inside the see-through person. Kept apart from the stage so the rule
// can be tested.
import { ATLAS, KNEE_IDS, partOf } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import { jointSide, type MotionName } from "../body3d/motions";
import type { ViewAngle } from "./stageApi";
import { actionFor } from "./board";
import { angleFor, liftedFor } from "./liveAnimation";
import type { Step } from "./treatment";
import type { BoardStep } from "./visit";

/** One picture the camera takes of the knee: from which side, and of which structures when not of all the slide is about. */
export interface KneeView { angle?: ViewAngle; parts?: string[] }

export interface KneeAction {
  /** The structures that get a name beside them, by the knee pack's ids: at most three. */
  named: string[];
  /**
   * Where the camera goes, one picture after the other while the slide is up (captain, 2026-11-28: it does
   * not stay at one angle). Always at least one; without a side named the camera picks the side the structures lie on.
   */
  views: KneeView[];
  /** What stands in front of the structures and is taken away while they are shown: the kneecap, or for the menisci the thigh bone and what belongs to it. */
  lifted: string[];
  /** The movement of the knee the sentence tells, played once the camera has arrived (motions.ts). */
  motion: MotionName | null;
  /** The structures lit in the colour of a part pointed at: what the slide is about, never a bone. */
  lit: string[];
}

const GIVES_WAY = /\bgiv(e|es|ing) way\b|\bunstable\b|\binstability\b|\bbuckl\w*/i;
const group = (id: string) => partOf("knee", id)?.group ?? "";
const unique = (ids: readonly string[]) => [...new Set(ids.filter((id) => KNEE_IDS.has(id)))];

// The two bones of the joint in the plain words the visit and the treatment script use for them
// (sample.ts and server/treatments/knee.json say "thigh bone" and "shin bone"; findings.js reads the Latin names).
const PLAIN_BONES: [RegExp, string][] = [[/\bthigh ?bones?\b/i, "femur"], [/\bshin ?bones?\b/i, "tibia"]];

/** Everything on the thigh's side of the joint: lifted away, it leaves the top of the shin bone open to the eye. */
const UPPER = ATLAS.knee.filter((p) => jointSide(p.id, p.group) === "upper").map((p) => p.id);

/** The knee structures a sentence is about: the ones it was given, and the ones its own words name. */
export function aboutOf(step: BoardStep): string[] {
  const plain = PLAIN_BONES.filter(([said]) => said.test(step.text)).map(([, id]) => id);
  return unique([...step.partIds, ...findingsFromText(step.text, KNEE_IDS).map((f: { id: string }) => f.id), ...plain]);
}

/**
 * The action for one slide. `operation` is the step of the treatment script the slide tells, when it tells one.
 * - A step of the operation is shown where it happens, from the sides that show it (viewsOf); a step the
 *   script itself bends the knee for (`flex`) bends it.
 * - "Gives way", "unstable", "sliding forward": the shin slides forward under the thigh.
 * - The menisci alone: seen from above, with the thigh bone and the kneecap lifted off them.
 * - Anything else: the structures named stand lit, with what hides them taken away, and the movement the
 *   sentence's own words call for (board.ts, actionFor).
 */
export function kneeActionFor(step: BoardStep, operation?: Step): KneeAction {
  const about = aboutOf(step);
  const soft = about.filter((id) => group(id) !== "bone"), bones = about.filter((id) => group(id) === "bone");
  // What is named first is what the sentence is about: the soft structures, then the bones.
  const named = [...soft, ...bones].slice(0, 3);
  const told = actionFor(step).motion;
  if (operation) return { named: named.slice(0, 2), lit: [], views: viewsOf(operation), lifted: liftedFor(about), motion: operation.actions.some((a) => a.do === "flex") ? "knee-bend" : null };
  // The menisci lie flat on the shin bone: they are seen from above, with the thigh bone and the kneecap lifted off them.
  // A sentence that loads or moves the knee keeps the thigh bone, which is what loads them.
  if (soft.length > 0 && soft.every((id) => group(id) === "meniscus") && !told && !GIVES_WAY.test(step.text)) {
    return { named: soft.slice(0, 3), lit: soft, views: [{ angle: "above" }], lifted: [...new Set([...UPPER, ...liftedFor(about)])].filter((id) => !soft.includes(id)), motion: null };
  }
  // A structure inside the joint is only seen from the front, between the bones; the bones alone show the shin sliding best from the side.
  const angle = soft.length ? "front" : undefined;
  if (GIVES_WAY.test(step.text) || told === "anterior-drawer") return { named, lit: soft, views: [{ angle: angle ?? "outer" }], lifted: liftedFor(about), motion: "anterior-drawer" };
  return { named, lit: soft, views: [{ angle }], lifted: liftedFor(about), motion: told };
}

/**
 * Where the camera goes for a step of the operation, read from what the script does in it: the tunnels
 * from the side and then from behind, where they run through the bones; the graft from behind, where it
 * crosses the joint, and then from the side; what fixes it one piece after the other, each in its own bone,
 * near enough to be the picture, a button from the outside of the bone it lies on; a knee that bends from
 * the side. Any other step from its own best side (liveAnimation.ts).
 */
function viewsOf(operation: Step): KneeView[] {
  const pins = operation.actions.filter((a) => a.do === "add_pin" && (a.in === "femur" || a.in === "tibia"));
  if (operation.actions.some((a) => a.do === "add_tube")) return [{ angle: "back" }, { angle: "outer" }];
  if (pins.some((a) => a.role === "tunnel")) return [{ angle: "outer" }, { angle: "back" }];
  if (pins.length) return pins.map((a) => ({ angle: a.role === "button" ? "outer" as const : "front" as const, parts: [a.in as string] }));
  if (operation.actions.some((a) => a.do === "flex")) return [{ angle: "outer" }];
  return [{ angle: angleFor(operation) ?? "front" }];
}

/** The names that stand beside the knee for an action: the structures the slide names, by the pack's own labels. */
export function labelsFor(action: KneeAction): { id: string; label: string }[] {
  return action.named.map((id) => ({ id, label: partOf("knee", id)?.label ?? id }));
}
