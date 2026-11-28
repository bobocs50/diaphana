import { describe, expect, it } from "vitest";
import { glide, isInner, kneeOpacity, type VisibilityInput } from "./visibility";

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
