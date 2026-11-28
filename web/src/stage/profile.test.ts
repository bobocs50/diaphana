/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STATUS_COLOR, profileStats, questionsLine, unclearLine } from "./profile";
import { SAMPLE_PATIENT, SAMPLE_TOPICS } from "./sample";

describe("profileStats", () => {
  it("adds the topics up to the sample numbers of docs/FRONTEND.md 3.1", () => {
    const stats = profileStats(SAMPLE_TOPICS);
    expect(`${stats.understood} / ${stats.points}`).toBe("3 / 5");
    expect(stats.questions).toBe(6);
    expect(stats.unclear.map((t) => t.title)).toEqual(["Surgery or physio"]);
  });

  it("is all zero before anything is logged", () => {
    expect(profileStats([])).toEqual({ understood: 0, points: 0, questions: 0, unclear: [] });
  });
});

describe("the sample", () => {
  it("is marked as sample, so the stage labels it", () => {
    expect(SAMPLE_PATIENT.sample).toBe(true);
  });

  it("never claims more understood than was explained", () => {
    for (const t of SAMPLE_TOPICS) expect(t.understood).toBeLessThanOrEqual(t.points);
    expect(SAMPLE_TOPICS.filter((t) => t.status === "not-opened").every((t) => t.understood === 0 && t.questions === 0)).toBe(true);
  });
});

describe("card copy", () => {
  it("counts questions in plain words", () => {
    expect([0, 1, 3].map(questionsLine)).toEqual(["No questions yet", "Asked 1 question", "Asked 3 questions"]);
    expect([0, 1, 2].map(unclearLine)).toEqual(["Nothing to explain again", "1 topic to explain again", "2 topics to explain again"]);
  });
});

describe("status colours", () => {
  it("are the mark tokens the cards use, so a ring and its card never disagree", () => {
    const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
    expect(css).toContain(`--mark-understood: ${STATUS_COLOR.understood};`);
    expect(css).toContain(`--mark-important: ${STATUS_COLOR.unclear};`);
  });
});
