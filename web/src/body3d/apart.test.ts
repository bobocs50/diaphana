import { describe, expect, it } from "vitest";
import { openJoint, pullApart, type ApartPiece } from "./apart";
import { jointSide } from "./motions";

const box = (id: string, group: string, x: number, y: number, z: number, s = 0.02): ApartPiece => ({ id, group, min: [x - s, y - s, z - s], max: [x + s, y + s, z + s] });
const knee = [box("femur", "bone", 0.08, 0.5, 0, 0.05), box("tibia", "bone", 0.08, 0.38, 0, 0.05), box("acl", "ligament", 0.08, 0.44, 0), box("pcl", "ligament", 0.085, 0.44, -0.01), box("meniscus", "meniscus", 0.07, 0.43, 0)];
const focus = [0.08, 0.44, 0];

describe("pullApart", () => {
  it("leaves the assembled region where it is", () => {
    for (const d of pullApart(knee, focus, 0.11, 0).offsets.values()) expect(d.map(Math.abs)).toEqual([0, 0, 0]);
  });

  it("first moves the structures of a group out together", () => {
    const { offsets } = pullApart(knee, focus, 0.11, 0.3);
    expect(offsets.get("femur")![0]).toBeCloseTo(offsets.get("tibia")![0], 9);
    expect(offsets.get("acl")![0]).not.toBeCloseTo(offsets.get("femur")![0], 3);
    expect(offsets.get("femur")![1]).toBeGreaterThan(0);
    expect(offsets.get("tibia")![1]).toBeLessThan(0);
  });

  it("ends with every structure on its own place of one flat sheet, none on another", () => {
    const { offsets, width, height } = pullApart(knee, focus, 0.11, 1);
    const at = knee.map((p) => ({ x: (p.min[0] + p.max[0]) / 2 + offsets.get(p.id)![0], y: (p.min[1] + p.max[1]) / 2 + offsets.get(p.id)![1], z: (p.min[2] + p.max[2]) / 2 + offsets.get(p.id)![2], w: p.max[0] - p.min[0], h: p.max[1] - p.min[1] }));
    for (const p of at) expect(p.z).toBeCloseTo(focus[2], 9);
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const apart = Math.abs(at[i].x - at[j].x) >= (at[i].w + at[j].w) / 2 - 1e-9 || Math.abs(at[i].y - at[j].y) >= (at[i].h + at[j].h) / 2 - 1e-9;
      expect(apart).toBe(true);
    }
    for (const p of at) {
      expect(Math.abs(p.x - focus[0])).toBeLessThanOrEqual(width / 2);
      expect(Math.abs(p.y - focus[1])).toBeLessThanOrEqual(height / 2);
    }
  });

  it("moves without a jump where the two steps meet", () => {
    const a = pullApart(knee, focus, 0.11, 0.45).offsets, b = pullApart(knee, focus, 0.11, 0.4501).offsets;
    for (const p of knee) for (let k = 0; k < 3; k++) expect(b.get(p.id)![k]).toBeCloseTo(a.get(p.id)![k], 3);
  });
});

describe("openJoint", () => {
  const joint = [box("femur", "bone", 0.08, 0.5, 0, 0.05), box("femoral_cartilage", "cartilage", 0.08, 0.46, 0), box("tibia", "bone", 0.08, 0.38, 0, 0.05), box("medial_tibial_cartilage", "cartilage", 0.07, 0.42, 0), box("patella", "bone", 0.08, 0.46, 0.05), box("anterior_cruciate_ligament", "ligament", 0.08, 0.44, 0), box("medial_meniscus", "meniscus", 0.07, 0.43, 0), box("tibial_collateral_ligament", "ligament", 0.04, 0.44, 0), box("fibular_collateral_ligament", "ligament", 0.12, 0.44, 0)];
  const at = (amount: number) => openJoint(joint, focus, 0.11, amount, jointSide).offsets;

  it("leaves the assembled joint where it is", () => {
    for (const d of at(0).values()) expect(d.map(Math.abs)).toEqual([0, 0, 0]);
  });

  it("lifts the thigh bone, lowers the shin bone and brings the kneecap out to the front", () => {
    const o = at(1);
    expect(o.get("femur")![1]).toBeGreaterThan(0.05);
    expect(o.get("tibia")![1]).toBeLessThan(-0.05);
    expect(o.get("femur")!.slice(0, 1).concat(o.get("femur")![2])).toEqual([0, 0]);
    expect(o.get("patella")![2]).toBeGreaterThan(0.05);
  });

  it("keeps the menisci and the ligaments inside the joint where they are, between the bones", () => {
    const o = at(1);
    expect(o.get("anterior_cruciate_ligament")).toEqual([0, 0, 0]);
    expect(o.get("medial_meniscus")).toEqual([0, 0, 0]);
  });

  it("lifts a bone's cartilage off it, and steps the side bands out to their own sides", () => {
    const o = at(1);
    expect(o.get("femoral_cartilage")![1]).toBeGreaterThan(0);
    expect(o.get("femoral_cartilage")![1]).toBeLessThan(o.get("femur")![1]);
    expect(o.get("medial_tibial_cartilage")![1]).toBeGreaterThan(o.get("tibia")![1]);
    expect(o.get("tibial_collateral_ligament")![0]).toBeLessThan(0);
    expect(o.get("fibular_collateral_ligament")![0]).toBeGreaterThan(0);
  });

  it("opens in proportion to the amount", () => {
    expect(at(0.5).get("femur")![1]).toBeCloseTo(at(1).get("femur")![1] / 2, 9);
  });
});
