import { describe, expect, it } from "vitest";
import kneeDrawing from "../../../samples/knee-labelled.svg?raw";
import { boardFrom } from "./api";
import { DRAW_SECONDS, MAX_STEPS, actionFor, boardOfAnswer, boardOfTopic, partsOnDrawing, sentencesOf, stepParts, stepSeconds } from "./board";
import { SAMPLE_SCRIPT } from "./sample";
import { EMPTY_VISIT, diagnosisOf, findingsOf, sampleAnswer, suggestionsFor, transcriptOf, whatIs, type Asked, type Visit } from "./visit";

const bubbles = SAMPLE_SCRIPT.map((l, id) => ({ id, ...l }));
const said: Visit = { ...EMPTY_VISIT, bubbles, findings: findingsOf(transcriptOf(bubbles)) };
const ACL = "anterior_cruciate_ligament";
const answer = (over: Partial<Asked>): Asked => ({ question: "Will it heal by itself?", head: "Head", body: "One. Two.", askDoctor: false, sample: false, lookAt: [], board: null, sources: [], ...over });

describe("sentences", () => {
  it("keeps each sentence whole, with its closing mark and quote", () => {
    expect(sentencesOf("It is torn. Will it heal?  \"It keeps the shin in place.\" No dot")).toEqual(["It is torn.", "Will it heal?", "\"It keeps the shin in place.\"", "No dot"]);
    expect(sentencesOf("  ")).toEqual([]);
  });
});

describe("the board of an answer", () => {
  it("draws the route's own steps, with the structures each is about", () => {
    const board = boardOfAnswer(answer({ lookAt: [ACL], board: { headline: "Your ACL", steps: [{ text: "It is a band.", partIds: [ACL] }, { text: "It is torn.", partIds: ["tibia", "not_a_part"] }] } }), "k");
    expect(board).toMatchObject({ key: "k", title: "Will it heal by itself?", headline: "Your ACL", source: "answer", askDoctor: false });
    expect(board.steps).toEqual([{ text: "It is a band.", partIds: [ACL] }, { text: "It is torn.", partIds: ["tibia"] }]);
    expect(board.partIds).toEqual([ACL, "tibia"]);
  });

  it("splits the answer into its sentences when the route drew no board, and never writes one of its own", () => {
    const body = "One. Two. Three. Four. Five.";
    const board = boardOfAnswer(answer({ body }), "k");
    expect(board.headline).toBe("Head");
    expect(board.steps.map((s) => s.text)).toEqual(["One.", "Two.", "Three.", "Four. Five."]);
    expect(board.steps).toHaveLength(MAX_STEPS);
    expect(board.steps.map((s) => s.text).join(" ")).toBe(body);
  });

  it("says when the words are a sample: the doctor's own sentences", () => {
    const board = boardOfAnswer(sampleAnswer("What is the ACL?", said), "k");
    expect(board).toMatchObject({ source: "sample", partIds: [ACL], headline: "From your visit" });
    expect(board.steps.map((s) => s.text)).toEqual([`"${SAMPLE_SCRIPT[2].text}"`]);
  });
});

describe("the board of a topic", () => {
  const topic = { key: "t", title: "What the ACL is", said: "It is a band. It keeps the shin bone in place.", partIds: [ACL], from: 8, to: 15 };

  it("draws the summary's restatement, or the doctor's own words when there is no summary", () => {
    expect(boardOfTopic(topic, bubbles.slice(2, 4), "summary", "k")).toMatchObject({ title: "What the ACL is", headline: "What the ACL is", source: "summary", steps: [{ text: "It is a band." }, { text: "It keeps the shin bone in place." }], partIds: [ACL] });
    const own = boardOfTopic(topic, bubbles.slice(2, 4), "doctor", "k");
    expect(own.source).toBe("doctor");
    expect(own.steps.map((s) => s.text)).toEqual(bubbles.slice(2, 4).map((b) => `"${b.text}"`));
  });
});

describe("the route's board", () => {
  it("is read defensively, and is no board with fewer than two usable steps", () => {
    expect(boardFrom({ headline: "H", steps: [{ text: " a  b ", partIds: [ACL, 3] }, { text: "c" }, { text: "" }, null] })).toEqual({ headline: "H", steps: [{ text: "a b", partIds: [ACL] }, { text: "c", partIds: [] }] });
    expect(boardFrom({ headline: "H", steps: [{ text: "only one" }] })).toBeNull();
    expect(boardFrom(undefined)).toBeNull();
  });
});

