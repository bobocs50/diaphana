import { describe, expect, it } from "vitest";
import { ligamentAxis, planImplants, type Vec3 } from "./implants";

/** A slanted band of vertices from `tibial` up to `femoral`, `radius` thick: a stand-in for a ligament mesh. */
function band(tibial: Vec3, femoral: Vec3, radius: number, rings = 30, sides = 12): number[] {
  const out: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const c = [0, 1, 2].map((k) => tibial[k] + (femoral[k] - tibial[k]) * t);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * 2 * Math.PI;
      out.push(c[0] + radius * Math.cos(a), c[1], c[2] + radius * Math.sin(a));
    }
  }
  return out;
}
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const TIBIAL: Vec3 = [-0.02, -0.2, 0.12], FEMORAL: Vec3 = [0.08, 0.16, -0.15];

describe("ligamentAxis", () => {
  const axis = ligamentAxis(band(TIBIAL, FEMORAL, 0.03))!;

  it("finds the two ends, the upper one as the thigh bone's", () => {
    expect(axis.femoral[1]).toBeGreaterThan(axis.tibial[1]);
    expect(dist(axis.femoral, FEMORAL)).toBeLessThan(0.06);
    expect(dist(axis.tibial, TIBIAL)).toBeLessThan(0.06);
  });

  it("gives the same line whichever way the vertices are listed", () => {
    const flipped = ligamentAxis(band(FEMORAL, TIBIAL, 0.03))!;
    expect(dist(flipped.femoral, axis.femoral)).toBeLessThan(1e-4);
    expect(dist(flipped.tibial, axis.tibial)).toBeLessThan(1e-4);
  });

  it("measures the length along the ligament and keeps the thickness in proportion", () => {
    expect(axis.length).toBeGreaterThan(0.4);
    expect(axis.length).toBeLessThan(0.55);
    expect(axis.radius).toBeGreaterThanOrEqual(axis.length * 0.06);
    expect(axis.radius).toBeLessThanOrEqual(axis.length * 0.095);
  });

  it("has no line for a mesh with next to no vertices", () => {
    expect(ligamentAxis([0, 0, 0, 1, 1, 1])).toBeNull();
    expect(ligamentAxis(new Array(60).fill(0.5))).toBeNull();
  });
});

describe("planImplants", () => {
  const axis = ligamentAxis(band(TIBIAL, FEMORAL, 0.03))!;
  const plan = planImplants(axis);

  it("starts each tunnel at the ligament's end and runs it on, away from the joint", () => {
    expect(plan.tunnel.femur.from).toEqual(axis.femoral);
    expect(plan.tunnel.tibia.from).toEqual(axis.tibial);
    expect(plan.tunnel.femur.to[1]).toBeGreaterThan(axis.femoral[1]);
    expect(plan.tunnel.tibia.to[1]).toBeLessThan(axis.tibial[1]);
  });

  it("makes a tunnel wider than the graft that goes through it", () => {
    expect(plan.tunnel.femur.radius).toBeGreaterThan(plan.graft.radius);
    expect(plan.tunnel.tibia.radius).toBeGreaterThan(plan.graft.radius);
  });

  it("runs the graft from inside the shin bone's tunnel, through the joint, into the thigh bone's", () => {
    const line = plan.graft.line, first = line[0], last = line[line.length - 1];
    expect(first[1]).toBeLessThan(axis.tibial[1]);
    expect(first[1]).toBeGreaterThan(plan.tunnel.tibia.to[1]);
    expect(last[1]).toBeGreaterThan(axis.femoral[1]);
    expect(last[1]).toBeLessThan(plan.tunnel.femur.to[1]);
    for (let i = 1; i < line.length; i++) expect(line[i][1]).toBeGreaterThan(line[i - 1][1]);
  });

  it("rests each screw inside its tunnel and lays the button on the far end of the thigh bone's", () => {
    for (const bone of ["femur", "tibia"] as const) {
      const t = plan.tunnel[bone], s = plan.screw[bone], long = dist(t.from, t.to);
      for (const end of [s.from, s.to]) expect(dist(end, t.from) + dist(end, t.to)).toBeCloseTo(long, 5);
      expect(s.radius).toBeLessThanOrEqual(t.radius);
    }
    expect(plan.button.at).toEqual(plan.tunnel.femur.to);
    expect(plan.button.radius).toBeGreaterThan(plan.tunnel.femur.radius);
  });

  it("drives the shin bone's screw in from below", () => {
    expect(plan.screw.tibia.from[1]).toBeLessThan(plan.screw.tibia.to[1]);
  });
});
