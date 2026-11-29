// How the lower leg answers the doctor's drag (?knee=drag). These are hand-written illustration rules, not a
// simulation: a soft stop where the ACL holds, a longer slide with a little inward twist where it is torn
// (docs/FRONTEND.md 3.2b, D-028). Every limit comes from calibration.json, read off the real knee.glb by
// web/tools/knee_drag_calibrate.mjs, so the bones never pass through each other. Nothing here is shown as a number.
import { Matrix4 } from "three";
import calibrationJson from "./calibration.json";

export type KneeMode = "healthy" | "torn" | "graft";
export const MODES: readonly KneeMode[] = ["healthy", "torn", "graft"];
export const MODE_LABEL: Record<KneeMode, string> = { healthy: "Healthy", torn: "Torn", graft: "New ligament" };

/** Where the lower leg stands against the thigh bone, in the pack's own units and radians. */
export interface Pose {
  /** Along the shin's front: forward is positive. */
  slide: number;
  /** Round the shin's long axis: inward is positive. */
  twist: number;
  /** Round the joint: bent back is positive. */
  bend: number;
}
export const REST: Pose = { slide: 0, twist: 0, bend: 0 };

/** What the drag asks for, before the knee answers: how far forward and how far bent. */
export interface DragInput { forward: number; bend: number }

export type Vec3 = [number, number, number];
export interface Calibration {
  pivot: Vec3;
  acl: { femur: Vec3; tibia: Vec3 };
  joint: { line: number; band: number };
  clamps: { bend: number; forward: number; back: number; twist: number };
  tornReach: { bend: number; share: number }[];
}
export const CALIBRATION = calibrationJson as unknown as Calibration;

/**
 * Where a held ACL or graft stops the shin, as a share of the slide the bones allow. Small on purpose: the
 * point is that it stops; the torn knee's slide is exaggerated (the label on the canvas says so).
 */
export const HELD_SHARE = 0.3;
/** Backwards the shin stops early in every mode: only the ACL changes between them (docs/FRONTEND.md 3.2b). */
export const BACK_SHARE = 0.16;

/** A stop that gives softly: grows like `x` at first, never passes `k` (a = k * tanh(x / k)). */
export function softStop(x: number, k: number): number {
  return k > 0 ? k * Math.tanh(x / k) : 0;
}

/** The share of the forward slide and twist the torn shin may reach at this bend, from the calibration. */
export function tornShare(bend: number, cal: Calibration = CALIBRATION): number {
  const r = cal.tornReach;
  if (!r.length) return 0;
  if (bend <= r[0].bend) return r[0].share;
  for (let i = 1; i < r.length; i++) {
    if (bend <= r[i].bend) {
      const u = (bend - r[i - 1].bend) / (r[i].bend - r[i - 1].bend);
      return r[i - 1].share + u * (r[i].share - r[i - 1].share);
    }
  }
  return r[r.length - 1].share;
}

/** The knee's answer to a drag in each mode. Healthy and New ligament stop softly; Torn slides on and twists. */
export function respond(mode: KneeMode, input: DragInput, cal: Calibration = CALIBRATION): Pose {
  const c = cal.clamps;
  const bend = Math.max(0, softStop(Math.max(0, input.bend), c.bend));
  if (input.forward <= 0) return { slide: softStop(input.forward, c.back * BACK_SHARE), twist: 0, bend };
  if (mode !== "torn") return { slide: softStop(input.forward, c.forward * HELD_SHARE), twist: 0, bend };
  const reach = c.forward * tornShare(bend, cal);
  const slide = softStop(input.forward, reach);
  // The twist grows with the slide, so the shin turns inward as it gives way, never on its own.
  return { slide, twist: reach > 0 ? c.twist * (slide / c.forward) : 0, bend };
}

/** How tight the ACL or graft is drawn, 0 to 1: nearly 1 when the shin sits on its stop. */
export function tension(mode: KneeMode, pose: Pose, cal: Calibration = CALIBRATION): number {
  if (mode === "torn" || pose.slide <= 0) return 0;
  return Math.min(1, pose.slide / (cal.clamps.forward * HELD_SHARE));
}

