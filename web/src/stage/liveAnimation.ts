// Which pre-made animation the live visit plays, chosen from what the doctor has said (D-030, captain
// 2026-11-28): the problem from the transcript route's marks (/api/live/prompt), the treatment from the
// treatment the doctor named and the steps of its hand-written script (D-029). Nothing here draws or writes
// a medical sentence; it only picks among what the knee drag, the stage's movements and the treatment
// scripts already have. Pure, so it can be tested.
import type { MotionName } from "../body3d/motions";
import type { Choice, Step } from "./treatment";

export const ACL = "anterior_cruciate_ligament";

/** One step of a treatment on screen: long enough for its shape to grow in and the camera to get there. */
export const STEP_ANIMATION_SECONDS = 3.2;
/** A pause between two movements of the knee drag, so the eye sees one end before the next begins. */
export const BETWEEN_SECONDS = 0.8;

/**
 * The problem to animate: the knee drag tearing the ACL (healthy, then torn), or one of the stage's own
 * movements on the damaged structure when the doctor talks about something else.
 */
export type ProblemAnimation = { kind: "drag" } | { kind: "motion"; motion: MotionName; part: string };

/** The problem, from the structures the visit calls damaged, newest last. An ACL anywhere among them wins. */
export function problemAnimation(damaged: readonly string[]): ProblemAnimation {
  if (damaged.length === 0 || damaged.includes(ACL)) return { kind: "drag" };
  const part = damaged[damaged.length - 1];
  return { kind: "motion", motion: /meniscus/.test(part) ? "meniscus-load" : "anterior-drawer", part };
}

/**
 * The treatment to play. What the doctor named is played; with nothing named the knee shows the
 * reconstruction, the treatment the drag can show holding. A reconstruction with no graft named is shown
 * with the hamstring graft, whose fixation has both a screw and a button.
 */
export function treatmentToPlay(named: Choice | null): Choice {
  if (!named) return { treatment: "acl-reconstruction", variant: "hamstring", heard: null };
  if (named.treatment === "acl-reconstruction" && !named.variant) return { ...named, variant: "hamstring" };
  return named;
}

/** Actions that change what the knee shows; the others only light or caption, and the doctor's words do that. */
const DRAWS = new Set(["add_pin", "add_tube", "flex", "compare"]);

/**
 * The steps worth a moment of animation, by index: those that draw a shape, take a structure away, or move
 * the knee. A script with none of them is played whole.
 */
export function animatedSteps(steps: readonly Step[]): number[] {
  const shown = steps.flatMap((s, i) => (s.actions.some((a) => DRAWS.has(a.do) || (a.do === "fade" && !!a.partId)) ? [i] : []));
  return shown.length ? shown : steps.map((_, i) => i);
}
