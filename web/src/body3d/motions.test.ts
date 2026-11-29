import { describe, expect, it } from "vitest";
import { MOTIONS, MOTION_LOOPS, jointSide, motionFrame, motionHeld, motionSeconds, type MotionName } from "./motions";

const names = Object.keys(MOTIONS) as MotionName[];
const REST = { bend: 0, slide: 0, press: 0, glow: 0, hush: 0, twist: 0, buckle: 0, clunk: 0 };

describe("jointSide", () => {
  it("moves the shin, the calf bone, their cartilage and the menisci with the lower leg", () => {
    for (const [id, group] of [["tibia", "bone"], ["fibula", "bone"], ["lateral_tibial_cartilage", "cartilage"], ["medial_tibial_cartilage", "cartilage"], ["lateral_meniscus", "meniscus"], ["medial_meniscus", "meniscus"]]) expect(jointSide(id, group)).toBe("lower");
  });

  it("keeps the thigh bone and its cartilage with the thigh", () => {
    expect(jointSide("femur", "bone")).toBe("upper");
    expect(jointSide("femoral_cartilage", "cartilage")).toBe("upper");
  });

  it("treats everything that spans the joint as across it, whatever its name says", () => {
    for (const [id, group] of [["patella", "bone"], ["patellar_cartilage", "cartilage"], ["anterior_cruciate_ligament", "ligament"], ["tibial_collateral_ligament", "ligament"], ["fibular_collateral_ligament", "ligament"], ["biceps_femoris_tendon", "tendon"], ["tibialis_nerve", "nerve"], ["popliteal_artery", "vessel"]]) expect(jointSide(id, group)).toBe("across");
  });
});

describe("motionFrame", () => {
  it("starts and ends at rest, and is at rest between the loops", () => {
    for (const name of names) {
      for (const t of [0, 0.5, 1]) {
        const f = motionFrame(name, t);
        expect(f.bend).toBeCloseTo(0, 9);
        expect(f.slide).toBeCloseTo(0, 9);
        expect(f.press).toBeCloseTo(0, 9);
        expect(f.glow).toBeCloseTo(0, 9);
      }
      expect(motionFrame(name, 0).hush).toBe(0);
      expect(motionFrame(name, 1).hush).toBe(0);
    }
  });

  it("reaches the furthest point once in every loop", () => {
    expect(motionFrame("knee-bend", 0.25).bend).toBeCloseTo(Math.PI / 3, 9);
    expect(motionFrame("knee-bend", 0.75).bend).toBeCloseTo(Math.PI / 3, 9);
    expect(motionFrame("knee-bend", 0.25).twist).toBeCloseTo(0.09, 9);
    // Lachman biomechanics: ~24 deg flexion (0.42 rad) with 10 mm anterior slide and slight inward twist.
    expect(motionFrame("anterior-drawer", 0.25).slide).toBeCloseTo(0.01, 9);
    expect(motionFrame("anterior-drawer", 0.25).bend).toBeCloseTo(0.42, 9);
    expect(motionFrame("anterior-drawer", 0.25).twist).toBeCloseTo(0.06, 9);
    expect(motionFrame("meniscus-load", 0.25)).toMatchObject({ glow: 1 });
    expect(motionFrame("meniscus-load", 0.25).press).toBeGreaterThan(0);
    // Pivot shift: anterior subluxation in Beat 2 and abrupt reduction clunk in Beat 3.
    expect(motionFrame("pivot-shift", 0.22).slide).toBeCloseTo(0.011, 5);
    expect(motionFrame("pivot-shift", 0.3025).clunk).toBeGreaterThan(0.95);
    expect(motionFrame("pivot-shift", 0.34).slide).toBeCloseTo(0, 6);
    expect(MOTION_LOOPS).toBe(2);
  });

  it("moves only what the movement is about", () => {
    expect(motionFrame("knee-bend", 0.25)).toMatchObject({ slide: 0, press: 0, glow: 0, buckle: 0, clunk: 0 });
    // Lachman posture includes ~24 deg flexion and slight internal twist during the anterior pull, with no press/glow/hush/buckle/clunk.
    expect(motionFrame("anterior-drawer", 0.25)).toMatchObject({ press: 0, glow: 0, hush: 0, buckle: 0, clunk: 0 });
    expect(motionFrame("meniscus-load", 0.25)).toMatchObject({ bend: 0, slide: 0, hush: 0, twist: 0, buckle: 0, clunk: 0 });
    expect(motionFrame("pivot-shift", 0.22)).toMatchObject({ press: 0, glow: 0, hush: 0 });
  });

  it("is smooth: no step from one frame to the next (except the intentional pivot-shift reduction clunk)", () => {
    for (const name of names) for (let t = 0; t < 1; t += 0.005) {
      const a = motionFrame(name, t), b = motionFrame(name, t + 0.005);
      expect(Math.abs(b.bend - a.bend)).toBeLessThan(0.04);
      if (name === "pivot-shift") {
        if (a.clunk === 0 && b.clunk === 0) expect(Math.abs(b.slide - a.slide)).toBeLessThan(0.0007);
      } else {
        expect(Math.abs(b.slide - a.slide)).toBeLessThan(0.0005);
      }
      expect(Math.abs(b.hush - a.hush)).toBeLessThan(0.08);
    }
  });

  it("lets what spans the joint step back for the whole bend, not with every loop", () => {
    expect(motionFrame("knee-bend", 0.5).hush).toBe(1);
    expect(motionFrame("knee-bend", 0.3).hush).toBe(1);
  });

  it("shows one still picture of the furthest point for reduced motion, and rest before and after", () => {
    for (const name of names) {
      expect(motionFrame(name, 0.02, true)).toEqual(REST);
      expect(motionFrame(name, 0.98, true)).toEqual(REST);
      expect(motionFrame(name, 0.3, true)).toEqual(motionFrame(name, 0.6, true));
    }
    expect(motionFrame("knee-bend", 0.5, true).bend).toBeCloseTo(Math.PI / 3, 9);
  });

  it("says how long a play takes", () => {
    expect(motionSeconds("knee-bend")).toBeCloseTo(5.6, 9);
  });
});

describe("motionHeld", () => {
  it("is at rest at 0, at the movement's furthest point at 1, and only ever goes on between", () => {
    for (const name of names) {
      expect(motionHeld(name, 0)).toEqual(REST);
      const end = motionHeld(name, 1);
      expect([end.bend, end.slide, end.press]).toEqual([MOTIONS[name].bend, MOTIONS[name].slide, MOTIONS[name].press]);
      let last = 0;
      for (let a = 0; a <= 1; a += 0.05) {
        const f = motionHeld(name, a), now = f.bend + f.slide + f.press;
        expect(now).toBeGreaterThanOrEqual(last);
        last = now;
      }
    }
  });
  it("stays where it is held, outside 0 to 1 too", () => {
    expect(motionHeld("anterior-drawer", 0.5)).toEqual(motionHeld("anterior-drawer", 0.5));
    expect(motionHeld("anterior-drawer", 7).slide).toBe(MOTIONS["anterior-drawer"].slide);
    expect(motionHeld("anterior-drawer", -1)).toEqual(REST);
  });
});
