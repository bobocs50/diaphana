import { describe, expect, it } from "vitest";
import { bodyOpacity, frameMarks, glide, isInner, isLumbarPart, kneeOpacity, type VisibilityInput, swapShares } from "./visibility";

const GROUPS = ["bone", "cartilage", "meniscus", "ligament", "tendon", "muscle", "vessel", "nerve", "fat"];
const at = (over: Partial<VisibilityInput>): VisibilityInput => ({ group: "ligament", base: 1, region: true, marked: false, focused: false, inner: false, hidden: false, kept: false, alone: null, ...over });

describe("kneeOpacity", () => {
  it("shows nothing of the knee pack while no region is on screen", () => {
    expect(kneeOpacity(at({ region: false, marked: true }))).toBe(0);
  });

  it("never takes a switched-on group off the screen because something was marked", () => {
    // The sample visit marks the ACL; every group the user left on must still be drawn.
    for (const group of GROUPS) {
      expect(kneeOpacity(at({ group, focused: true, inner: true }))).toBeGreaterThan(0);
    }
  });

  it("draws a marked structure solid and thins the rest to a faint context around it", () => {
    expect(kneeOpacity(at({ marked: true, focused: true }))).toBe(1);
    expect(kneeOpacity(at({ group: "bone", focused: true }))).toBeLessThan(0.3);
    expect(kneeOpacity(at({ group: "ligament", focused: true }))).toBeLessThan(0.2);
  });

  it("hides a group only when the user switches it off, and still keeps the route's context structures", () => {
    expect(kneeOpacity(at({ hidden: true }))).toBe(0);
    expect(kneeOpacity(at({ group: "bone", hidden: true, kept: true }))).toBeGreaterThan(0);
    expect(kneeOpacity(at({ hidden: true, marked: true }))).toBe(1);
  });

  it("looks into the joint when the problem is inside it", () => {
    expect(kneeOpacity(at({ group: "bone" }))).toBe(0.9);
    expect(kneeOpacity(at({ group: "bone", inner: true }))).toBe(0.28);
    expect(isInner(["anterior_cruciate_ligament"])).toBe(true);
    expect(isInner(["patella"])).toBe(false);
  });

  it("shows one structure alone when it is isolated", () => {
    expect(kneeOpacity(at({ alone: true }))).toBe(1);
    expect(kneeOpacity(at({ alone: false, marked: true }))).toBeLessThan(0.1);
  });
});

describe("glide", () => {
  const body = { at: [0, 0.86, 4.3], look: [0, 0.86, 0] }, knee = { at: [0.2, 0.5, 0.4], look: [0.09, 0.44, 0] };
  const dist = (p: { at: number[]; look: number[] }) => Math.hypot(...p.at.map((v, k) => v - p.look[k]));

  it("starts and ends exactly on the two views", () => {
    expect(glide(body, knee, 0).at).toEqual(body.at);
    const end = glide(body, knee, 1);
    end.at.forEach((v, k) => expect(v).toBeCloseTo(knee.at[k], 6));
    end.look.forEach((v, k) => expect(v).toBeCloseTo(knee.look[k], 6));
  });

  it("closes the distance by equal ratios, so the fly-in does not rush at the end", () => {
    const d = [0, 0.25, 0.5, 0.75, 1].map((e) => dist(glide(body, knee, e)));
    const ratios = d.slice(1).map((v, i) => v / d[i]);
    for (const r of ratios) expect(r).toBeCloseTo(ratios[0], 5);
    expect(d[2]).toBeCloseTo(Math.sqrt(d[0] * d[4]), 5);
  });
});