describe("the knee drawing", () => {
  it("shows the structures a board can circle, under the drawing's own names", () => {
    const parts = partsOnDrawing(kneeDrawing);
    expect(parts.get(ACL)).toEqual(["anterior-cruciate-ligament"]);
    expect(parts.get("femur")).toEqual(["femur"]);
    expect(parts.has("vastus_lateralis_muscle")).toBe(false);
  });
});

describe("where the patient starts", () => {
  it("offers questions built from what the visit marked, and drops one that was asked", () => {
    expect(suggestionsFor(said)).toEqual(["What is the anterior cruciate ligament?", "Will it heal by itself?", "What happens next?"]);
    expect(suggestionsFor({ ...said, asked: [sampleAnswer("What happens next?", said)] })).toEqual(["What is the anterior cruciate ligament?", "Will it heal by itself?"]);
    expect(suggestionsFor({ ...said, findings: [] })).toEqual(["What happens next?"]);
    expect(suggestionsFor(EMPTY_VISIT)).toEqual([]);
  });

  it("asks about a tapped structure by its own name", () => {
    expect(whatIs("Medial meniscus")).toBe("What is the medial meniscus?");
    expect(whatIs("L4-L5 disc")).toBe("What is the L4-L5 disc?");
  });

  it("looks up the problem the doctor named, in the doctor's words, or nothing", () => {
    expect(diagnosisOf(said)).toBe("Anterior cruciate ligament");
    expect(diagnosisOf({ ...said, findings: findingsOf(transcriptOf(bubbles), [{ id: ACL, kind: "damaged", note: "complete tear" }]) })).toBe("Anterior cruciate ligament, complete tear");
    expect(diagnosisOf(EMPTY_VISIT)).toBe("");
  });
});

describe("what the 3D does while a box is told", () => {
  const step = (text: string, partIds: string[] = []) => ({ text, partIds });

  it("plays a movement only when the box's own words call for it", () => {
    expect(actionFor(step("It keeps the shin bone from sliding forward.", [ACL, "tibia"])).motion).toBe("anterior-drawer");
    expect(actionFor(step("Without it the knee can give way when you turn.")).motion).toBe("anterior-drawer");
    expect(actionFor(step("The meniscus is a cushion that takes the load.", ["medial_meniscus"])).motion).toBe("meniscus-load");
    expect(actionFor(step("It takes the load.", ["lateral_meniscus"])).motion).toBe("meniscus-load");
    expect(actionFor(step("The knee bends and straightens here.")).motion).toBe("knee-bend");
    // A structure alone moves nothing, and neither does load without a meniscus.
    expect(actionFor(step("The ACL is a band inside the knee.", [ACL])).motion).toBeNull();
    expect(actionFor(step("The bone takes the load.", ["tibia"])).motion).toBeNull();
  });

  it("shows the damaged structure as it is or as a healthy one looks, by the same words", () => {
    expect(actionFor(step("In your left knee it is completely torn.", [ACL])).compare).toBe("yours");
    expect(actionFor(step("A healthy ligament is one tight band.")).compare).toBe("healthy");
    expect(actionFor(step("Yours is torn; a healthy one is not.")).compare).toBe("yours");
    expect(actionFor(step("The ACL is a band inside the knee.")).compare).toBeNull();
  });

  it("gives a box time to be drawn and read, and a movement time to play", () => {
    expect(stepSeconds(step("Short."), 1.2)).toBeCloseTo(DRAW_SECONDS + 2.4, 6);
    expect(stepSeconds(step("x".repeat(400)), 1.2)).toBeCloseTo(DRAW_SECONDS + 7, 6);
    expect(stepSeconds(step("It keeps the shin bone from sliding forward."), 1.2)).toBeGreaterThan(1.2 + 4.8);
  });

  it("shows a box's own structures, or the board's when the box names none", () => {
    const board = boardOfAnswer(answer({ lookAt: [ACL], board: { headline: "H", steps: [{ text: "One.", partIds: ["tibia"] }, { text: "Two.", partIds: [] }] } }), "k");
    expect(stepParts(board, 0)).toEqual(["tibia"]);
    expect(stepParts(board, 1)).toEqual([ACL, "tibia"]);
  });
});
