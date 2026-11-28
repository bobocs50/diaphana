// Which pre-made animation the live visit plays, chosen from what the doctor has said (D-030, captain
// 2026-11-28): the problem from the transcript route's marks (/api/live/prompt), the treatment from the
// treatment the doctor named and the steps of its hand-written script (D-029). Nothing here draws or writes
// a medical sentence; it only picks among what the knee drag, the stage's movements and the treatment
// scripts already have. Pure, so it can be tested.
import { SHOW_SECONDS } from "../body3d/kneeDrag/drag";
import { motionSeconds, type MotionName } from "../body3d/motions";
import { parsePlayed, type Choice, type Step } from "./treatment";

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

/** The problem as Vitor's knee script tells it (server/treatments/knee.json "chapters"), in this order. */
export const PROBLEM_CHAPTERS = ["what-the-acl-does", "how-it-happened", "why-it-gives-way"] as const;
export type Trigger = "turning" | "landing" | "contact";

/**
 * How the injury happened, when the doctor says it in plain words: the chapter then shows that movement.
 * Unsaid, it stays null and only the steps that hold for every injury are shown.
 */
export function triggerFromText(text: string): Trigger | null {
  const t = text.toLowerCase();
  if (/\b(twist(ed|ing)?|turn(ed|ing)?|pivot(ed|ing)?|chang(e|ed|ing) direction)\b/.test(t)) return "turning";
  if (/\b(land(ed|ing)?|jump(ed|ing)?)\b/.test(t)) return "landing";
  if (/\b(tackl(e|ed)|collision|hit from|blow to)\b/.test(t)) return "contact";
  return null;
}

/** The trigger the transcript route heard (`cause.trigger`, docs/CONTRACTS.md), if it is one the chapter has a sentence for. */
export function asTrigger(value: string | null | undefined): Trigger | null {
  return value === "turning" || value === "landing" || value === "contact" ? value : null;
}

/** Longer than the injury movement with its camera turns: after it the visit goes on without the knee's word. */
export const INJURY_WAIT_SECONDS = 10;

/** One moment of the problem animation: a step of the chapters, where it plays, and for how long. */
export interface ProblemShot {
  /** Index into the chapters' steps. */
  index: number;
  /** "stage": the see-through knee looks at the step's parts or plays its movement; "drag": the knee drag, torn, gives way. */
  view: "stage" | "drag";
  /** How long it plays; for the injury, the longest the stage waits for the knee to say it has ended. */
  seconds: number;
  /** How it happened (D-032): the drag knee buckles and the ACL tears, and the next shot waits for its end. */
  injury?: true;
}

/**
 * The chapters' steps as shots. The ACL's place and job play in the stage's knee; the injury and the knee
 * giving way play in the knee drag with the ligament torn, so the shin is seen sliding forward. A
 * comparison with a partial tear, a caption alone and the muscles' marks are not played: the patient's knee
 * is torn, and the doctor's words carry the rest.
 */
export function problemShots(steps: readonly Step[]): ProblemShot[] {
  let injured = false;
  return steps.flatMap((s, index): ProblemShot[] => {
    // One injury movement for every trigger (D-032): the chapter's trigger step and its common pattern play it once.
    if (s.actions.some((a) => a.do === "flex" && a.state === "injury")) {
      if (injured) return [];
      injured = true;
      return [{ index, view: "drag", seconds: INJURY_WAIT_SECONDS, injury: true }];
    }
    if (s.actions.some((a) => a.do === "compare" && (a as { b?: string }).b === "torn")) return [{ index, view: "drag", seconds: SHOW_SECONDS + BETWEEN_SECONDS }];
    if (s.actions.some((a) => a.do === "flex" && a.state === "healthy")) return [{ index, view: "stage", seconds: motionSeconds("knee-bend") + BETWEEN_SECONDS }];
    if (s.actions.some((a) => a.do === "focus")) return [{ index, view: "stage", seconds: STEP_ANIMATION_SECONDS }];
    return [];
  });
}

/** The chapters' steps from the server, in order; empty when they cannot be had. */
export async function problemSteps(trigger: Trigger | null, signal?: AbortSignal): Promise<Step[]> {
  const one = async (chapter: string) => {
    try {
      const q = new URLSearchParams({ pack: "knee", chapter, ...(chapter === "how-it-happened" && trigger ? { trigger } : {}) });
      const res = await fetch(`/api/treatments?${q}`, { signal });
      return res.ok ? (parsePlayed(await res.json())?.steps ?? []) : [];
    } catch {
      return [];
    }
  };
  return (await Promise.all(PROBLEM_CHAPTERS.map(one))).flat();
}
