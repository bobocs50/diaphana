// Fixed movements of the open knee, for explaining (D-028). The pack is rigid meshes with no joints, so a
// movement moves the lower leg as one group against the thigh, and what crosses the joint is bent between
// the two (kneeDrag/softTissue.ts). They are illustrations: the amounts below
// show what happens, they are not measurements of anyone's knee. The screen carries no label saying so
// (D-031); the docs do (docs/FRONTEND.md 3.2b).

export type MotionName = "knee-bend" | "anterior-drawer" | "meniscus-load";
/** Where a structure belongs when the joint moves: with the thigh, with the lower leg, or across the joint. */
export type JointSide = "upper" | "lower" | "across";

/** One moment of a movement. */
export interface MotionFrame {
  /** How far the lower leg is bent back round the joint, in radians. */
  bend: number;
  /** How far the lower leg has slid forward, in metres. */
  slide: number;
  /** How far the thigh bone has pressed down, in metres. */
  press: number;
  /** 0-1: how strongly the menisci light up. */
  glow: number;
  /** 0-1: how far what runs across the joint steps back, so the joint is what is seen (acrossShare). */
  hush: number;
}

interface Motion { seconds: number; bend: number; slide: number; press: number; glow: boolean; hush: boolean; fromSide: boolean }
/** Each movement goes there and back in `seconds`, and is played LOOPS times. */
export const MOTIONS: Record<MotionName, Motion> = {
  // The knee bends about 60 degrees.
  "knee-bend": { seconds: 2.8, bend: Math.PI / 3, slide: 0, press: 0, glow: false, hush: true, fromSide: true },
  // Shin and calf bone slide about 8 mm forward under the thigh and back: what the torn ligament no longer stops.
  "anterior-drawer": { seconds: 2.4, bend: 0, slide: 0.008, press: 0, glow: false, hush: false, fromSide: true },
  // The thigh bone presses down on the menisci, which light up under the load.
  "meniscus-load": { seconds: 2.4, bend: 0, slide: 0, press: 0.004, glow: true, hush: false, fromSide: false },
};
export const MOTION_LOOPS = 2;

/** How long a whole play takes, in seconds. */
export function motionSeconds(name: MotionName): number {
  return MOTIONS[name].seconds * MOTION_LOOPS;
}

/**
 * Only bones, cartilage and menisci move as solid things. Everything else runs across the joint: ligaments,
 * tendons, muscles, vessels and nerves, and the kneecap with its cartilage, which rides between the two.
 */
export function jointSide(id: string, group: string): JointSide {
  if (group === "meniscus") return "lower";
  if (group !== "bone" && group !== "cartilage") return "across";
  if (/patell/.test(id)) return "across";
  if (/femur|femoral/.test(id)) return "upper";
  if (/tibia|fibula/.test(id)) return "lower";
  return "across";
}

/** The share of its level the leg round the joint keeps at the height of a movement that steps back: see-through, still there. */
export const HUSH_KEEPS = 0.4;

/**
 * How much of its level a structure that runs across the joint keeps while a movement steps back by `hush`.
 * What bends with the movement stays in the picture: the joint's own parts (bone, cartilage, the cruciate
 * ligaments) whole, so the joint is what is looked at, and the leg round them see-through. What does not
 * bend with it steps back altogether, as it would stand still while the bones turn inside it.
 */
export function acrossShare(id: string, group: string, hush: number, bends: boolean): number {
  if (!bends) return 1 - hush;
  if (group === "bone" || group === "cartilage" || /cruciate/.test(id)) return 1;
  return 1 - hush * (1 - HUSH_KEEPS);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The movement at `t`, 0 to 1 over the whole play. It starts and ends at rest and passes rest between the
 * loops, so it can be played again without a jump. `still` is for reduced motion: no movement, the furthest
 * point of the movement shown as one still picture for the middle of the play.
 */
export function motionFrame(name: MotionName, t: number, still = false): MotionFrame {
  const m = MOTIONS[name], at = Math.min(1, Math.max(0, t));
  const loop = (at * MOTION_LOOPS) % 1;
  const amount = still ? (at > 0.1 && at < 0.9 ? 1 : 0) : at >= 1 ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * loop);
  // What runs across the joint steps back once for the whole play, not with every loop.
  const whole = still ? amount : smooth(0, 0.12, at) * (1 - smooth(0.88, 1, at));
  return { bend: m.bend * amount, slide: m.slide * amount, press: m.press * amount, glow: m.glow ? amount : 0, hush: m.hush ? whole : 0 };
}

/**
 * A movement held by hand: `amount` 0 is rest, 1 its furthest point. No loops and no clock, so a slider can
 * stop it anywhere and it stays there (the take-home; captain, 2026-11-29).
 */
export function motionHeld(name: MotionName, amount: number): MotionFrame {
  const m = MOTIONS[name], a = Math.min(1, Math.max(0, amount));
  return { bend: m.bend * a, slide: m.slide * a, press: m.press * a, glow: m.glow ? a : 0, hush: m.hush ? smooth(0, 0.25, a) : 0 };
}