describe("marks anywhere on the body (D-026)", () => {
  it("draws the marked structure solid, the bones around it see-through and the rest as a ghost", () => {
    expect(bodyOpacity({ base: 1, marked: true, context: false, anyMarked: true })).toBe(1);
    expect(bodyOpacity({ base: 1, marked: false, context: true, anyMarked: true })).toBe(0.4);
    expect(bodyOpacity({ base: 1, marked: false, context: false, anyMarked: true })).toBeLessThan(0.05);
    expect(bodyOpacity({ base: 0.02, marked: false, context: false, anyMarked: true })).toBe(0.02);
  });

  it("keeps the lumbar backdrop faint while marks and surrounding vertebrae stay visible", () => {
    const backdrop = { base: 1, marked: false, context: false, anyMarked: true, lumbar: true };
    expect(bodyOpacity(backdrop)).toBe(0.008);
    expect(bodyOpacity({ ...backdrop, context: true })).toBe(0.4);
    expect(bodyOpacity({ ...backdrop, marked: true })).toBe(1);
  });

  it("frames the marks themselves: a small part fills the view, from its own side of the body", () => {
    const wrist = frameMarks([[0.3, 0.8, -0.02, 0.34, 0.85, 0.02]])!;
    expect(wrist.look[0]).toBeCloseTo(0.32, 6);
    expect(wrist.at[0]).toBeGreaterThan(wrist.look[0]);
    const right = frameMarks([[-0.34, 0.8, -0.02, -0.3, 0.85, 0.02]])!;
    expect(right.at[0]).toBeLessThan(right.look[0]);
    const dist = (p: { at: number[]; look: number[] }) => Math.hypot(...p.at.map((v, k) => v - p.look[k]));
    const shoulder = frameMarks([[0.1, 1.3, -0.1, 0.25, 1.5, 0.1], [0.12, 1.35, -0.05, 0.2, 1.45, 0.05]])!;
    expect(dist(shoulder)).toBeGreaterThan(dist(wrist));
    expect(frameMarks([])).toBeNull();
  });

  it("frames the lumbar context from behind and to the side", () => {
    expect(["third_lumbar_vertebra", "intervertebral_disk_of_fifth_lumbar_vertebra", "sacrum"].every(isLumbarPart)).toBe(true);
    expect(["twelfth_thoracic_vertebra", "left_femur", "lumbar_spine"].some(isLumbarPart)).toBe(false);
    const pose = frameMarks([[-0.03, 1.1, -0.07, 0.03, 1.2, -0.02], [-0.05, 0.85, -0.09, 0.05, 0.95, -0.02]], [0.8, 0.1, -0.6])!;
    expect(pose.look[1]).toBeCloseTo(1.025);
    expect(pose.at[0]).toBeGreaterThan(pose.look[0]);
    expect(pose.at[2]).toBeLessThan(pose.look[2]);
  });
});

describe("swapShares", () => {
  const seen = (s: { light: number; full: number }) => 1 - (1 - s.light) * (1 - s.full);

  it("starts on the light body alone and ends on the full body alone", () => {
    for (const level of [1, 0.4, 0.11, 0]) {
      expect(swapShares(0, level)).toMatchObject({ light: level, full: 0 });
      expect(swapShares(1, level)).toMatchObject({ light: 0, full: level });
    }
  });

  it("keeps what the eye gets at the structure's own level while the full body comes up", () => {
    for (const level of [1, 0.9, 0.5, 0.11, 0.05]) for (let t = 0; t <= 0.6; t += 0.05) expect(seen(swapShares(t, level))).toBeCloseTo(level, 9);
  });

  it("never lets a solid body turn see-through: one of the two is solid at every moment", () => {
    for (let t = 0; t <= 1.0001; t += 0.02) {
      const s = swapShares(t, 1);
      expect(Math.max(s.light, s.full)).toBe(1);
    }
  });

  it("draws the rest of the light body over the full one only once the full one is up", () => {
    expect(swapShares(0.3, 1).lightOnTop).toBe(false);
    expect(swapShares(0.8, 1)).toMatchObject({ full: 1, lightOnTop: true });
    expect(swapShares(0.8, 1).light).toBeCloseTo(0.5, 9);
    expect(swapShares(0.8, 0.11).light).toBe(0);
  });

  it("moves in small steps: no jump from one frame to the next", () => {
    for (const level of [1, 0.5, 0.11]) for (let t = 0; t < 1; t += 0.01) {
      const a = swapShares(t, level), b = swapShares(t + 0.01, level);
      expect(Math.abs(b.full - a.full)).toBeLessThan(0.03);
      if (level === 1 || t < 0.55) expect(Math.abs(b.light - a.light)).toBeLessThan(0.06);
    }
  });
});
