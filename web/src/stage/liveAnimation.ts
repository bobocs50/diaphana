// Which pre-made animation the live visit plays, chosen from what the doctor has said (D-030, captain
// 2026-11-28): the problem from the transcript route's marks (/api/live/prompt), the treatment from the
// treatment the doctor named and the steps of its hand-written script (D-029). Nothing here draws or writes
// a medical sentence; it only picks among what the knee drag, the stage's movements and the treatment
// scripts already have. Pure, so it can be tested.
import { CALIBRATION, HELD_SHARE, respond, softStop, tornShare, type KneeMode, type Pose } from "../body3d/kneeDrag/drag";
import type { MotionName } from "../body3d/motions";
import type { ViewAngle } from "../body3d/cameraView";
import type { KneeProblemPlayback } from "../body3d/knee/problemVisuals";
import { parsePlayed, type Choice, type Step } from "./treatment";

export const ACL = "anterior_cruciate_ligament";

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
 * The treatment to play: the reconstruction only, for now (captain, 2026-11-28), with the graft the doctor
 * named. With none named it is shown with the hamstring graft, whose fixation has both a screw and a button.
 */
export function treatmentToPlay(named: Choice | null): Choice {
  const variant = named?.treatment === "acl-reconstruction" && named.variant ? named.variant : "hamstring";
  return { treatment: "acl-reconstruction", variant, heard: named?.heard ?? null };
}

/** Actions that change what the knee shows; the others only light or caption, and the doctor's words do that. */
const DRAWS = new Set(["add_pin", "add_tube", "flex", "compare", "move"]);

/**
 * The steps worth a moment of animation, by index: those that draw a shape, harvest a graft, open the keyhole
 * view, take a structure away, or move the knee. A script with none of them is played whole.
 */
export function animatedSteps(steps: readonly Step[]): number[] {
  const shown = steps.flatMap((s, i) => (s.id === "keyhole" || s.actions.some((a) => DRAWS.has(a.do) || (a.do === "fade" && !!a.partId)) ? [i] : []));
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

/** One moment of a part's walk-through: a step of its script, and where it shows. */
export interface Shot {
  /** Index into the script's steps. */
  index: number;
  /**
   * "stage": the see-through knee looks at the step's parts, draws its shapes or plays its movement;
   * "drag": the knee drag shows the shin, torn and giving way or held by the new ligament.
   */
  view: "stage" | "drag";
  mode: KneeMode;
  /** How it happened (D-032): the knee plays the 4-beat injury movement itself, which tears the ACL, instead of a pull on it. */
  injury?: true;
  /** Pivot shift rotatory instability (lateral tibial plateau subluxation and spontaneous reduction clunk). */
  pivotShift?: true;
  /**
   * The ACL's job as its step says it (stops the shin bone sliding forward): the healthy shin is pulled in the
   * stage's knee, close on it, where the step's `flex` would otherwise bend the whole leg (D-032).
   */
  pull?: true;
}

/**
 * The chapters' steps as shots. The ACL's place and job play in the stage's knee; the injury, Lachman slide,
 * and pivot shift play on the stage's own shin rig with the ligament torn. A comparison with a partial tear,
 * a caption alone and the muscles' marks are not played: the patient's knee is torn, and the doctor's words carry the rest.
 */
export function problemShots(steps: readonly Step[]): Shot[] {
  return steps.flatMap((s, index): Shot[] => {
    if (s.actions.some((a) => a.do === "flex" && a.state === "injury")) return [{ index, view: "drag", mode: "torn", injury: true }];
    if (s.actions.some((a) => a.do === "compare" && (a as { b?: string }).b === "torn" && a.motion === "pivot-shift")) return [{ index, view: "drag", mode: "torn", pivotShift: true }];
    if (s.actions.some((a) => a.do === "compare" && (a as { b?: string }).b === "torn")) return [{ index, view: "drag", mode: "torn" }];
    if (s.actions.some((a) => a.do === "flex" && a.state === "healthy")) return [{ index, view: "stage", mode: "healthy", pull: true }];
    if (s.actions.some((a) => a.do === "focus")) return [{ index, view: "stage", mode: "healthy" }];
    return [];
  });
}

/**
 * Which of the knee problem visuals a shot of the problem part calls for (D-028, D-032), or, with no
 * walk-through, the stage's own movement that is playing. It goes by the shot alone: the telling outside a
 * walk-through has a shot and no step. Null for anything the visuals do not draw, a treatment shot included.
 */
export function problemVisualFor(shot: Shot | null, playing: MotionName | null): KneeProblemPlayback["kind"] | null {
  if (!shot) return playing === "meniscus-load" ? "meniscus-load" : null;
  if (shot.injury) return "injury";
  if (shot.pivotShift) return "pivot-shift";
  if (shot.view === "drag") return shot.mode === "torn" ? "lachman" : null;
  return shot.mode === "healthy" ? "healthy-check" : null;
}

/** The treatment's steps as shots: each that draws or moves something in the stage's knee, then the new ligament holding in the drag. */
export function treatmentShots(steps: readonly Step[]): Shot[] {
  if (steps.length === 0) return [];
  const shots: Shot[] = animatedSteps(steps).map((index) => ({ index, view: "stage", mode: "graft" }));
  return [...shots, { index: steps.length - 1, view: "drag", mode: "graft" }];
}

/** Words too common in the scripts and in talk to tell one step from another. */
const COMMON = new Set("that this with from your have will they then there their what when which into over under after about been were because would could should also just like very much more most some them these those here where while knee bone does into only than usually often".split(" "));

/** A sentence's words that can tell steps apart, cut to a short stem so "drilled" meets "drill". */
function stems(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => w.length >= 4 && !COMMON.has(w)).map((w) => w.slice(0, 5)));
}

