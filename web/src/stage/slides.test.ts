import { describe, expect, it } from "vitest";
import { SAMPLE_SCRIPT } from "./sample";
import { MAX_SLIDES, deckOf, saidAt, segmentsOf, summaryFrom, type Summary } from "./slides";
import { EMPTY_VISIT, findingsOf, sampleAnswer, transcriptOf, type Visit } from "./visit";

const bubbles = SAMPLE_SCRIPT.map((l, id) => ({ id, ...l }));
const said: Visit = { ...EMPTY_VISIT, bubbles, findings: findingsOf(transcriptOf(bubbles)) };
const ACL = "anterior_cruciate_ligament";
const section = (n: number, partIds: string[] = []) => ({ from: n, to: n + 5, title: `Topic ${n}`, said: `Sentence ${n}.`, partIds });

describe("reading the summary route", () => {
  it("keeps what the contract names and drops the rest", () => {
    const summary = summaryFrom({
      have: ["A partial tear of the ACL.", 7, ""], next: "physio", watch: [],
      sections: [{ from: 8, to: 15, title: "What the ACL is", said: "  It keeps the shin bone   from sliding forward. ", partIds: [ACL, "made_up_bone"] }, { title: "", said: "" }, null],
    });
    expect(summary).toEqual({
      have: ["A partial tear of the ACL."], next: [], watch: [],
      sections: [{ from: 8, to: 15, title: "What the ACL is", said: "It keeps the shin bone from sliding forward.", partIds: [ACL] }],
    });
  });

  it("is null when the answer has nothing in it, so the report falls back", () => {
    expect(summaryFrom({ have: [], next: [], watch: [], sections: [] })).toBeNull();
    expect(summaryFrom({ error: { code: "no_key" } })).toBeNull();
    expect(summaryFrom(null)).toBeNull();
  });
});

describe("the slides of a visit", () => {
  it("turns the summary into one idea per slide: what you have, the topics, what comes next", () => {
    const summary: Summary = { have: ["A partial tear of the ACL.", "In the left knee."], next: ["Physiotherapy."], watch: [], sections: [section(8, [ACL]), section(22)] };
    const deck = deckOf(summary, said);
    expect(deck.source).toBe("summary");
    expect(deck.slides.map((s) => s.kicker)).toEqual(["What you have", "Topic 8", "Topic 22", "What happens next"]);
    expect(deck.slides[0]).toMatchObject({ line: "A partial tear of the ACL.", more: ["In the left knee."], partIds: [ACL] });
    expect(deck.slides[1]).toMatchObject({ line: "Sentence 8.", partIds: [ACL], from: 8, to: 13 });
  });

  it("never runs past five slides, and keeps the topics that can point at a structure", () => {
    const summary: Summary = { have: ["h"], next: ["n"], watch: ["w"], sections: [section(1), section(2, [ACL]), section(3), section(4, ["patella"])] };
    const slides = deckOf(summary, said).slides;
    expect(slides).toHaveLength(MAX_SLIDES);
    expect(slides.map((s) => s.kicker)).toEqual(["What you have", "Topic 2", "Topic 4", "What happens next", "What to watch for"]);
  });

  it("falls back to the doctor's own sentences, from the first that names a structure, and says it is a sample", () => {
    const deck = deckOf(null, said);
    expect(deck.source).toBe("sample");
    expect(deck.slides.map((s) => s.line)).toEqual(SAMPLE_SCRIPT.slice(2).map((l) => l.text));
    expect(deck.slides[0]).toMatchObject({ kicker: "Your doctor said", partIds: [ACL], from: 8 });
    // Every line is a sentence of the transcript: nothing is written for the patient here.
    for (const s of deck.slides) expect(SAMPLE_SCRIPT.some((l) => l.text === s.line)).toBe(true);
  });

  it("uses the live visit's plain-word facts when there is no summary", () => {
    const deck = deckOf(null, { ...said, facts: [{ head: "A ligament is torn", body: "The ACL holds the shin bone in place." }, { head: "Only a head", body: "" }] });
    expect(deck.source).toBe("facts");
    expect(deck.slides.map((s) => [s.kicker, s.line])).toEqual([["A ligament is torn", "The ACL holds the shin bone in place."], ["In plain words", "Only a head"]]);
  });

  it("closes with the questions the visit did not answer", () => {
    const visit = { ...said, asked: [sampleAnswer("Do I need surgery?", said), sampleAnswer("What is the ACL?", said)] };
    const last = deckOf(null, visit).slides.at(-1);
    expect(last).toMatchObject({ kicker: "Questions for your next visit", line: "Do I need surgery?", more: [] });
  });

  it("has no slides for a visit in which nothing was said", () => {
    expect(deckOf(null, EMPTY_VISIT).slides).toEqual([]);
  });
});

describe("times", () => {
  it("says when a slide was spoken, or nothing when the server had no times", () => {
    expect(saidAt({ from: 8, to: 22 })).toBe("0:08 to 0:22");
    expect(saidAt({ from: 8, to: null })).toBe("0:08");
    expect(saidAt({ from: null, to: null })).toBe("");
  });

  it("sends the transcript as timed pieces inside the route's limits", () => {
    expect(segmentsOf(bubbles)).toEqual(SAMPLE_SCRIPT.map((l) => ({ t: l.at, text: l.text })));
    // Times never run backwards, whatever the clock did.
    expect(segmentsOf([{ id: 0, at: 5, text: "a" }, { id: 1, at: 3, text: "b" }])?.map((s) => s.t)).toEqual([5, 5]);
    expect(segmentsOf([])).toBeUndefined();
    expect(segmentsOf(Array.from({ length: 401 }, (_, id) => ({ id, at: id, text: "x" })))).toBeUndefined();
  });
});
