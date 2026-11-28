import { describe, expect, it } from "vitest";
import { focusPose, type FocusInput } from "./focusPose";

// A knee as regions.json places it: 11 cm round its middle, looked at from the front and a little from outside.
const region = { focus: [0.088, 0.443, -0.015], radius: 0.11 };
const from = [0.33, 0.14, 0.93];
const base: Omit<FocusInput, "box"> = { region, from, farthest: 0.55, tan: Math.tan((30 * Math.PI) / 360), aspect: 1.6, free: 0.6 };
const boxAt = (c: number[], half: number[]) => [c[0] - half[0], c[1] - half[1], c[2] - half[2], c[0] + half[0], c[1] + half[1], c[2] + half[2]];
const dist = (p: { at: number[]; look: number[] }) => Math.hypot(...p.at.map((x, k) => x - p.look[k]));
const dirOf = (p: { at: number[]; look: number[] }) => p.at.map((x, k) => (x - p.look[k]) / dist(p));

describe("the camera on the structures of an answer", () => {
  it("looks at their middle, nearer than the whole region but never so near that the joint is lost", () => {
    const ligament = focusPose({ ...base, box: boxAt(region.focus, [0.01, 0.02, 0.01]) });
    expect(ligament.look).toEqual(region.focus.map((x) => expect.closeTo(x, 6)));
    expect(dist(ligament)).toBeLessThan(base.farthest);
    expect(dist(ligament)).toBeGreaterThanOrEqual(base.farthest * 0.42 - 1e-9);
  });

  it("keeps the region's own view for a structure in its middle", () => {
    const d = dirOf(focusPose({ ...base, box: boxAt(region.focus, [0.01, 0.02, 0.01]) }));
    const len = Math.hypot(...from);
    from.forEach((x, k) => expect(d[k]).toBeCloseTo(x / len, 6));
  });

  it("moves up to a structure above the joint without turning", () => {
    const thigh = focusPose({ ...base, box: boxAt([region.focus[0], region.focus[1] + 0.12, region.focus[2]], [0.03, 0.08, 0.03]) });
    expect(thigh.look[1]).toBeGreaterThan(region.focus[1] + 0.1);
    const d = dirOf(thigh), len = Math.hypot(...from);
    from.forEach((x, k) => expect(d[k]).toBeCloseTo(x / len, 6));
  });

  it("goes round to the side a structure lies on, so one behind the joint is not hidden by it", () => {
    const behind = dirOf(focusPose({ ...base, box: boxAt([region.focus[0], region.focus[1], region.focus[2] - 0.08], [0.02, 0.06, 0.02]) }));
    const middle = dirOf(focusPose({ ...base, box: boxAt(region.focus, [0.01, 0.02, 0.01]) }));
    expect(behind[2]).toBeLessThan(middle[2] - 0.3);
    expect(behind[0]).toBeGreaterThan(middle[0]);
  });

  it("never stands farther off than the region's framing, however big the structures", () => {
    expect(dist(focusPose({ ...base, box: boxAt(region.focus, [0.2, 0.4, 0.2]) }))).toBeCloseTo(base.farthest, 9);
  });

  it("frames structures with no region around them from where the camera already looks", () => {
    const pose = focusPose({ ...base, region: null, farthest: 3, box: boxAt([0.2, 1.4, 0], [0.05, 0.05, 0.05]) });
    const d = dirOf(pose), len = Math.hypot(...from);
    from.forEach((x, k) => expect(d[k]).toBeCloseTo(x / len, 6));
    expect(dist(pose)).toBeGreaterThanOrEqual(0.9 - 1e-9);
  });
});