/**
 * The shot the doctor's sentence has moved on to, or null. Only the next two shots are looked at, so a
 * sentence can skip one step but never jump back or far ahead; it needs two telling words in common with
 * the step's own sentence. Plain rules, read once per sentence.
 */
export function matchShot(text: string, steps: readonly Step[], shots: readonly Shot[], at: number): number | null {
  const said = stems(text);
  let best: { i: number; score: number } | null = null;
  for (let i = at + 1; i <= Math.min(at + 2, shots.length - 1); i++) {
    const step = steps[shots[i].index];
    if (!step) continue;
    let score = 0;
    for (const w of stems(step.text)) if (said.has(w)) score++;
    if (score >= 2 && (!best || score > best.score)) best = { i, score };
  }
  return best?.i ?? null;
}

/**
 * The words that call a step of the knee's two parts up (D-045), by the step's id; `injury` is how it
 * happened under any trigger, `graft-holds` the treatment's last shot, which shares its step with the healing.
 * The lists are wide on purpose: a doctor talking freely ("the ACL is responsible for keeping the shin in
 * place") must move the visit as the card's lines do (Vitor, 2026-11-29: "the normal sentences are no longer
 * working"). The price is a step opened early when the doctor previews it; a word that reads back to the
 * step before ("keep in mind", "removed", "passes it") is still tied to its object. Tried on four ways of
 * telling the visit and, through the transcript route, on generated speech (`cueHeard.json`).
 */
