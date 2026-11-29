import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ATLAS, KNEE_IDS, kneeGroups, partOf, regionFor } from "../body3d/atlas";
import { parseRouteFindings } from "./api";
import { parseMriCase, parseMriRead, parsePreRead, sampleRead, shortCredit } from "./mri";
import { INITIAL, menuCounter, reduce, regionOpen, type StageAction } from "./machine";
import { SAMPLE_PATIENT, SAMPLE_SCRIPT, SAMPLE_VISIT_CODE, SAMPLES, SPINE_PATIENT } from "./sample";
import { EMPTY_VISIT, clock, codeDigits, codeOpens, findingsOf, mergeFindings, sampleAnswer, samplePlan, transcriptOf, type Visit } from "./visit";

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
      { id: "anterior_cruciate_ligament", kind: "damaged" as const, note: "completely torn" },
      { id: "patella", kind: "important" as const, note: "" },
      { id: "not_in_the_manifest", kind: "damaged" as const, note: "made up" },
    ];
    expect(findingsOf(transcript, route)).toEqual([
      { id: "anterior_cruciate_ligament", pack: "knee", label: "Anterior cruciate ligament", kind: "damaged", note: "completely torn" },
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
    const r = parseRouteFindings({ marks: [{ id: "patella", kind: "nonsense", note: 3 }, { label: "no id" }], facts: [{ head: "", body: "x" }, { head: "A", body: "b" }], context: ["femur", 4], source: "sample" });
    expect(r).toEqual({ region: "", pack: "", marks: [{ id: "patella", kind: "damaged", note: "" }], facts: [{ head: "A", body: "b" }], context: ["femur"], source: "sample", cause: null, treatment: null, topic: null });
    expect(parseRouteFindings(null)).toEqual({ region: "", pack: "", marks: [], facts: [], context: [], source: "", cause: null, treatment: null, topic: null });
    expect(parseRouteFindings({ cause: { chapter: "how-it-happened", trigger: "turning", text: "Sample: I twisted it." } }).cause).toEqual({ trigger: "turning", text: "Sample: I twisted it." });
    expect(parseRouteFindings({ cause: { trigger: 4, text: "" } }).cause).toBeNull();
    expect(parseRouteFindings({ treatment: { kind: "surgery", graft: "hamstring", text: "Sample: a new ligament." } }).treatment).toEqual({ kind: "surgery", graft: "hamstring", text: "Sample: a new ligament." });
    expect(parseRouteFindings({ treatment: { kind: "surgery", graft: "quadriceps", text: "Sample: a new ligament." } }).treatment?.graft).toBeNull();
    expect(parseRouteFindings({ treatment: { kind: "magic", text: "Sample." } }).treatment).toBeNull();
    expect(parseRouteFindings({ treatment: { kind: "surgery", text: "" } }).treatment).toBeNull();
    expect(parseRouteFindings({ topic: "treatment" }).topic).toBe("treatment");
    expect(parseRouteFindings({ topic: "other" }).topic).toBeNull();
    expect(parseRouteFindings({ region: "body", pack: "body", marks: [{ id: "left_scapula", kind: "important" }] })).toMatchObject({ region: "body", pack: "body", marks: [{ id: "left_scapula", kind: "important", note: "" }] });
  });

  it("plays the sample visit through once: every sentence one time, in order, then an end", () => {
    const plan = samplePlan(SAMPLE_SCRIPT, 0.55);
    expect(plan.lines.map((l) => l.text)).toEqual(SAMPLE_SCRIPT.map((l) => l.text));
    const times = plan.lines.map((l) => l.afterMs);
    expect(times).toEqual([...times].sort((x, y) => x - y));
    expect(new Set(times).size).toBe(times.length);
    expect(plan.endMs).toBeGreaterThan(times[times.length - 1]);
    expect(samplePlan([], 1)).toEqual({ lines: [], endMs: 3000 });
  });

  it("answers only with the doctor's own sentences, and sends the rest to the next visit", () => {
    const acl = sampleAnswer("What is the ACL?", said);
    expect(acl).toMatchObject({ askDoctor: false, sample: true, lookAt: ["anterior_cruciate_ligament"] });
    expect(acl.body).toContain("anterior cruciate ligament");
    const kneecap = sampleAnswer("What is the kneecap?", said);
    expect(kneecap).toMatchObject({ askDoctor: true, sample: true, lookAt: ["patella"] });
  });

  it("tells the time of a sentence as minutes and seconds", () => {
    expect(clock(75)).toBe("1:15");
  });
});

