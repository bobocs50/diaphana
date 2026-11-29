// Fixed movements of the open knee, for explaining (D-028). The pack is rigid meshes with no joints, so a
// movement moves the lower leg as one group against the thigh, and what crosses the joint is bent between
// the two (kneeDrag/softTissue.ts). They are illustrations: the amounts below
// show what happens, they are not measurements of anyone's knee. The screen carries no label saying so
// (D-031); the docs do (docs/FRONTEND.md 3.2b).

export type MotionName = "knee-bend" | "anterior-drawer" | "meniscus-load" | "pivot-shift";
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
  /** Internal tibial rotation round the shin's long axis, in radians. */
  twist: number;
  /** Valgus angle at the joint line, in radians. */
  buckle: number;
  /** 0-1: brief pulse at the abrupt reduction clunk during pivot shift. */
  clunk: number;
}

interface Motion {
  seconds: number;
  bend: number;
  slide: number;
  press: number;
  twist: number;
  buckle: number;
  glow: boolean;
  hush: boolean;
  fromSide: boolean;
}
/** Each movement goes there and back in `seconds`, and is played LOOPS times. */
export const MOTIONS: Record<MotionName, Motion> = {
  // The knee bends about 60 degrees with subtle screw-home unlocking (~5 degrees internal tibial rotation).
  "knee-bend": { seconds: 2.8, bend: Math.PI / 3, slide: 0, press: 0, twist: 0.09, buckle: 0, glow: false, hush: true, fromSide: true },
  // Lachman posture (~24 degrees flexion) with ~10 mm anterior tibial slide and slight internal twist: what the torn ACL no longer stops.
  "anterior-drawer": { seconds: 2.4, bend: 0.42, slide: 0.01, press: 0, twist: 0.06, buckle: 0, glow: false, hush: false, fromSide: true },
  // The thigh bone presses down on the menisci, which light up under the load.
  "meniscus-load": { seconds: 2.4, bend: 0, slide: 0, press: 0.004, twist: 0, buckle: 0, glow: true, hush: false, fromSide: false },
  // 4-beat clinical Pivot Shift: near-extension valgus + internal rotation + anterior subluxation, flexion to ~28 deg, abrupt reduction clunk, finish to ~38 deg.
  "pivot-shift": { seconds: 3.6, bend: 0.66, slide: 0.011, press: 0, twist: 0.14, buckle: 0.065, glow: false, hush: false, fromSide: true },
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

/** Fast C1 sigmoid snap from 0 at `a` to 1 at `b`, modelling the abrupt ITB reduction clunk. */
function snap(a: number, b: number, x: number, k = 8): number {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const lo = 1 / (1 + Math.exp(k * 0.5));
  const hi = 1 / (1 + Math.exp(-k * 0.5));
  return (1 / (1 + Math.exp(-k * (u - 0.5))) - lo) / (hi - lo);
}

const ZERO_FRAME: MotionFrame = { bend: 0, slide: 0, press: 0, glow: 0, hush: 0, twist: 0, buckle: 0, clunk: 0 };

/**
 * The movement at `t`, 0 to 1 over the whole play. It starts and ends at rest and passes rest between the
 * loops, so it can be played again without a jump. `still` is for reduced motion: no movement, the furthest
 * point of the movement shown as one still picture for the middle of the play.
 */
export function motionFrame(name: MotionName, t: number, still = false): MotionFrame {
  const m = MOTIONS[name], at = Math.min(1, Math.max(0, t));
  if (still) {
    if (at <= 0.1 || at >= 0.9) return { ...ZERO_FRAME };
    if (name === "pivot-shift") {
      return { bend: 0.49, slide: m.slide, press: 0, glow: 0, hush: 0, twist: m.twist, buckle: m.buckle, clunk: 0 };
    }
    return { bend: m.bend, slide: m.slide, press: m.press, glow: m.glow ? 1 : 0, hush: m.hush ? 1 : 0, twist: m.twist, buckle: m.buckle, clunk: 0 };
  }
  const loop = at >= 1 ? 0 : (at * MOTION_LOOPS) % 1;
  // What runs across the joint steps back once for the whole play, not with every loop.
  const whole = smooth(0, 0.12, at) * (1 - smooth(0.88, 1, at));
  if (name === "pivot-shift") {
    if (at >= 1) return { ...ZERO_FRAME };
    // Beat 1 (0..0.28): ~5 deg flexion + valgus + internal rotation + anterior subluxation.
    // Beat 2 (0.28..0.56): flexes smoothly 5->28 deg holding subluxation.
    // Beat 3 (0.56..0.65): abrupt reduction clunk drops slide and twist back to 0.
    // Beat 4 (0.65..1.00): finishes to ~38 deg and returns smoothly to rest.
    const bendUp = smooth(0, 0.24, loop) * 0.08 + smooth(0.28, 0.56, loop) * (0.49 - 0.08) + smooth(0.56, 0.74, loop) * (m.bend - 0.49);
    const bend = bendUp * (1 - smooth(0.74, 1, loop));
    const sublux = smooth(0.02, 0.28, loop) * (1 - snap(0.56, 0.65, loop));
    const buckle = m.buckle * smooth(0.04, 0.26, loop) * (1 - smooth(0.65, 0.92, loop));
    const uClunk = (loop - 0.56) / (0.65 - 0.56);
    const clunk = loop > 0.56 && loop < 0.65 ? Math.sin(Math.PI * uClunk) ** 2 : 0;
    return { bend, slide: m.slide * sublux, press: 0, glow: 0, hush: 0, twist: m.twist * sublux, buckle, clunk };
  }
  if (name === "anterior-drawer") {
    if (at >= 1) return { ...ZERO_FRAME };
    // Lachman posture: flexes into ~24 degrees before the anterior tibial pull peaks at mid-loop.
    const bendAmt = smooth(0, 0.24, loop) * (1 - smooth(0.76, 1, loop));
    const pullAmt = smooth(0.12, 0.5, loop) * (1 - smooth(0.5, 0.88, loop));
    return { bend: m.bend * bendAmt, slide: m.slide * pullAmt, press: 0, glow: 0, hush: 0, twist: m.twist * pullAmt, buckle: 0, clunk: 0 };
  }
  const amount = at >= 1 ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * loop);
  return {
    bend: m.bend * amount,
    slide: m.slide * amount,
    press: m.press * amount,
    glow: m.glow ? amount : 0,
    hush: m.hush ? whole : 0,
    twist: m.twist * amount,
    buckle: m.buckle * amount,
    clunk: 0,
  };
}

/**
 * A movement held by hand: `amount` 0 is rest, 1 its furthest point. No loops and no clock, so a slider can
 * stop it anywhere and it stays there (the take-home; captain, 2026-11-29).
 */
export function motionHeld(name: MotionName, amount: number): MotionFrame {
  const m = MOTIONS[name], a = Math.min(1, Math.max(0, amount));
  if (name === "anterior-drawer") {
    const bendAmt = smooth(0, 0.4, a);
    const pullAmt = smooth(0.2, 1, a);
    return { bend: m.bend * bendAmt, slide: m.slide * pullAmt, press: 0, glow: 0, hush: 0, twist: m.twist * pullAmt, buckle: 0, clunk: 0 };
  }
  return {
    bend: m.bend * a,
    slide: m.slide * a,
    press: m.press * a,
    glow: m.glow ? a : 0,
    hush: m.hush ? smooth(0, 0.25, a) : 0,
    twist: m.twist * a,
    buckle: m.buckle * a,
    clunk: 0,
  };
}
