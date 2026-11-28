import { describe, expect, it } from "vitest";
import { CAPTION_LINES, CAPTION_OPACITY, captionLines } from "./captions";

const line = (id: number, text = `sentence ${id}`) => ({ id, at: id * 4, text });

describe("captionLines", () => {
  it("shows nothing before the first sentence", () => {
    expect(captionLines([])).toEqual([]);
  });

  it("shows the sentence being said last, with the ones before it above, oldest first", () => {
    const got = captionLines([line(1), line(2), line(3), line(4), line(5)]);
    expect(got.map((c) => [c.bubble.id, c.age])).toEqual([[3, 2], [4, 1], [5, 0]]);
  });

  it("never shows more than the current sentence and the two before it", () => {
    expect(CAPTION_LINES).toBe(3);
    expect(captionLines(Array.from({ length: 40 }, (_, i) => line(i)))).toHaveLength(3);
    expect(captionLines([line(1), line(2)]).map((c) => c.age)).toEqual([1, 0]);
  });

  it("has a strength for every age it can show, each fainter than the one after it", () => {
    expect(CAPTION_OPACITY).toHaveLength(CAPTION_LINES);
    expect(CAPTION_OPACITY[0]).toBe(1);
    expect(CAPTION_OPACITY[1]).toBeLessThan(CAPTION_OPACITY[0]);
    expect(CAPTION_OPACITY[2]).toBeLessThan(CAPTION_OPACITY[1]);
  });

  it("leaves out a sentence with no words", () => {
    expect(captionLines([line(1), line(2, "  "), line(3)]).map((c) => c.bubble.id)).toEqual([1, 3]);
  });
});
