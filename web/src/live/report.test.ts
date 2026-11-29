import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spineFindings } from "../body3d/spine/entry";
import { phrasesOf } from "./report";

const reportOf = (file: string) => (JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")) as { report: string }).report;
const KNEE = reportOf("../../public/samples/mri/knee-acl-left/case.json");
const SPINE = reportOf("../../public/samples/mri/spine-spider-4/case.json");

describe("phrasesOf", () => {
  it("keeps every word of the report, in order", () => {
    for (const [text, pack] of [[KNEE, "knee"], [SPINE, "body"]] as const) {
      expect(phrasesOf(text, pack).map((p) => p.text).join(" ")).toBe(text);
    }
  });

  it("makes the knee report's finding a phrase to tap, and leaves its heading as text", () => {
    const phrases = phrasesOf(KNEE, "knee");
    expect(phrases.map((p) => p.marks.map((m) => `${m.id}:${m.kind}`))).toEqual([[], ["anterior_cruciate_ligament:damaged"]]);
  });

  it("gives a lumbar level the finding the sample already has for it, and none to a level with nothing graded", () => {
    const phrases = phrasesOf(SPINE, "body");
    const byLevel = Object.fromEntries(phrases.map((p) => [p.text.slice(0, 5), p.marks.map((m) => `${m.id}:${m.kind}`)]));
    const id = (label: string) => spineFindings.find((f) => f.label.startsWith(label))!.id;
    expect(byLevel["L3-L4"]).toEqual([`${id("L3-L4")}:damaged`]);
    expect(byLevel["L4-L5"]).toEqual([`${id("L4-L5")}:important`]);
    expect(byLevel["L5-S1"]).toEqual([`${id("L5-S1")}:important`]);
    expect(byLevel["L2-L3"]).toEqual([]);
    expect(byLevel["L1-L2"]).toEqual([]);
    expect(phrases[0].marks).toEqual([]);
  });

  it("marks nothing a report calls intact, and nothing the pack does not have", () => {
    expect(phrasesOf("The posterior cruciate ligament is intact. The made-up band is torn.", "knee").flatMap((p) => p.marks)).toEqual([]);
    expect(phrasesOf("L9-L10: disc herniation.", "body").flatMap((p) => p.marks)).toEqual([]);
  });

  it("is empty for a case with no written report", () => {
    expect(phrasesOf("", "knee")).toEqual([]);
  });
});
