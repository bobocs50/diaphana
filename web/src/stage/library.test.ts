import { describe, expect, it } from "vitest";
import { LIBRARY, entryFor, type LibraryEntry } from "./library";

const fracture: LibraryEntry = {
  id: "tibial-shaft-fracture",
  region: "shin",
  owner: "test",
  words: /\b(fracture|broken shin)\b/i,
  parts: ["tibia_shaft"],
  problem: async () => ({ steps: [], shots: [] }),
  treatment: async () => ({ choice: { treatment: "acl-reconstruction", variant: null, heard: null }, script: { steps: [], shots: [] } }),
};

describe("the library of explanations", () => {
  it("has the ACL tear as its first entry, for the knee", () => {
    expect(LIBRARY[0].id).toBe("acl-tear");
    expect(LIBRARY[0].region).toBe("knee");
  });

  it("picks the entry the findings or the doctor's words point to, in the patient's region", () => {
    expect(entryFor({ region: "knee", said: "", findings: ["anterior_cruciate_ligament"] })?.id).toBe("acl-tear");
    expect(entryFor({ region: "knee", said: "Your ACL is torn.", findings: [] })?.id).toBe("acl-tear");
    expect(entryFor({ region: "shin", said: "Your ACL is torn.", findings: [] })).toBeNull();
    expect(entryFor({ region: null, said: "The fracture is in the middle of the bone.", findings: [] }, [...LIBRARY, fracture])?.id).toBe("tibial-shaft-fracture");
  });

  it("picks nothing when nothing points to an entry, so the stage shows its own movement", () => {
    expect(entryFor({ region: "knee", said: "Hello, thanks for coming in.", findings: ["medial_meniscus"] })).toBeNull();
  });

  it("plays the sample lumbar findings and a sourced non-surgical example on the stage", async () => {
    const disc = "intervertebral_disk_of_third_lumbar_vertebra";
    const entry = entryFor({ region: "lumbar spine", said: "", findings: [disc] })!;
    expect(entry.id).toBe("lumbar-disc-herniation");
    expect(entryFor({ region: "knee", said: "disc herniation", findings: [disc] })).toBeNull();
    const problem = await entry.problem({ trigger: null });
    expect(problem.steps[0].partIds).toEqual([disc]);
    expect(problem.shots).toHaveLength(2);
    const { choice, script } = await entry.treatment(null);
    expect(choice.treatment).toBe("lumbar-exercise");
    expect(script.shots.every((shot) => shot.view === "stage")).toBe(true);
    expect(script.steps.every((step) => step.claims[0]?.publisher === "NICE")).toBe(true);
  });
});
