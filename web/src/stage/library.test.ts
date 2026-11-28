import { describe, expect, it, vi } from "vitest";
import spinePack from "../../../server/treatments/spine.json";
import { LIBRARY, entryFor, type LibraryEntry } from "./library";
import { spineBoard, spineBoardMotion, spineMotionFor } from "../body3d/spine/entry";
import { parsePlayed } from "./treatment";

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

  it("includes a native lumbar treatment and bend in the visit and take-home", async () => {
    const disc = "intervertebral_disk_of_third_lumbar_vertebra";
    const entry = entryFor({ region: "lumbar spine", said: "", findings: [disc] })!;
    expect(entry.id).toBe("lumbar-disc-herniation");
    expect(entryFor({ region: "knee", said: "disc herniation", findings: [disc] })).toBeNull();
    const problem = await entry.problem({ trigger: null });
    expect(problem.steps[0].partIds).toEqual([disc]);
    expect(problem.shots).toHaveLength(3);
    expect(problem.steps.map(spineMotionFor)).toEqual(["herniate", null, "bend-with-fragment"]);
    expect(spineBoardMotion(spineBoard().key, 2, null)).toBe("bend-with-fragment");
    const treatment = spinePack.treatments.find((item) => item.id === "lumbar-microdiscectomy")!;
    const wire = { ...treatment, steps: treatment.steps.map((step) => ({
      ...step, claims: step.claims.map((claim) => ({
        ...spinePack.sources[claim.source as keyof typeof spinePack.sources], id: claim.source, quote: claim.quote,
      })),
    })) };
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(wire));
    try {
      // Unnamed, the spine plays no treatment: the operation is never its default (D-028).
      expect(await entry.treatment(null)).toEqual({ choice: null, script: { steps: [], shots: [] } });
      expect(await entry.treatment({ treatment: "acl-reconstruction", variant: "hamstring", heard: null })).toEqual({ choice: null, script: { steps: [], shots: [] } });
      expect(fetch).not.toHaveBeenCalled();
      const { choice, script } = await entry.treatment({ treatment: "lumbar-microdiscectomy", variant: null, heard: null });
      expect(fetch).toHaveBeenCalledWith("/api/treatments?pack=spine&treatment=lumbar-microdiscectomy", expect.anything());
      expect(choice?.treatment).toBe("lumbar-microdiscectomy");
      expect(script.shots.every((shot) => shot.view === "stage")).toBe(true);
      expect(script.steps.map(spineMotionFor)).toEqual(["remove", "bend"]);
      expect(script.steps[0].partIds).toEqual([disc]);
      const played = parsePlayed(wire, "body")!;
      expect(spineBoardMotion(spineBoard(played).key, 1, played)).toBe("bend");
      expect(spineBoardMotion("patient-answer", 1, played)).toBeNull();
    } finally {
      fetch.mockRestore();
    }
  });
});
