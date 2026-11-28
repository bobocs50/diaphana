import { describe, expect, it } from "vitest";
import type { Explainer } from "./board";
import { MAX_SPOKEN, narrationOf, speechCache } from "./narration";

const explainer = (texts: string[]): Explainer => ({ key: "k", title: "", headline: "", steps: texts.map((text) => ({ text, partIds: [] })), partIds: [], source: "doctor", askDoctor: false });

describe("what the voice says for a slide", () => {
  it("is the sentences of the boxes the slide tells, in their order, and nothing else", () => {
    const e = explainer(["One.", " Two. ", "Three."]);
    expect(narrationOf(e, 0, 0)).toBe("One.");
    expect(narrationOf(e, 0, 1)).toBe("One. Two.");
    expect(narrationOf(e, 2, 2)).toBe("Three.");
  });

  it("is never longer than the server reads in one go", () => {
    expect(narrationOf(explainer(["x".repeat(MAX_SPOKEN + 200)]), 0, 0)).toHaveLength(MAX_SPOKEN);
  });
});

describe("the audio of a slide", () => {
  it("is asked for once and read again from what was fetched", async () => {
    const asked: string[] = [];
    const speech = speechCache(async (text) => { asked.push(text); return new Blob([text]); });
    const first = await speech("One.");
    expect(await speech("One.")).toBe(first);
    await speech("Two.");
    expect(asked).toEqual(["One.", "Two."]);
  });

  it("stays silent when the server cannot read, and does not ask again", async () => {
    let calls = 0;
    const speech = speechCache(async () => { calls++; throw new Error("down"); });
    expect(await speech("One.")).toBeNull();
    expect(await speech("One.")).toBeNull();
    expect(calls).toBe(1);
    expect(await speechCache(async () => null)("One.")).toBeNull();
  });

  it("has nothing to fetch for an empty text", async () => {
    let calls = 0;
    expect(await speechCache(async () => { calls++; return new Blob(); })("  ")).toBeNull();
    expect(calls).toBe(0);
  });
});