export const CUES: Readonly<Record<string, RegExp>> = {
  // "studies" is what the transcript route made of "steadies" in the generated-speech run, and it writes
  // "shinbone" as one word about as often as two.
  "acl-job": /\b(stops?|stopping|prevent\w*|stead(y|ies|ying)|studies|stabili\w*|job|function\w*|role|purpose|responsible|supports?|controls?|in place|keep(s|ing)?(?! in mind)\b.{0,30}?\b(shin\w*|knee|tibia|place|stable|steady|sliding|moving|it)|hold(s|ing)?\b.{0,30}?\b(shin\w*|knee|tibia|place|together|stable)|what (it|the acl|the ligament) does)\b/,
  injury: /\b((?<!what )happen\w*|how (it|you|this|the acl) (tore|got|was)|twisted|land(s|ed|ing)?|jump\w*|tackl\w*|collision|contact|hit\w*|blow|buckl\w*|(chang\w*|other|another) direction|tears?|tearing|tore|torn|ruptur\w*|injur\w*|accident|fell|fall(s|ing)?)\b/,
  "injury-movement": /\b(buckl\w*|inward|twist(s|ing)?|pattern)\b/,
  // "Sliding forward" alone is the ACL's job told again ("stops the shin sliding forward") unless nothing stops it.
  "slides-forward": /\b((slides?|moves?|shifts?|slips?|goes|comes) (too far |too much |further |more )?forward|slid\w* (more|further)|further forward|(moves?|goes) (more|further)|more (to )?(the )?(front|forward)|torn through|without (it|the acl|the ligament|an acl)|unstable|instabil\w*|loose|nothing (stops|holds)|no longer (stops|holds|held|stable))\b|^(?!.*\b(stop|keep|prevent)).*\bsliding forward\b/,
  // The two first steps, which open their part by themselves (`opensPart`): where the ACL is, said of the
  // ligament or of "it", and the operation named or its keyhole. "Your ACL is torn" names it and says no where.
  "acl-where": /\b((this|here|that) is (your|the) (acl|anterior cruciate)|here's (your|the) (acl|anterior cruciate)|(acl|ligament) (runs?|sits|lies|goes|connects|is (in|inside|here|right here))|it (runs|sits|lies) (diagonally|in|inside|through|from|between|here|right)|runs? diagonally|(middle|centre|center) of (the|your) knee|from (the|your) thigh ?bone to (the|your) shin ?bone|where (the|your) acl)\b/,
  keyhole: /\b(key ?hole|arthroscop\w*|small cuts?|incisions?|camera|reconstruct\w*|operat\w*|surg\w*|treat\w*|repair\w*|replac\w*|new ligament|fix (it|this|that|the acl))\b/,
  "pivot-shift": /\b(pivot\w*|gives? way|giving way|gave way|gives? out|giving out|buckl\w*|slips?|slipp\w*|out of place|drops? back|jumps? (out|forward)|rotat\w*|twist\w*|clunk\w*)\b/,
  "harvest-hamstring": /\b(hamstrings?|harvest\w*|semitendinosus|gracilis|stripper|upper (shin\w*|tibia)|graft is taken|take the graft|tendons?|tak(e|es|en|ing) (a (piece|part|strip|bit)|part|some|piece) of|from (the|your) (thigh|leg|back)|own tissue|donor|graft comes)\b/,
  "harvest-patellar": /\b(patellar|kneecap|harvest\w*|bone blocks?|graft is taken|take the graft|tendons?|tak(e|es|en|ing) (a (piece|part|strip|bit)|part|some|piece) of|own tissue|donor|graft comes)\b/,
  "clear-remnant": /\b(clear(s|ed|ing)?|remains|remnants?|clean(s|ed|ing)?|tid(y|ies|ied)|shav\w*|what('s| is| stays) left|old (broken |torn )?(ligament|acl)|remov(e|es|ing)|tak(e|es|en|ing) (it |them |the \w+ )?out|leftovers?|stump|debrid\w*)\b/,
  tunnels: /\b(tunnels?|holes?|drill\w*|channels?)\b/,
  "pass-graft": /\b(pull\w*|thread\w*|feed\w*|pass(es|ed|ing)? the (graft|new)|(is|gets|are) passed|bring\w* (it|the graft|the new ligament)|graft goes (in|through)|through the (tunnel|hole)|insert\w*|position\w*|put(s|ting)? (it|the graft|the new ligament|the tendon) (in|through|into))\b/,
  "fix-hamstring": /\b(fix\w*|screws?|buttons?|secur\w*|anchor\w*|attach\w*|lock\w*|tighten\w*)\b/,
  "fix-patellar": /\b(fix\w*|screws?|secur\w*|anchor\w*|attach\w*|lock\w*|tighten\w*)\b/,
  "graft-heals": /\b(heal\w*|weeks|months|recover\w*|remodel\w*|year|rehab\w*|physio\w*|grows?|over time|integrat\w*)\b/,
  "graft-holds": /\b((it|knee|ligament|graft) (holds|keeps|is holding)|holds (again|it|the shin\w*|the knee|the tibia)|stable|steady|stabil\w*|test\w*|strong\w*|back to (sports?|normal)|works again|no longer (slides|moves)|doesn['’]?t (slide|move)|shin\w*( bone)? is pulled|pull (the|on the) (shin\w*|tibia)|firm)\b/,
};

/**
 * The cue a shot answers to, or null for a shot no word calls up. `before` is the shot it follows: with the
 * trigger told before the problem opened, the injury is shown twice, and the second showing answers to the
 * movement's own words, so the telling that opened the first does not run through both.
 */
export function cueFor(shot: Shot, step: Step | undefined, before?: Shot): RegExp | null {
  if (shot.view === "drag" && shot.mode === "graft") return CUES["graft-holds"];
  if (shot.injury) return before?.injury ? CUES["injury-movement"] : CUES.injury;
  return (step && CUES[step.id]) ?? null;
}

/**
 * Whether a part waits at each step's end for the doctor's word (D-045): only when every step after the
 * first has a cue, so a script without them (the spine, the tibia) plays through as it did and never stalls.
 */
export function waitsForCues(steps: readonly Step[], shots: readonly Shot[]): boolean {
  return shots.length > 1 && shots.slice(1).every((s) => cueFor(s, steps[s.index]) !== null);
}

/**
 * The next shot, when the doctor's phrase holds its cue, or null (D-045). Only the next step listens, so one
 * word is enough and a phrase never skips a step or goes back; a cue said before its step is up is lost.
 */
export function cueShot(text: string, steps: readonly Step[], shots: readonly Shot[], at: number): number | null {
  const next = shots[at + 1];
  if (!next) return null;
  return cueFor(next, steps[next.index], shots[at])?.test(text.toLowerCase()) ? at + 1 : null;
}

/**
 * The part a phrase opens by itself, with no button pressed (D-045), or null: the problem when the doctor
 * says where the ACL is and nothing has been shown yet, the treatment when the operation or its keyhole is
 * named and the problem has reached its last step. As within a part, only the step that comes next listens.
 */
const NAMES_ACL = /(^|[^a-z])(acl|a\.c\.l|a c l|a-c-l|anterior cruciate|cruciate ligament)(?![a-z])/;
const SAYS_TORN = /\b(torn|tears?|tore|ruptur\w*|injur\w*|damag\w*|broken|snapped)\b/;

export function opensPart(text: string, part: "problem" | "treatment", anim: "idle" | "playing" | "done"): "problem" | "treatment" | null {
  if (part !== "problem" || anim === "playing") return null;
  const said = text.toLowerCase();
  // Any plain naming of the ligament opens the problem, however it is put ("this is the ACL", "let me show
  // you the ACL"), unless the phrase is the finding itself, which names it torn.
  if (anim === "idle") return CUES["acl-where"].test(said) || (NAMES_ACL.test(said) && !SAYS_TORN.test(said)) ? "problem" : null;
  return CUES.keyhole.test(said) ? "treatment" : null;
}

/**
 * Whether a phrase plainly asks to move on, whatever comes next (D-045): the spoken way on when a step's own
 * cue was missed. Only an ask counts ("let's go to the next step", "moving on"), not a thing that moves:
 * "the shin moves forward" is the knee, not the visit. Plain rules and not the model, so it answers at once.
 */
export function asksForNext(text: string): boolean {
  return /\b(next steps?|(go|going|move|moving|on|skip|skipping) to the next|let['’]?s (move|go) (on|forward|ahead)|moving on|let['’]?s (continue|keep going)|next one)\b/.test(text.toLowerCase());
}

/**
 * Where the slider stops to wait at the end of step `at` of `count` (D-045): just short of the boundary,
 * which is already the next step's first frame, with its camera and sentence (timelineAt). The last step
 * runs to the timeline's end.
 */
export function holdAt(at: number, count: number): number {
  return at >= count - 1 ? 1 : (at + 1) / count - 0.0005;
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

/**
 * Whether a sentence turns the talk to the knee itself, which is when the camera leaves the whole body and
 * moves in (captain, 2026-11-28). A greeting, or the scan named on its own, keeps the whole body in view.
 */
export function talksOfTheKnee(text: string): boolean {
  return /\b(knees?|acl|cruciate|ligaments?|menisc\w*|kneecap|patella|shin ?bone|thigh ?bone)\b/i.test(text);
}

/** Seconds each step takes on the part's timeline when it is played: camera arrival, full animation, and dwell to read the sentence (D-040). */
export const SHOT_SECONDS = 7;

const SHOT_ARRIVE = 0.14;
const SHOT_HOLD = 0.86;

/**
 * Seconds a step takes while its part waits for the doctor's word (D-045): half as long, the movement itself
 * at twice the speed (Vitor, 2026-11-29: "it is a bit too slow now"). The camera still gets about a second
 * to arrive, and the dwell to read at the end is gone: the step stands there until the doctor moves on.
 */
export const CUED_SHOT_SECONDS = 3.5;

const CUED_ARRIVE = 0.26;
// Below where the slider waits (`holdAt`), so the step stands on its finished pose.
const CUED_HOLD = 0.98;

/**
 * Paces a step's raw `within` fraction (0 to 1) into arrival, animation, and dwell (D-040): the camera
 * finishes arriving on the opening pose before motion starts, and the completed pose holds cleanly so no
 * step cuts off mid-motion before advancing. `cued` is the pace of a part that waits (CUED_SHOT_SECONDS).
 */
export function shotProgress(within: number, cued = false): number {
  const w = Math.min(1, Math.max(0, within)), arrive = cued ? CUED_ARRIVE : SHOT_ARRIVE, hold = cued ? CUED_HOLD : SHOT_HOLD;
  if (w <= arrive) return 0;
  if (w >= hold) return 1;
  return (w - arrive) / (hold - arrive);
}

/**
 * Where slider position `t` (0 to 1) falls on a part's timeline of `count` steps of equal length: the step,
 * and how far into it, 0 to 1. The slider runs over the problem or the treatment, never anything else
 * (captain, 2026-11-28).
 */
export function timelineAt(t: number, count: number): { index: number; within: number } {
  if (count <= 0) return { index: 0, within: 0 };
  const at = Math.min(1, Math.max(0, t)) * count;
  const index = Math.min(count - 1, Math.floor(at));
  return { index, within: Math.min(1, at - index) };
}

function smoother(x: number): number {
  const u = Math.min(1, Math.max(0, x));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function stepWindow(t: number, a: number, b: number): number {
  return smoother((t - a) / Math.max(1e-5, b - a));
}

/**
 * The knee at slider position `t` (0 to 1): it bends gently, pulls forward smoothly to its stop, holds a
 * calm readable beat at peak, then eases all the way back to rest before `t = 1` (D-040). Returning cleanly
 * to rest keeps consecutive steps one continuous flow with zero snap at shot boundaries, matching surgeryMotion.ts.
 */
export function scrubPose(mode: KneeMode, t: number): Pose {
  const c = CALIBRATION.clamps, at = Math.min(1, Math.max(0, t));
  const bendEnv = stepWindow(at, 0, 0.22) * (1 - stepWindow(at, 0.76, 1));
  const pull = stepWindow(at, 0.12, 0.46) * (1 - stepWindow(at, 0.72, 0.94));
  const bend = bendEnv * c.bend * 0.3;
  // Map the smoothed envelope through the soft stop's inverse so the glide covers its full travel evenly without
  // rushing into a flat wall, then unwinds cleanly to rest.
  const stop = c.forward * (mode === "torn" ? tornShare(softStop(bend, c.bend)) : HELD_SHARE);
  if (stop <= 0 || pull <= 0) return respond(mode, { forward: 0, bend });
  const end = softStop(c.forward * 1.3, stop);
  return respond(mode, { forward: stop * Math.atanh((pull * end) / stop), bend });
}

/** What stands in front of a structure from the side it is explained from, and lifts off while it is (captain, 2026-11-28). */
const BLOCKERS: Readonly<Record<string, readonly string[]>> = {
  anterior_cruciate_ligament: ["patella", "patellar_ligament"],
  posterior_cruciate_ligament: ["patella", "patellar_ligament"],
  medial_meniscus: ["patella", "patellar_ligament"],
  lateral_meniscus: ["patella", "patellar_ligament"],
};

/** The structures to lift away so the ones talked about can be seen; never one of those itself. */
export function liftedFor(ids: readonly (string | null | undefined)[]): string[] {
  const about = new Set(ids.filter((id): id is string => !!id));
  return [...new Set([...about].flatMap((id) => BLOCKERS[id] ?? []))].filter((id) => !about.has(id));
}

/** The steps of an operation that work at the front of the joint, through the small cuts there, before a tunnel is drilled. */
const AT_THE_PORTALS = new Set(["keyhole", "look-inside", "clear-remnant"]);
const HARVESTS = new Set(["harvest-hamstring", "harvest-patellar"]);

/**
 * The side a step of the live visit is best seen from. An operation is watched in one slow turn round the
 * knee: the camera and the instruments that come in at the front, and the tendons taken for the graft, from
 * the inner side, where each is seen along its length and not end on; then the tunnels, the graft and what
 * fixes it from the front, where the graft runs as one slanted line from the thigh bone to the shin bone.
 * A structure pointed at is seen from the front; a step that moves the knee frames itself.
 */
export function angleFor(step: Step | undefined): ViewAngle | undefined {
  if (!step) return undefined;
  if (AT_THE_PORTALS.has(step.id) || HARVESTS.has(step.id)) return "inner";
  if (step.actions.some((a) => a.do === "add_tube" || a.do === "add_pin" || a.do === "focus")) return "front";
  return undefined;
}

/**
 * Whether a step of an operation still works on the knee as the injury left it: the ligament torn, its ends
 * not yet cleared away. The stage shows those steps on the torn ligament of the problem part, so the knee
 * does not turn back into one with a whole ligament painted red when the treatment begins.
 */
export function stillTorn(step: Step | undefined): boolean {
  return !!step && (AT_THE_PORTALS.has(step.id) || HARVESTS.has(step.id));
}

/** What of an operation the camera frames in a step: the bones are far larger than either, and would leave it small. */
export type SurgeryFrame = "hardware" | "portals";

/**
 * What a step of an operation is framed on (stageScene.ts, setSurgeryView): the front of the joint with room
 * for the instruments while they work there, the tunnels and what goes into them once they are drilled.
 * Null for a step that frames structures of the knee itself, as taking the tendons does.
 */
export function surgeryFrameFor(step: Step | undefined): SurgeryFrame | null {
  if (!step) return null;
  if (AT_THE_PORTALS.has(step.id)) return "portals";
  if (step.actions.some((a) => a.do === "add_tube" || a.do === "add_pin")) return "hardware";
  return null;
}

/**
 * Whether an answer of the transcript route still has a topic to follow: it is for talk not yet followed.
 * `followed` is the talk the visit last moved for, by the route's answer or by a part chosen by hand, so an
 * answer that was on its way when the doctor pressed a button does not pull the part back (Stage.tsx).
 */
export function followsTopic(heard: string | undefined, followed: string): boolean {
  return !!heard && heard !== followed;
}
