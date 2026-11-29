import { describe, expect, it } from "vitest";
import { Matrix4 } from "three";
import { STUMP_SHRINK, aclWeights, alongLine, blend, hash, recoilStumps, stumpPairs, stumps, stumpsAt } from "./skin";
import type { Vec3 } from "./drag";

const from: Vec3 = [0, 1, 0], to: Vec3 = [0, 0, 0];

describe("alongLine", () => {
  it("is 0 at the first end, 1 at the second, and clamped past them", () => {
    expect([...alongLine([0, 1, 0, 0, 0.5, 0, 0, 0, 0, 0, 2, 0, 0, -1, 0], from, to)]).toEqual([0, 0.5, 1, 0, 1]);
  });
});

describe("blend", () => {
  const rest = new Float32Array([0, 1, 0, 0, 0.5, 0, 0, 0, 0]);
  const normals = new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]);
  const lower = new Matrix4().makeTranslation(0, 0, 1);
  const out = new Float32Array(9), outN = new Float32Array(9);

  it("keeps weight-0 points at rest, moves weight-1 points fully, and blends the middle", () => {
    blend(rest, normals, aclWeights(alongLine(rest, from, to)), lower, out, outN);
    expect([...out]).toEqual([0, 1, 0, 0, 0.5, 0.5, 0, 0, 1]);
    expect([...outN]).toEqual([...normals]);
  });

  it("draws points in towards the line when thinned, leaving the line itself", () => {
    const wide = new Float32Array([1, 1, 0, 1, 0.5, 0, 1, 0, 0]);
    blend(wide, normals, new Float32Array(3), new Matrix4(), out, outN, { from, to, along: alongLine(wide, from, to), factor: 0.5 });
    expect([...out]).toEqual([0.5, 1, 0, 0.5, 0.5, 0, 0.5, 0, 0]);
  });
});

describe("stumps", () => {
  // A thin strip of 10 triangles from one end to the other.
  const tris: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = 1 - i / 10, b = 1 - (i + 1) / 10;
    tris.push(0, a, 0, 0.05, a, 0, 0, b, 0);
  }
  const { thigh, shin } = stumps(new Float32Array(tris), from, to);

  it("splits every triangle into one of the two ends", () => {
    expect(thigh.length + shin.length).toBe(tris.length);
    expect(thigh.length).toBe(shin.length);
  });

  it("draws each end back towards its own bone, leaving a gap at the cut", () => {
    const ys = (a: Float32Array) => [...a].filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys(thigh))).toBeGreaterThan(0.5 + (1 - STUMP_SHRINK) * 0.5 * 0.5);
    expect(Math.max(...ys(shin))).toBeLessThan(0.5 - (1 - STUMP_SHRINK) * 0.5 * 0.5);
    expect(Math.max(...ys(thigh))).toBeCloseTo(1, 2);
  });

  it("is the same on every load", () => {
    expect(stumps(new Float32Array(tris), from, to).thigh).toEqual(thigh);
    expect(hash(3, 1)).toBe(hash(3, 1));
    expect(Math.abs(hash(7, 2))).toBeLessThanOrEqual(1);
  });

  it("interpolates cleanly from just-split (recoil 0) to retracted frayed ends (recoil 1) and supports remnant scaling", () => {
    const pairs = stumpPairs(new Float32Array(tris), from, to);
    const at0 = stumpsAt(new Float32Array(tris), from, to, 0);
    const at1 = stumpsAt(new Float32Array(tris), from, to, 1);
    expect(at0.thigh).toEqual(pairs.thighRest);
    expect(at0.shin).toEqual(pairs.shinRest);
    expect(at1.thigh).toEqual(thigh);
    expect(at1.shin).toEqual(shin);

    const out = new Float32Array(pairs.thigh.length);
    recoilStumps(pairs.thighRest, pairs.thigh, 0.5, out);
    for (let i = 0; i < out.length; i++) {
      expect(out[i]).toBeCloseTo((pairs.thighRest[i] + pairs.thigh[i]) / 2, 5);
    }

    recoilStumps(pairs.thighRest, pairs.thigh, 1, out, 0, from);
    for (let i = 0; i < out.length; i += 3) {
      expect([out[i], out[i + 1], out[i + 2]]).toEqual(from);
    }
  });
});
