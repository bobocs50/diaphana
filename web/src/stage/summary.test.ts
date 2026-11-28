import { describe, expect, it } from "vitest";
import { actionFor, boardOfSample } from "./board";
import { SAMPLE_EXPLANATIONS, SAMPLE_PART_IDS_KNOWN, SAMPLE_QUESTIONS, SAMPLE_SCRIPT, SAMPLE_VISIT, isSampleVisit, sampleExplanation } from "./sample";
import { MAX_TOPICS, digestOf, saidAt, segmentsOf, summaryFrom, wordsOf, type Summary } from "./summary";
import { EMPTY_VISIT, findingsOf, sampleAnswer, sourcesOf, transcriptOf, type Visit } from "./visit";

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
      elsewhere: [],
      sources: [],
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

  it("closes the deck with what was mentioned outside the visit's region, inside the five topics (D-038)", () => {
    const elsewhere = [{ label: "Right humerus", note: "Sore when lifting." }, { label: "Right scapula", note: "Sore when lifting." }, { label: "Left kidney", note: "left kidney" }];
    const few = digestOf({ have: ["h"], next: [], watch: [], sections: [section(8, [ACL])], elsewhere }, said).topics;
    expect(few.map((t) => t.title)).toEqual(["Topic 8", "Also mentioned in your visit"]);
    expect(few[1]).toMatchObject({ said: "Also mentioned in your visit: Right humerus, Right scapula (Sore when lifting); Left kidney.", partIds: [], from: null });
    const full = digestOf({ have: ["h"], next: [], watch: [], sections: [1, 2, 3, 4, 5, 6].map((n) => section(n)), elsewhere }, said).topics;
    expect(full).toHaveLength(MAX_TOPICS);
    expect(full[MAX_TOPICS - 1].key).toBe("elsewhere");
  });

  it("reads the list defensively: an entry without a label is dropped", () => {
    expect(summaryFrom({ have: ["h"], sections: [], elsewhere: [{ label: "Right scapula", note: 7, id: "x" }, { note: "no label" }, null] })?.elsewhere).toEqual([{ label: "Right scapula", note: "" }]);
  });

  it("never offers more than five topics", () => {
    const summary: Summary = { have: ["h"], next: [], watch: [], sections: [1, 2, 3, 4, 5, 6, 7].map((n) => section(n)) };
    expect(digestOf(summary, said).topics).toHaveLength(MAX_TOPICS);
  });

  it("falls back to the doctor's own sentences, from the first that names a structure, and says it is a sample", () => {
    const digest = digestOf(null, said);
    expect(digest.source).toBe("sample");
    expect(digest.blocks).toEqual([{ key: "said", kicker: "Your doctor said", lines: SAMPLE_SCRIPT.slice(2, 6).map((l) => l.text) }]);
    // Without a summary a topic is a structure the doctor named, under the manifest's own label.
    expect(digest.topics).toEqual([{ key: `part-${ACL}`, title: "Anterior cruciate ligament", said: [2, 7, 8].map((i) => SAMPLE_SCRIPT[i].text).join(" "), partIds: [ACL], from: 8, to: 42 }]);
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

describe("the sample visit", () => {
  const digest = digestOf(null, said, SAMPLE_VISIT);

  it("brings its own summary when no model wrote one, and says it is a sample", () => {
    expect(digest.source).toBe("demo");
    expect(digest.blocks.map((b) => b.kicker)).toEqual(["What you have", "What happens next", "What to watch for"]);
    expect(digest.topics.map((t) => t.title)).toEqual(["What the MRI shows", "What the ACL does", "Why the knee gives way", "The menisci"]);
    expect(digest.forDoctor).toEqual(SAMPLE_VISIT.forDoctor);
  });

  it("steps back for the model's summary, and keeps the patient's own open questions after its own", () => {
    const live: Summary = { have: ["h"], next: [], watch: [], sections: [] };
    expect(digestOf(live, said, SAMPLE_VISIT)).toMatchObject({ source: "summary", forDoctor: [] });
    const open = sampleAnswer("How long until I can run again?", said);
    expect(digestOf(null, { ...said, asked: [open] }, SAMPLE_VISIT).forDoctor).toEqual([...SAMPLE_VISIT.forDoctor, "How long until I can run again?"]);
  });

  it("is told in ten sentences, and every topic is a part of it: its time is a sentence's, its structures the knee pack's", () => {
    expect(SAMPLE_SCRIPT.length).toBeGreaterThanOrEqual(8);
    expect(SAMPLE_SCRIPT.length).toBeLessThanOrEqual(12);
    expect(SAMPLE_PART_IDS_KNOWN).toBe(true);
    for (const t of digest.topics) expect(wordsOf(t, bubbles).length, t.title).toBeGreaterThan(0);
  });

  it("is the visit on the stage when nothing else was said: all of the script, a start of it, or nothing", () => {
    expect(isSampleVisit(bubbles)).toBe(true);
    expect(isSampleVisit(bubbles.slice(0, 4))).toBe(true);
    expect(isSampleVisit([])).toBe(true);
    expect(isSampleVisit([{ text: "My shoulder hurts." }])).toBe(false);
    expect(isSampleVisit([bubbles[1]])).toBe(false);
  });

  it("has an explanation ready for its own questions, and for the same asked in other words", () => {
    for (const q of SAMPLE_QUESTIONS) expect(sampleExplanation(q)?.question, q).toBe(q);
    expect(sampleExplanation("what is the acl?")?.headline).toBe("Your ACL");
    expect(sampleExplanation("What is the anterior cruciate ligament?")?.headline).toBe("Your ACL");
    expect(sampleExplanation("What is the medial meniscus?")?.headline).toBe("Your menisci");
    expect(sampleExplanation("Why is my knee unstable?")?.headline).toBe("Why the knee gives way");
    // What the visit left open is not explained: it goes to the doctor.
    expect(sampleExplanation("Will it heal by itself?")).toBeNull();
    expect(sampleExplanation("Do I need surgery?")).toBeNull();
  });

  it("draws each explanation in two to four boxes of one short sentence, and moves the knee where its words say so", () => {
    for (const e of SAMPLE_EXPLANATIONS) {
      const board = boardOfSample(e, "k");
      expect(board.source).toBe("demo");
      expect(board.steps.length, e.question).toBeGreaterThanOrEqual(2);
      expect(board.steps.length, e.question).toBeLessThanOrEqual(4);
      for (const s of board.steps) expect(s.text.length, s.text).toBeLessThanOrEqual(160);
    }
    const giveWay = boardOfSample(sampleExplanation("Why does my knee give way?")!, "k");
    expect(giveWay.steps.map((s) => actionFor(s))).toEqual([{ motion: "anterior-drawer", compare: null }, { motion: null, compare: "yours" }, { motion: "anterior-drawer", compare: null }]);
  });
});

describe("the doctor's own words of a topic", () => {
  it("are the sentences spoken in its time", () => {
    expect(wordsOf({ from: 8, to: 14, partIds: [] }, bubbles).map((b) => b.at)).toEqual([8, 14]);
    expect(wordsOf({ from: 38, to: null, partIds: [] }, bubbles).map((b) => b.text)).toEqual(["The treatment is an ACL reconstruction."]);
  });

  it("are the sentences that name its structures when the server had no times", () => {
    expect(wordsOf({ from: null, to: null, partIds: [ACL] }, bubbles).map((b) => b.at)).toEqual([8, 38, 42]);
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

describe("the pages a visit was checked against", () => {
  it("come with the summary: their title, address and whose page it is", () => {
    const summary = summaryFrom({ have: ["A torn ACL."], sources: [{ title: "ACL injuries", url: "https://orthoinfo.aaos.org/acl", publisher: "AAOS OrthoInfo" }] });
    expect(summary?.sources).toEqual([{ title: "ACL injuries", url: "https://orthoinfo.aaos.org/acl", publisher: "AAOS OrthoInfo", sample: false }]);
    expect(summaryFrom({ have: ["A torn ACL."] })?.sources).toEqual([]);
  });

  it("are read defensively: only http(s) addresses, a stand-in list keeps its mark, a missing title is the address", () => {
    expect(sourcesOf([{ title: "x", url: "javascript:alert(1)" }, { url: "https://a.example/p", sample: true }, "nonsense", null])).toEqual([{ title: "https://a.example/p", url: "https://a.example/p", sample: true }]);
    expect(sourcesOf(undefined)).toEqual([]);
  });
});