/** Every axis kept inside what the calibration allows, whatever is asked (replays, rounding, a spring's overshoot). */
export function clampPose(p: Pose, cal: Calibration = CALIBRATION): Pose {
  const c = cal.clamps;
  const lim = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const share = tornShare(p.bend, cal);
  return {
    slide: lim(p.slide, -c.back * BACK_SHARE, c.forward * share),
    twist: lim(p.twist, 0, c.twist * share),
    bend: lim(p.bend, 0, c.bend),
  };
}

/**
 * The lower leg's transform: slide along the shin's front, twist inward round its long axis, then bend round
 * the pivot. The model's medial side is -x (the medial meniscus sits there), so inward turns the front towards -x.
 */
export function lowerMatrix(p: Pose, cal: Calibration = CALIBRATION, out = new Matrix4()): Matrix4 {
  const [x, y, z] = cal.pivot;
  return out
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationX(p.bend))
    .multiply(new Matrix4().makeRotationY(-p.twist))
    .multiply(new Matrix4().makeTranslation(0, 0, p.slide))
    .multiply(new Matrix4().makeTranslation(-x, -y, -z));
}

/**
 * How much a point of a structure that spans the joint follows the lower leg: 0 above the band, 1 below it.
 * The band is centred on the joint line; it is the calibrated one unless another height is given.
 */
export function spanWeight(y: number, cal: Calibration = CALIBRATION, band = cal.joint.band): number {
  const { line } = cal.joint;
  const t = Math.min(1, Math.max(0, (line + band / 2 - y) / band));
  return t * t * (3 - 2 * t);
}

/** One step of a critically damped spring that brings the pose back to rest after the doctor lets go. */
export function springBack(p: Pose, v: Pose, dt: number, omega = 11): { pose: Pose; vel: Pose } {
  const pose = { ...p }, vel = { ...v };
  for (const k of ["slide", "twist", "bend"] as const) {
    const a = -2 * omega * vel[k] - omega * omega * pose[k];
    vel[k] += a * dt;
    pose[k] += vel[k] * dt;
  }
  return { pose, vel };
}

export function atRest(p: Pose, eps = 1e-4): boolean {
  return Math.abs(p.slide) < eps * 0.1 && Math.abs(p.twist) < eps && Math.abs(p.bend) < eps;
}

/** Seconds "Show movement" takes. */
export const SHOW_SECONDS = 3.2;

/**
 * The drag "Show movement" plays, for when dragging is awkward: the knee bends a little, the shin is pulled
 * forward hard enough to reach its stop, held, and let go. Ends at rest.
 */
