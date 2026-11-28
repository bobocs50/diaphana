import { describe, expect, it } from "vitest";
import { SAMPLE_SCRIPT } from "./sample";
import { MAX_TOPICS, digestOf, saidAt, segmentsOf, summaryFrom, wordsOf, type Summary } from "./summary";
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

describe("the first message of the chat", () => {
  it("tells the summary as short lists and offers the visit's topics as chips", () => {
    const summary: Summary = { have: ["A partial tear of the ACL.", "In the left knee."], next: ["Physiotherapy."], watch: [], sections: [section(8, [ACL]), section(22)] };
    const digest = digestOf(summary, said);
    expect(digest.source).toBe("summary");
    expect(digest.blocks.map((b) => [b.kicker, b.lines])).toEqual([["What you have", ["A partial tear of the ACL.", "In the left knee."]], ["What happens next", ["Physiotherapy."]]]);
    expect(digest.topics.map((t) => t.title)).toEqual(["Topic 8", "Topic 22"]);
    expect(digest.topics[0]).toMatchObject({ said: "Sentence 8.", partIds: [ACL], from: 8, to: 13 });
  });

  it("never offers more than five topics", () => {
    const summary: Summary = { have: ["h"], next: [], watch: [], sections: [1, 2, 3, 4, 5, 6, 7].map((n) => section(n)) };
    expect(digestOf(summary, said).topics).toHaveLength(MAX_TOPICS);
  });

  it("falls back to the doctor's own sentences, from the first that names a structure, and says it is a sample", () => {
    const digest = digestOf(null, said);
    expect(digest.source).toBe("sample");
    expect(digest.blocks).toEqual([{ key: "said", kicker: "Your doctor said", lines: SAMPLE_SCRIPT.slice(2).map((l) => l.text) }]);
    // Without a summary a topic is a structure the doctor named, under the manifest's own label.
    expect(digest.topics).toEqual([{ key: `part-${ACL}`, title: "Anterior cruciate ligament", said: SAMPLE_SCRIPT[2].text, partIds: [ACL], from: 8, to: 8 }]);
  });

  it("uses the live visit's plain-word facts when there is no summary", () => {
    const digest = digestOf(null, { ...said, facts: [{ head: "A ligament is torn", body: "The ACL holds the shin bone in place." }, { head: "Only a head", body: "" }] });
    expect(digest.source).toBe("facts");
    expect(digest.blocks).toEqual([{ key: "facts", kicker: "In plain words", lines: ["The ACL holds the shin bone in place.", "Only a head"] }]);
  });

  it("keeps the questions the visit did not answer for the doctor, each once", () => {
    const open = sampleAnswer("Do I need surgery?", said);
    const visit = { ...said, asked: [open, sampleAnswer("What is the ACL?", said), open] };
    expect(digestOf(null, visit).forDoctor).toEqual(["Do I need surgery?"]);
  });

  it("has nothing to tell for a visit in which nothing was said", () => {
    expect(digestOf(null, EMPTY_VISIT)).toEqual({ source: "sample", blocks: [], topics: [], forDoctor: [] });
  });
});

describe("the doctor's own words of a topic", () => {
  it("are the sentences spoken in its time", () => {
    expect(wordsOf({ from: 8, to: 15, partIds: [] }, bubbles).map((b) => b.at)).toEqual([8, 15]);
    expect(wordsOf({ from: 22, to: null, partIds: [] }, bubbles).map((b) => b.text)).toEqual(["The menisci look fine."]);
  });

  it("are the sentences that name its structures when the server had no times", () => {
    expect(wordsOf({ from: null, to: null, partIds: [ACL] }, bubbles).map((b) => b.at)).toEqual([8]);
    expect(wordsOf({ from: null, to: null, partIds: [] }, bubbles)).toEqual([]);
  });
});

describe("times", () => {
  it("says when a topic was spoken, or nothing when the server had no times", () => {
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
