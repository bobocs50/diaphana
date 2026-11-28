import { describe, expect, it } from "vitest";
import { LABEL_ASIDE, LABEL_RISE, leaderTo, spreadLabels, type LabelBox, type LabelPlace } from "./labels";

/** The label boxes on screen, from the points and the offsets spreadLabels gave. */
const boxes = (points: LabelBox[], at: LabelPlace[]) => points.map((p, i) => ({ left: p.x + at[i].dx, right: p.x + at[i].dx + p.w, top: p.y + at[i].dy - p.h / 2, bottom: p.y + at[i].dy + p.h / 2 }));
const overlap = (a: ReturnType<typeof boxes>[number], b: ReturnType<typeof boxes>[number]) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("spreadLabels", () => {
  it("leaves a single label where it belongs", () => {
    expect(spreadLabels([{ x: 500, y: 400, w: 200, h: 46 }])).toEqual([{ dx: LABEL_ASIDE, dy: LABEL_RISE }]);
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
    expect(spreadLabels(points).map((p) => p.dy)).toEqual([LABEL_RISE, LABEL_RISE]);
  });

  it("answers in the order it was asked, whatever the order on screen", () => {
    const points = [{ x: 600, y: 400, w: 200, h: 46 }, { x: 600, y: 380, w: 200, h: 46 }];
    const at = spreadLabels(points);
    expect(at[1].dy).toBe(LABEL_RISE);
    expect(at[0].dy).toBeGreaterThan(LABEL_RISE);
  });

  const area = { left: 320, right: 770 };
  const inside = (points: LabelBox[]) => boxes(points, spreadLabels(points, area)).every((b) => b.left >= area.left && b.right <= area.right);

  it("stands to the left of its point when the right would lie on the panel there", () => {
    const points = [{ x: 600, y: 400, w: 180, h: 46 }];
    expect(spreadLabels(points, area)).toEqual([{ dx: -LABEL_ASIDE - 180, dy: LABEL_RISE }]);
    expect(inside(points)).toBe(true);
  });

  it("is pushed back inside, above its point, when neither side has room", () => {
    const points = [{ x: 545, y: 400, w: 240, h: 46 }];
    const [at] = spreadLabels(points, area);
    expect(inside(points)).toBe(true);
    expect(at.dy + 23).toBeLessThan(0);
  });

  it("keeps several close labels inside the middle and off each other", () => {
    const points = [{ x: 540, y: 300, w: 200, h: 46 }, { x: 560, y: 310, w: 190, h: 46 }, { x: 520, y: 322, w: 210, h: 46 }];
    expect(inside(points)).toBe(true);
    const b = boxes(points, spreadLabels(points, area));
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) expect(overlap(b[i], b[j])).toBe(false);
  });
});

describe("leaderTo", () => {
  it("runs to the middle of the near edge of a label beside the point", () => {
    expect(leaderTo({ dx: 96, dy: 0 }, 200, 46)).toEqual({ len: 96, ang: 0 });
    expect(leaderTo({ dx: -296, dy: 0 }, 200, 46)).toEqual({ len: 96, ang: 180 });
    expect(leaderTo({ dx: 96, dy: -66 }, 200, 46).ang).toBeCloseTo(-34.51, 1);
  });

  it("runs straight up to the foot of a label that stands above the point", () => {
    expect(leaderTo({ dx: -120, dy: -66 }, 240, 46)).toEqual({ len: 43, ang: -90 });
  });
});
