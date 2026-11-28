import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ATLAS, KNEE_IDS, kneeGroups, partOf, regionFor } from "../body3d/atlas";
import { parseRouteFindings } from "./api";
import { PHRASE_RATE, PhraseCutter, resample } from "./phrases";
import { parseMriCase, parseMriRead, sampleRead, shortCredit } from "./mri";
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
    expect(findings).toEqual([{ id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "damaged", note: "" }]);
  });

  it("gives the transcript route the last word: its note, its kind, and structures the rules missed", () => {
    const route = [
      { id: "anterior_cruciate_ligament", kind: "damaged" as const, note: "completely torn" },
      { id: "patella", kind: "important" as const, note: "" },
      { id: "not_in_the_manifest", kind: "damaged" as const, note: "made up" },
    ];
    expect(findingsOf(transcript, route)).toEqual([
      { id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "damaged", note: "completely torn" },
      { id: "patella", label: "Patella", kind: "important", note: "" },
    ]);
  });

  it("reads the route's answer defensively", () => {
    const r = parseRouteFindings({ marks: [{ id: "patella", kind: "nonsense", note: 3 }, { label: "no id" }], facts: [{ head: "", body: "x" }, { head: "A", body: "b" }], context: ["femur", 4], source: "sample" });
    expect(r).toEqual({ marks: [{ id: "patella", kind: "damaged", note: "" }], facts: [{ head: "A", body: "b" }], context: ["femur"], source: "sample" });
    expect(parseRouteFindings(null)).toEqual({ marks: [], facts: [], context: [], source: "" });
  });

  it("answers only with the doctor's own sentences, and sends the rest to the next visit", () => {
    const acl = sampleAnswer("What is the ACL?", said);
    expect(acl).toMatchObject({ askDoctor: false, sample: true, lookAt: ["anterior_cruciate_ligament"] });
    expect(acl.body).toContain("anterior cruciate ligament");
    const kneecap = sampleAnswer("What is the kneecap?", said);
    expect(kneecap).toMatchObject({ askDoctor: true, sample: true, lookAt: ["patella"] });
  });

  it("writes a report from what was said, with the open questions at the end", () => {
    const visit: Visit = { ...said, findings: findingsOf(transcript, [{ id: "anterior_cruciate_ligament", kind: "damaged", note: "complete tear" }]), asked: [sampleAnswer("Do I need surgery?", said)] };
    const text = reportText(SAMPLE_PATIENT, visit, "28 Nov 2026");
    expect(text).toContain("SAMPLE DATA");
    expect(text).toContain("- Anterior cruciate ligament (the problem): complete tear");
    expect(text).toContain("0:08  Your left knee has a complete tear");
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

  it("opens the knee on the profile only once the patient's MRI has been read", () => {
    expect(regionOpen("profile", false, true)).toBe(true);
    expect(regionOpen("profile", false, false)).toBe(false);
    expect(regionOpen("menu", false, true)).toBe(false);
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

describe("cutting the voice into phrases", () => {
  const block = (level: number, rate = PHRASE_RATE) => new Float32Array(Math.round(rate * 0.1)).fill(level);
  const feed = (cutter: PhraseCutter, level: number, seconds: number, rate = PHRASE_RATE) => {
    let out: Int16Array | null = null;
    for (let i = 0; i < Math.round(seconds * 10); i++) out = cutter.push(block(level, rate)) ?? out;
    return out;
  };

  it("hears nothing in silence", () => {
    const cutter = new PhraseCutter(PHRASE_RATE);
    expect(feed(cutter, 0.001, 3)).toBeNull();
    expect(cutter.flush()).toBeNull();
  });

  it("ends a phrase at a pause and hands it over as 16-bit samples", () => {
    const cutter = new PhraseCutter(PHRASE_RATE);
    expect(feed(cutter, 0.2, 2)).toBeNull();
    const phrase = feed(cutter, 0.001, 1);
    expect(phrase).toBeInstanceOf(Int16Array);
    expect(phrase!.length / PHRASE_RATE).toBeGreaterThan(2);
    expect(phrase!.length / PHRASE_RATE).toBeLessThan(15);
    expect(Math.max(...phrase!.subarray(PHRASE_RATE, PHRASE_RATE + 100))).toBeGreaterThan(6000);
  });

  it("sends a long phrase on before the route's 15 s limit", () => {
    const cutter = new PhraseCutter(PHRASE_RATE);
    const phrase = feed(cutter, 0.2, 11);
    expect(phrase).not.toBeNull();
    expect(phrase!.length / PHRASE_RATE).toBeLessThanOrEqual(15);
  });

  it("gives the last words when listening stops mid-sentence", () => {
    const cutter = new PhraseCutter(PHRASE_RATE);
    feed(cutter, 0.2, 1);
    expect(cutter.flush()!.length).toBeGreaterThan(PHRASE_RATE * 0.9);
  });

  it("brings another sample rate to 24 kHz", () => {
    const cutter = new PhraseCutter(48000);
    feed(cutter, 0.2, 1, 48000);
    const phrase = cutter.flush()!;
    expect(phrase.length / PHRASE_RATE).toBeGreaterThan(0.9);
    expect(phrase.length / PHRASE_RATE).toBeLessThan(1.6);
    expect(resample(new Int16Array([0, 100, 200, 300]), 48000, 24000)).toEqual(new Int16Array([0, 200]));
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
    expect(read.findings).toEqual([{ id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "damaged", note: "" }]);
  });

  it("reads the intake route's answer defensively, knee only", () => {
    const read = parseMriRead({ region: "left-knee", pack: "knee", findings: [{ id: "anterior_cruciate_ligament", kind: "damaged", note: "rupture" }, { id: "made_up", kind: "damaged" }, { id: "patella", kind: "noted" }], context: ["femur", 3, "nope"], source: "gemini" });
    expect(read).toEqual({
      region: "left-knee",
      findings: [
        { id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "damaged", note: "rupture" },
        { id: "patella", label: "Patella", kind: "important", note: "" },
      ],
      context: ["femur"],
      source: "gemini",
    });
    expect(parseMriRead({ region: "lumbar-spine", pack: "body", findings: [] })).toBeNull();
    expect(parseMriRead({ region: null, pack: null })).toBeNull();
    expect(parseMriRead(null)).toBeNull();
  });
});