describe("the stage", () => {
  const run = (actions: StageAction[]) => actions.reduce(reduce, INITIAL);

  it("walks menu, profile, live visit, the hand-over, report, and back, with no drawing step (D-030)", () => {
    expect(run([{ type: "menu.take", row: "patient" }])).toMatchObject({ phase: "menu", menuRow: "case" });
    const profile = run([{ type: "menu.take", row: "demo" }]);
    expect(profile.phase).toBe("profile");
    const live = reduce(profile, { type: "next" });
    expect(live.phase).toBe("live");
    expect(reduce(live, { type: "prev" }).phase).toBe("profile");
    const open = run([{ type: "menu.take", row: "demo" }, { type: "next" }, { type: "next" }]);
    expect(open.phase).toBe("open");
    expect(reduce(open, { type: "prev" }).phase).toBe("live");
    expect(regionOpen("open", false)).toBe(false);
    const report = reduce(open, { type: "next" });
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

  it("starts the visit from what the MRI names and lets the doctor's words have the last say", () => {
    const mri = [{ id: "anterior_cruciate_ligament", pack: "knee" as const, label: "Anterior cruciate ligament", kind: "damaged" as const, note: "" }, { id: "patella", pack: "knee" as const, label: "Patella", kind: "important" as const, note: "" }];
    const said = [{ id: "anterior_cruciate_ligament", pack: "knee" as const, label: "Anterior cruciate ligament", kind: "damaged" as const, note: "partly torn" }];
    expect(mergeFindings(mri, said)).toEqual([mri[1], said[0]]);
    expect(mergeFindings(mri, [])).toEqual(mri);
    expect(mergeFindings([], said)).toEqual(said);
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

  it("opens the visit with its six-digit code and with nothing else", () => {
    expect(SAMPLE_VISIT_CODE).toMatch(/^\d{6}$/);
    expect(codeOpens(SAMPLE_VISIT_CODE, SAMPLE_VISIT_CODE)).toBe(true);
    expect(codeOpens("123 456", "123456")).toBe(true);
    expect(codeOpens("123457", "123456")).toBe(false);
    expect(codeOpens("12345", "123456")).toBe(false);
    expect(codeOpens("", "")).toBe(false);
    expect(codeDigits(" 12a3-45 6789")).toBe("123456");
  });
});


describe("the patient's MRI", () => {
  const caseJson = JSON.parse(readFileSync(path.join(__dirname, "../../public/samples/mri/knee-acl-left/case.json"), "utf8"));

  it("ships the sample scan with its credit, licence and a report marked as sample text", () => {
    const mri = parseMriCase(caseJson, "/samples/mri/knee-acl-left/");
    expect(mri.slices.map((s) => s.src)).toEqual([1, 2, 3, 4].map((n) => `/samples/mri/knee-acl-left/slice-${n}.png`));
    expect(mri.slices[0].plane).toBe("sagittal");
    expect(mri.sample).toBe(true);
    expect(mri.reportNote.startsWith("Sample report text")).toBe(true);
    expect(mri.licence).toBe("CC-BY-4.0");
    expect(mri.credit).toContain("https://doi.org/10.7759/cureus.106046");
    expect(shortCredit(mri.credit)).toBe("Shahare et al.");
    for (const s of mri.slices) expect(existsSync(path.join(__dirname, "../../public", s.src))).toBe(true);
  });

  it("drops slice names that are not plain image files", () => {
    expect(parseMriCase({ images: ["../x.png", "a.png", "b.svg", 3] }, "/m/").slices).toEqual([{ src: "/m/a.png", plane: "" }]);
  });

  it("marks the torn ACL from the sample report's words when no model reads it", () => {
    const read = sampleRead(caseJson.report, "left");
    expect(read).toMatchObject({ region: "left-knee", source: "sample", context: ["femur", "tibia", "fibula", "patella"] });
    expect(read.findings).toEqual([{ id: "anterior_cruciate_ligament", pack: "knee" as const, label: "Anterior cruciate ligament", kind: "damaged", note: "" }]);
  });

  it("reads the intake route's answer defensively", () => {
    const read = parseMriRead({ region: "left-knee", pack: "knee", findings: [{ id: "anterior_cruciate_ligament", kind: "damaged", note: "rupture" }, { id: "made_up", kind: "damaged" }, { id: "patella", kind: "noted" }], context: ["femur", 3, "nope"], source: "gemini" });
    expect(read).toEqual({
      region: "left-knee",
      findings: [
        { id: "anterior_cruciate_ligament", pack: "knee" as const, label: "Anterior cruciate ligament", kind: "damaged", note: "rupture" },
        { id: "patella", pack: "knee" as const, label: "Patella", kind: "important", note: "" },
      ],
      context: ["femur"],
      source: "gemini",
    });
    // A region the stage cannot draw, and a pack that does not go with its region, are still refused.
    expect(parseMriRead({ region: "lumbar-spine", pack: "knee", findings: [] })).toBeNull();
    expect(parseMriRead({ region: null, pack: null })).toBeNull();
    expect(parseMriRead(null)).toBeNull();
  });
});

describe("the second sample case and the AI pre-read (D-027)", () => {
  it("every sample case names a region the routes know and a scan to load", () => {
    expect(SAMPLES.map((c) => c.patient.regionId)).toEqual(["left-knee", "lumbar-spine", "right-knee"]);
    expect(new Set(SAMPLES.map((c) => c.patient.id)).size).toBe(SAMPLES.length);
    for (const c of SAMPLES) {
      expect(c.patient.mriBase).toMatch(/^\/samples\/mri\/[\w-]+\/$/);
      expect(existsSync(path.join(__dirname, "../../public", c.patient.mriBase, "case.json"))).toBe(true);
      expect(c.script.length).toBeGreaterThan(0);
    }
    expect(SPINE_PATIENT.drawing).toBe(false);
    expect(parseMriCase(JSON.parse(readFileSync(path.join(__dirname, "../../public", SPINE_PATIENT.mriBase, "case.json"), "utf8")), SPINE_PATIENT.mriBase).readerSample).toBe("spider-4");
  });

  it("reads a lumbar spine answer of the intake against the body pack, and drops what the pack does not have", () => {
    const read = parseMriRead({ region: "lumbar-spine", pack: "body", source: "gemini", context: ["sacrum", "no_such_part"],
      findings: [{ id: "intervertebral_disk_of_third_lumbar_vertebra", kind: "damaged", note: "L3-L4" }, { id: "anterior_cruciate_ligament", kind: "damaged", note: "" }] })!;
    expect(read.findings.map((f) => [f.id, f.pack, f.kind])).toEqual([["intervertebral_disk_of_third_lumbar_vertebra", "body", "damaged"]]);
    expect(read.context).toEqual(["sacrum"]);
    expect(parseMriRead({ region: "left-shoulder", pack: "body", findings: [] })).toBeNull();
  });

  it("keeps a pre-read apart from findings: marked as one, never without its notice, never with an unknown id", () => {
    const answer = { pack: "body", source: "model", notice: "AI pre-read for the doctor to confirm. Not a diagnosis and not medical advice.", reader: "spine-geometry-v1", context: ["sacrum"],
      preRead: [{ id: "intervertebral_disk_of_third_lumbar_vertebra", rank: 1, flagged: true, note: "look here first" }, { id: "made_up_disc", rank: 2, flagged: true, note: "" }] };
    const pre = parsePreRead(answer)!;
    expect(pre.items.map((p) => [p.id, p.preRead, p.kind, p.rank, p.flagged])).toEqual([["intervertebral_disk_of_third_lumbar_vertebra", true, "important", 1, true]]);
    expect(pre.items[0].label).toBe(partOf("body", "intervertebral_disk_of_third_lumbar_vertebra")?.label);
    expect(parsePreRead({ ...answer, notice: "" })).toBeNull();
    expect(parsePreRead({ ...answer, source: "report" })).toBeNull();
  });

  it("a word of the report or the doctor on the same structure replaces the pre-read", () => {
    const pre = parsePreRead({ pack: "body", source: "model", notice: "x", preRead: [{ id: "intervertebral_disk_of_third_lumbar_vertebra", rank: 1 }] })!;
    const said = [{ id: "intervertebral_disk_of_third_lumbar_vertebra", pack: "body" as const, label: "", kind: "damaged" as const, note: "herniated" }];
    expect(mergeFindings(pre.items, said).map((f) => [f.kind, f.preRead ?? false])).toEqual([["damaged", false]]);
  });

});

