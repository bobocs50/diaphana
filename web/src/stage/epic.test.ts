import { describe, expect, it } from "vitest";
import { SHEET, SHEET_TALL, TALL_STAGE, timelineOf, timelinesOf } from "./epic";

describe("the sheet a slide is drawn on", () => {
  it("is wide beside the knee and tall under it, as wide as a phone's screen", () => {
    expect(SHEET.width).toBeGreaterThan(SHEET.height);
    expect(SHEET_TALL.height).toBeGreaterThan(SHEET_TALL.width);
    expect(SHEET_TALL.width).toBe(390);
  });

  it("is the tall one in the same window the style sheets lay the phone's take-home out for", () => {
    expect(TALL_STAGE).toBe("(max-width: 900px) and (orientation: portrait)");
  });
});

describe("when the pieces of a slide are drawn", () => {
  it("draws one box as it always was drawn", () => {
    const [only] = timelinesOf([{ sentence: "The ACL is torn.", arrow: false, circled: true }], "Your visit", true);
    expect(only).toEqual(timelineOf("The ACL is torn.", "Your visit", { intro: true, arrow: false, sketch: true, circled: true }));
  });

  it("draws several boxes one after another: a box begins after the one before it has ended", () => {
    const boxes = [{ sentence: "One sentence here.", arrow: false, circled: true }, { sentence: "A second, longer sentence here.", arrow: true, circled: true }, { sentence: "Third.", arrow: true, circled: false }];
    const all = timelinesOf(boxes, "Your visit", true);
    expect(all).toHaveLength(3);
    for (let i = 1; i < all.length; i++) {
      expect(all[i].arrow!).toBeGreaterThan(all[i - 1].end);
      expect(all[i].frame).toBeGreaterThan(all[i].arrow!);
      expect(all[i].end).toBeGreaterThan(all[i].text + all[i].textFor);
    }
  });

  it("brings the question, the headline and the knee drawing with the first box only", () => {
    const all = timelinesOf([{ sentence: "One.", arrow: false, circled: true }, { sentence: "Two.", arrow: true, circled: true }], "Head", true);
    expect(all[0].tag).not.toBeNull();
    expect(all[0].sketch).not.toBeNull();
    expect(all[1].tag).toBeNull();
    expect(all[1].sketch).toBeNull();
    expect(timelinesOf([{ sentence: "One.", arrow: true, circled: true }], "Head", false)[0].tag).toBeNull();
  });
});
