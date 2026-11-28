import { describe, expect, it } from "vitest";
import { ATLAS, KNEE_IDS, kneeGroups, partOf, regionFor } from "../body3d/atlas";
import { parseRouteFindings } from "./api";
import { INITIAL, menuCounter, reduce, regionOpen, type StageAction } from "./machine";
import { SAMPLE_PATIENT, SAMPLE_SCRIPT } from "./sample";
import { EMPTY_VISIT, clock, findingsOf, reportText, sampleAnswer, transcriptOf, type Visit } from "./visit";

const said: Visit = { ...EMPTY_VISIT, bubbles: SAMPLE_SCRIPT.map((l, id) => ({ id, ...l })) };
const transcript = transcriptOf(said.bubbles);

describe("the atlas packs", () => {
  it("name the knee's ligaments and menisci, which the whole-body pack lacks", () => {
    expect(KNEE_IDS.has("anterior_cruciate_ligament")).toBe(true);
    expect(partOf("knee", "anterior_cruciate_ligament")?.label).toBe("Anterior cruciate ligament");
    expect(partOf("knee", "medial_meniscus")?.group).toBe("meniscus");
    expect(ATLAS.body.some((p) => p.id === "left_femur")).toBe(true);
    expect(partOf("body", "nothing_like_this")).toBeNull();
  });

  it("say where the patient's knee sits in the body, and which body bones it replaces", () => {
    const region = regionFor(SAMPLE_PATIENT.side, SAMPLE_PATIENT.region)!;
    expect(region.focus[0]).toBeGreaterThan(0);
    expect(region.bodyParts).toEqual(["left_femur", "left_tibia", "left_fibula", "left_patella"]);
    expect(regionFor("left", "elbow")).toBeNull();
  });

  it("group the knee for the show and hide buttons, bones first", () => {
    const groups = kneeGroups();
    expect(groups[0].group).toBe("bone");
    expect(groups.reduce((n, g) => n + g.parts.length, 0)).toBe(ATLAS.knee.length);
  });

});

describe("the visit", () => {
  it("marks the torn ligament as the problem and leaves alone what looks fine", () => {
    const findings = findingsOf(transcript);
    expect(findings).toEqual([{ id: "anterior_cruciate_ligament", pack: "knee", label: "Anterior cruciate ligament", kind: "damaged", note: "" }]);
  });

  it("gives the transcript route the last word: its note, its kind, and structures the rules missed", () => {
    const route = [
      { id: "anterior_cruciate_ligament", kind: "damaged" as const, note: "partly torn" },
      { id: "patella", kind: "important" as const, note: "" },
      { id: "not_in_the_manifest", kind: "damaged" as const, note: "made up" },
    ];
    expect(findingsOf(transcript, route)).toEqual([
      { id: "anterior_cruciate_ligament", pack: "knee", label: "Anterior cruciate ligament", kind: "damaged", note: "partly torn" },
      { id: "patella", pack: "knee", label: "Patella", kind: "important", note: "" },
    ]);
  });

  it("takes a whole-body answer as it is: body structures only, without the knee rules beside them (D-026)", () => {
    const route = [
      { id: "right_supraspinatus", kind: "damaged" as const, note: "sample note" },
      { id: "anterior_cruciate_ligament", kind: "damaged" as const, note: "a knee-pack id in a body answer" },
    ];
    expect(findingsOf(transcript, route, "body")).toEqual([
      { id: "right_supraspinatus", pack: "body", label: "Right supraspinatus", kind: "damaged", note: "sample note" },
    ]);
  });

  it("reads the route's answer defensively", () => {
    const r = parseRouteFindings({ marks: [{ id: "patella", kind: "nonsense", note: 3 }, { label: "no id" }], facts: [{ head: "", body: "x" }, { head: "A", body: "b" }], context: ["femur", 4], pack: "knee", source: "sample" });
    expect(r).toEqual({ marks: [{ id: "patella", kind: "damaged", note: "" }], facts: [{ head: "A", body: "b" }], context: ["femur"], pack: "knee", source: "sample" });
    expect(parseRouteFindings(null)).toEqual({ marks: [], facts: [], context: [], pack: "", source: "" });
  });

  it("answers only with the doctor's own sentences, and sends the rest to the next visit", () => {
    const acl = sampleAnswer("What is the ACL?", said);
    expect(acl).toMatchObject({ askDoctor: false, sample: true, lookAt: ["anterior_cruciate_ligament"] });
    expect(acl.body).toContain("anterior cruciate ligament");
    const kneecap = sampleAnswer("What is the kneecap?", said);
    expect(kneecap).toMatchObject({ askDoctor: true, sample: true, lookAt: ["patella"] });
  });

  it("writes a report from what was said, with the open questions at the end", () => {
    const visit: Visit = { ...said, findings: findingsOf(transcript, [{ id: "anterior_cruciate_ligament", kind: "damaged", note: "partial tear" }]), asked: [sampleAnswer("Do I need surgery?", said)] };
    const text = reportText(SAMPLE_PATIENT, visit, "28 Nov 2026");
    expect(text).toContain("SAMPLE DATA");
    expect(text).toContain("- Anterior cruciate ligament (the problem): partial tear");
    expect(text).toContain("0:08  Your left knee has a partial tear");
    expect(text).toContain("Questions for your next visit\n- Do I need surgery?");
    expect(text).toContain("not medical advice");
    expect(clock(75)).toBe("1:15");
  });
});

describe("the stage", () => {
  const run = (actions: StageAction[]) => actions.reduce(reduce, INITIAL);

  it("walks menu, profile, live visit, report, and back", () => {
    expect(run([{ type: "menu.take", row: "patient" }])).toMatchObject({ phase: "menu", menuRow: "case" });
    const profile = run([{ type: "menu.take", row: "demo" }]);
    expect(profile.phase).toBe("profile");
    expect(reduce(profile, { type: "next" }).phase).toBe("live");
    const report = run([{ type: "menu.take", row: "demo" }, { type: "next" }, { type: "next" }]);
    expect(report.phase).toBe("report");
    expect(reduce(report, { type: "next" })).toEqual(report);
    expect(reduce(report, { type: "prev" }).phase).toBe("live");
    expect(reduce(report, { type: "close" })).toEqual(INITIAL);
    expect(reduce(INITIAL, { type: "next" })).toEqual(INITIAL);
  });

  it("zooms to the case's region as soon as the live visit starts, without waiting for a word", () => {
    expect(regionOpen("live", false)).toBe(true);
    expect(regionOpen("live", true)).toBe(true);
    expect(regionOpen("profile", false)).toBe(false);
    expect(regionOpen("menu", false)).toBe(false);
  });

  it("lets the patient zoom out to the whole body and back in the report", () => {
    expect(regionOpen("report", false)).toBe(true);
    expect(regionOpen("report", true)).toBe(false);
  });

  it("counts the steps of a new visit", () => {
    expect((["patient", "case", "demo"] as const).map(menuCounter)).toEqual(["1 / 2", "2 / 2", "2 / 2"]);
  });

  it("labels its patient as sample", () => {
    expect(SAMPLE_PATIENT.sample).toBe(true);
  });
});
