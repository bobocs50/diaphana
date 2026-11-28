import { describe, expect, it } from "vitest";
import { ATLAS } from "../body3d/atlas";
import { ACL, dragInput, roleOf } from "./kneeScene";

describe("roleOf", () => {
  const role = (id: string) => roleOf(id, ATLAS.knee.find((p) => p.id === id)!.group);

  it("moves the shin, the calf bone, their cartilage and the menisci as the lower leg", () => {
    for (const id of ["tibia", "fibula", "lateral_tibial_cartilage", "medial_tibial_cartilage", "lateral_meniscus", "medial_meniscus"]) expect(role(id)).toBe("lower");
  });

  it("keeps the thigh bone, the kneecap and their cartilage fixed", () => {
    for (const id of ["femur", "femoral_cartilage", "patella", "patellar_cartilage"]) expect(role(id)).toBe("upper");
  });

  it("gives the ACL its own forms and bends the other ligaments along", () => {
    expect(role(ACL)).toBe("acl");
    for (const id of ["posterior_cruciate_ligament", "tibial_collateral_ligament", "fibular_collateral_ligament", "patellar_ligament"]) expect(role(id)).toBe("span");
  });

  it("leaves out what would hide the ACL, and every structure of the pack gets a role", () => {
    for (const id of ["vastus_medialis_muscle", "popliteal_artery", "tibialis_nerve", "infrapatellar_fat_body", "gracilis_tendon", "iliotibial_tract"]) expect(role(id)).toBe("hidden");
    expect(ATLAS.knee).toHaveLength(48);
  });
});

describe("dragInput", () => {
  it("reads a drag along the shin's front as forward, in pack units", () => {
    expect(dragInput({ x: -100, y: 0 }, { x: -1000, y: 0 }, 200)).toEqual({ forward: 0.1, bend: 0 });
    expect(dragInput({ x: 100, y: 0 }, { x: -1000, y: 0 }, 200).forward).toBe(-0.1);
  });

  it("reads an upward drag across it as bending, whichever way the front points on screen", () => {
    expect(dragInput({ x: 0, y: -200 }, { x: -1000, y: 0 }, 200).bend).toBeCloseTo(1, 9);
    expect(dragInput({ x: 0, y: -200 }, { x: 1000, y: 0 }, 200).bend).toBeCloseTo(1, 9);
  });

  it("reads nothing when the front points straight at the camera", () => {
    expect(dragInput({ x: 50, y: 50 }, { x: 0, y: 0 }, 200)).toEqual({ forward: 0, bend: 0 });
  });
});
