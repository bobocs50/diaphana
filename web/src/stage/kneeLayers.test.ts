import { describe, expect, it } from "vitest";
import { KNEE_LOOK, bodyHidden, changed, kneeShown } from "./kneeLayers";

const PACK = [
  { id: "femur", group: "bone" },
  { id: "patella", group: "bone" },
  { id: "anterior_cruciate_ligament", group: "ligament" },
  { id: "popliteus_tendon", group: "tendon" },
  { id: "medial_meniscus", group: "meniscus" },
  { id: "vastus_medialis", group: "muscle" },
  { id: "infrapatellar_fat_pad", group: "fat" },
];

describe("the doctor's switches on the knee", () => {
  it("shows the joint in the one look, muscles and fat out of it", () => {
    expect(kneeShown(KNEE_LOOK, PACK)).toEqual(["femur", "patella", "anterior_cruciate_ligament", "popliteus_tendon", "medial_meniscus"]);
    expect(bodyHidden(KNEE_LOOK)).toEqual([]);
    expect(changed(KNEE_LOOK, 0)).toBe(false);
  });

  it("takes out what is switched off, the kneecap apart from the other bones", () => {
    const layers = { ...KNEE_LOOK, bones: false, muscles: true, leg: false };
    expect(kneeShown(layers, PACK)).toEqual(["patella", "anterior_cruciate_ligament", "popliteus_tendon", "medial_meniscus", "vastus_medialis"]);
    expect(kneeShown({ ...KNEE_LOOK, kneecap: false }, PACK)).not.toContain("patella");
    expect(bodyHidden(layers)).toEqual(["skeletal"]);
    expect(changed(layers, 0)).toBe(true);
    expect(changed(KNEE_LOOK, 0.4)).toBe(true);
  });
});
