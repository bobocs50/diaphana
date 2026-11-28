import { describe, expect, it } from "vitest";
import { LABEL_ASIDE, LABEL_RISE, spreadLabels, type LabelBox } from "./labels";

/** The label boxes on screen, from the points and the offsets spreadLabels gave. */
const boxes = (points: LabelBox[], rise: number[]) => points.map((p, i) => ({ left: p.x + LABEL_ASIDE, right: p.x + LABEL_ASIDE + p.w, top: p.y + rise[i] - p.h / 2, bottom: p.y + rise[i] + p.h / 2 }));
const overlap = (a: ReturnType<typeof boxes>[number], b: ReturnType<typeof boxes>[number]) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("spreadLabels", () => {
  it("leaves a single label where it belongs", () => {
    expect(spreadLabels([{ x: 500, y: 400, w: 200, h: 46 }])).toEqual([LABEL_RISE]);
  });

  it("moves the labels of marks that lie close together apart, so none covers another", () => {
    const points = [{ x: 600, y: 300, w: 220, h: 46 }, { x: 610, y: 310, w: 200, h: 46 }, { x: 590, y: 322, w: 240, h: 46 }];
    const b = boxes(points, spreadLabels(points));
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) expect(overlap(b[i], b[j])).toBe(false);
  });

  it("always finishes, also with sizes that do not add up exactly and with many marks on one spot", () => {
    const points = Array.from({ length: 12 }, (_, i) => ({ x: 600.1 + (i % 3) * 0.3, y: 300.7 + i * 0.1, w: 213.3, h: 46.1 }));
    const rise = spreadLabels(points);
    const b = boxes(points, rise);
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) expect(overlap(b[i], b[j])).toBe(false);
    expect(spreadLabels([{ x: NaN, y: NaN, w: 0, h: 0 }, { x: 600, y: 300, w: 200, h: 46 }]).length).toBe(2);
  });

  it("does not move labels that are far apart sideways", () => {
    const points = [{ x: 200, y: 300, w: 200, h: 46 }, { x: 900, y: 305, w: 200, h: 46 }];
    expect(spreadLabels(points)).toEqual([LABEL_RISE, LABEL_RISE]);
  });

  it("answers in the order it was asked, whatever the order on screen", () => {
    const points = [{ x: 600, y: 400, w: 200, h: 46 }, { x: 600, y: 380, w: 200, h: 46 }];
    const rise = spreadLabels(points);
    expect(rise[1]).toBe(LABEL_RISE);
    expect(rise[0]).toBeGreaterThan(LABEL_RISE);
  });
});
