import { describe, expect, it } from "vitest";
import { ATLAS, FULL_BODY, leftOut, partOf } from "./atlas";

describe("what the body leaves out", () => {
  it("leaves out the reproductive system, and the vessels and the duct that run to the external genitals", () => {
    expect(leftOut({ label: "Prostate", group: "reproductive" })).toBe(true);
    expect(leftOut({ label: "Left testicular artery", group: "arterial" })).toBe(true);
    expect(leftOut({ label: "Deep dorsal vein of penis", group: "venous" })).toBe(true);
    expect(leftOut({ label: "Urethra", group: "urinary" })).toBe(true);
  });

  it("keeps everything else", () => {
    expect(leftOut({ label: "Left femur", group: "skeletal" })).toBe(false);
    expect(leftOut({ label: "Urinary bladder", group: "urinary" })).toBe(false);
    expect(leftOut({ label: "superficial perineal muscle", group: "muscular" })).toBe(false);
  });

  it("lists no left-out structure in the light body", () => {
    expect(ATLAS.body.filter(leftOut)).toEqual([]);
    expect(ATLAS.body.length).toBeGreaterThan(2000);
  });
});

describe("the meshes of the full model", () => {
  it("are the stage's own structure where the light body has it", () => {
    const femur = ATLAS.body.find((p) => p.label === "Left femur")!;
    expect(femur).toBeTruthy();
  });

  it("are left out when the body leaves them out", () => {
    expect(FULL_BODY.named({ id: "FJ3134", name: "Glans penis", system: "reproductive" })).toBeUndefined();
  });

  it("carry the model's own name and system when the light body does not have them, and can be looked up", () => {
    const lens = FULL_BODY.named({ id: "TEST1", name: "Left lens", system: "sensory" })!;
    expect(lens.group).toBe("sensory");
    expect(partOf("body", lens.id)).toMatchObject({ label: "Left lens", group: "sensory", pack: "body" });
    expect(FULL_BODY.named({ id: "TEST1", name: "Left lens", system: "sensory" })!.id).toBe(lens.id);
    expect(FULL_BODY.named({ id: "TEST2", name: "Left lens", system: "sensory" })!.id).not.toBe(lens.id);
  });
});