export function showInput(t: number, cal: Calibration = CALIBRATION): DragInput {
  const s = Math.min(1, Math.max(0, t / SHOW_SECONDS));
  const ease = (a: number, b: number) => {
    const u = Math.min(1, Math.max(0, (s - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const on = ease(0.05, 0.35) * (1 - ease(0.72, 0.95));
  const bent = ease(0, 0.2) * (1 - ease(0.8, 1));
  return { forward: on * cal.clamps.forward * 2.5, bend: bent * cal.clamps.bend * 0.3 };
}

/** Seconds the injury movement takes (D-032). */
export const INJURY_SECONDS = 4.4;
/** How far the knee bends and buckles in it, in radians: chosen to be seen, not measured (D-028). */
export const INJURY = { bend: 0.3, buckle: 0.13 };

/** Clinical mechanism that triggers the non-contact or contact ACL tear. */
export type InjuryTrigger = "turning" | "landing" | "contact";

/** One moment of the injury movement. */
export interface InjuryFrame {
  /** Round the joint: bent back is positive. */
  bend: number;
  /** Round the shin's long axis: inward is positive. */
  twist: number;
  /** The knee falling inward: the lower leg angles outward below it. */
  buckle: number;
  /** Whether the ACL has torn by now. It stays torn to the end. */
  torn: boolean;
  /** Anterior tibial shear along the shin's front, in pack units (within cal.clamps.forward). */
  slide: number;
  /** Subtle axial compression at impact, in pack units. */
  drop: number;
  /** 0..1 pre-rupture ligament tension ramp, dropping to 0 once torn. */
  stress: number;
  /** 0..1 elastic stump retraction after rupture (0 before tear). */
  recoil: number;
  /** 0..1 lateral-compartment kissing bone-bruise edema glow after rupture. */
  bruise: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothStep = (s: number, a: number, b: number) => {
  const u = clamp01((s - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** Fast C1 sigmoid snap from 0 at `a` to 1 at `b`, concentrating transition in the middle. */
function fastSnap(s: number, a: number, b: number, k = 8): number {
  const u = clamp01((s - a) / (b - a));
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const lo = 1 / (1 + Math.exp(k * 0.5));
  const hi = 1 / (1 + Math.exp(-k * 0.5));
  return (1 / (1 + Math.exp(-k * (u - 0.5))) - lo) / (hi - lo);
}

/**
 * 4-beat clinical ACL tear (D-032): the knee plants slightly flexed with axial load, buckles into valgus with
 * internal tibial rotation and building anterior shear while ligament stress peaks, ruptures at s = 0.44 with
 * a sharp post-rupture anterior give, underdamped elastic stump recoil and lateral kissing bone-bruise glow,
 * then settles back to rest torn. Optional `trigger` weights the dominant clinical mechanism.
 */
export function injuryFrame(t: number, cal: Calibration = CALIBRATION, trigger?: InjuryTrigger | null): InjuryFrame {
  const s = clamp01(t / INJURY_SECONDS);
  const ease = (a: number, b: number) => smoothStep(s, a, b);

  const bendScale = trigger === "landing" ? 1.1 : 1;
  const twistScale = trigger === "turning" ? 1.18 : 1;
  const buckleScale = trigger === "contact" ? 1.2 : trigger === "turning" ? 1.05 : 1;
  const slideScale = trigger === "landing" ? 1.15 : 1;
  const dropScale = trigger === "landing" ? 1.4 : 1;

  const bent = ease(0, 0.18) * (1 - ease(0.8, 1));
  // Contact valgus snaps in faster; otherwise it gives way slowly at first and suddenly near rupture.
  const gave = ease(0.2, 0.46) ** 2 * (1 - ease(0.72, 0.95));
  const buckleEnv = trigger === "contact" ? ease(0.24, 0.45) ** 2 * (1 - ease(0.72, 0.95)) : gave;
  const torn = s >= 0.44;

  // Anterior tibial shear builds into rupture, then surges briefly once ligament restraint drops to zero.
  const postGive = ease(0.44, 0.50) * (1 - ease(0.70, 0.93));
  const rawSlide = cal.clamps.forward * (0.42 * gave + 0.42 * postGive) * slideScale;
  const slide = Math.min(cal.clamps.forward, rawSlide);

  // Subtle axial compression peaking across impact (0.0055 base, ~0.0077 on landing).
  const impact = ease(0.14, 0.36) * (1 - ease(0.56, 0.88));
  const drop = impact * 0.0055 * dropScale;

  // Pre-rupture ligament stress ramps smoothly up to rupture, then drops cleanly to zero once torn.
  const stress = torn ? 0 : ease(0.15, 0.44);

  // Underdamped elastic stump snap over s = 0.44..0.58 instead of a static pop.
  const uRecoil = clamp01((s - 0.44) / (0.58 - 0.44));
  const recoil = !torn ? 0 : uRecoil >= 1 ? 1 : clamp01(1 - Math.exp(-10 * uRecoil) * Math.cos(14 * uRecoil));

  // Lateral-compartment kissing bone-bruise edema peaks right after rupture and fades gently.
  const bruise = torn ? ease(0.44, 0.54) * (1 - ease(0.62, 0.96)) : 0;

  return {
    bend: bent * INJURY.bend * bendScale,
    twist: gave * cal.clamps.twist * twistScale,
    buckle: buckleEnv * INJURY.buckle * buckleScale,
    torn,
    slide,
    drop,
    stress,
    recoil,
    bruise,
  };
}

/**
 * The lower leg's transform in the injury movement: it shifts by anterior shear, angles outward and twists inward
 * at the joint line with subtle axial compression, then bends round the pivot. Medial is -x, so buckling inward
 * swings the foot towards +x.
 */
export function injuryMatrix(
  f: Pick<InjuryFrame, "bend" | "twist" | "buckle" | "torn"> & Partial<Pick<InjuryFrame, "slide" | "drop">>,
  cal: Calibration = CALIBRATION,
  out = new Matrix4(),
): Matrix4 {
  const [x, y, z] = cal.pivot, line = cal.joint.line;
  const slide = f.slide ?? 0;
  const drop = f.drop ?? 0;
  return out
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationX(f.bend))
    .multiply(new Matrix4().makeTranslation(0, line - y + drop, 0))
    .multiply(new Matrix4().makeRotationZ(f.buckle))
    .multiply(new Matrix4().makeRotationY(-f.twist))
    .multiply(new Matrix4().makeTranslation(0, 0, slide))
    .multiply(new Matrix4().makeTranslation(-x, -line, -z));
}

/** Seconds one clinical Pivot Shift cycle takes. */
export const PIVOT_SHIFT_SECONDS = 3.6;

/** One moment of the clinical Pivot Shift test in pack units. */
export interface PivotShiftFrame {
  pose: Pose;
  /** Mild valgus angle at the joint line, in radians. */
  buckle: number;
  /** 0..1 brief pulse at the abrupt reduction clunk (s = 0.56..0.65). */
  clunk: number;
}

/**
 * Pure 4-beat clinical Pivot Shift in pack units (within calibration clamps): near-extension valgus + internal
 * rotation + anterior lateral subluxation, smooth flexion to ~28 deg holding subluxation, abrupt reduction clunk
 * as the ITB pulls the lateral tibial plateau back, then gentle flexion to ~38 deg and return to rest.
 */
export function pivotShiftPose(t: number, cal: Calibration = CALIBRATION): PivotShiftFrame {
  const s = clamp01(t / PIVOT_SHIFT_SECONDS);
  const ease = (a: number, b: number) => smoothStep(s, a, b);

  // Beat 1: 0->5 deg (0.08 rad), Beat 2: 5->28 deg (0.49 rad), Beat 4: 28->38 deg (0.66 rad) and back to rest.
  const bendUp = ease(0, 0.24) * 0.08 + ease(0.28, 0.56) * (0.49 - 0.08) + ease(0.56, 0.74) * (0.66 - 0.49);
  const bend = Math.min(cal.clamps.bend, bendUp * (1 - ease(0.74, 1)));

  // Beat 1-2: lateral plateau subluxates anteriorly under internal rotation; Beat 3: abrupt sigmoid reduction clunk.
  const sublux = ease(0.04, 0.28) * (1 - fastSnap(s, 0.56, 0.65));
  const share = tornShare(bend, cal);
  const slide = sublux * cal.clamps.forward * share * 0.88;
  const twist = sublux * cal.clamps.twist * share;
  const buckle = 0.065 * ease(0.04, 0.26) * (1 - ease(0.65, 0.92));

  const uClunk = clamp01((s - 0.56) / (0.65 - 0.56));
  const clunk = s > 0.56 && s < 0.65 ? Math.sin(Math.PI * uClunk) ** 2 : 0;

  return { pose: { slide, twist, bend }, buckle, clunk };
}

/** Lower leg transform for a Pivot Shift frame, combining flexion, valgus buckle, internal twist and anterior slide. */
export function pivotShiftMatrix(f: PivotShiftFrame, cal: Calibration = CALIBRATION, out = new Matrix4()): Matrix4 {
  const [x, y, z] = cal.pivot, line = cal.joint.line;
  return out
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationX(f.pose.bend))
    .multiply(new Matrix4().makeTranslation(0, line - y, 0))
    .multiply(new Matrix4().makeRotationZ(f.buckle))
    .multiply(new Matrix4().makeRotationY(-f.pose.twist))
    .multiply(new Matrix4().makeTranslation(0, 0, f.pose.slide))
    .multiply(new Matrix4().makeTranslation(-x, -line, -z));
}
