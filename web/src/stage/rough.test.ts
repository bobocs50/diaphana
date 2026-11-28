import { describe, expect, it } from "vitest";
import { roughArrow, roughLine, roughLoop, roughRect } from "./rough";

const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const points = (d: string) => {
  const v = numbers(d);
  return Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i], v[2 * i + 1]]);
};

describe("lines drawn as by hand", () => {
  it("draws the same box every time for the same seed, and another one for another seed", () => {
    expect(roughRect(200, 60, 7)).toBe(roughRect(200, 60, 7));
    expect(roughRect(200, 60, 7)).not.toBe(roughRect(200, 60, 8));
  });

  it("draws a box as four strokes that stay close to its edges", () => {
    const d = roughRect(200, 60, 3);
    expect(d.match(/M/g)).toHaveLength(4);
    for (const [x, y] of points(d)) {
      expect(x).toBeGreaterThan(-6);
      expect(x).toBeLessThan(206);
      expect(y).toBeGreaterThan(-6);
      expect(y).toBeLessThan(66);
    }
  });

  it("draws an arrow that ends at its tip, and a line as long as it was asked for", () => {
    const tip = points(roughArrow(24, 1)).filter(([, y]) => y > 20);
    expect(tip.length).toBeGreaterThanOrEqual(3);
    const line = points(roughLine(120, 2));
    expect(line[0][0]).toBeLessThan(6);
    expect(line.at(-1)![0]).toBeGreaterThan(114);
  });

  it("goes round a part once and a bit, staying outside it", () => {
    const pts = points(roughLoop(100, 50, 40, 20, 5));
    for (const [x, y] of pts) expect(((x - 100) / 40) ** 2 + ((y - 50) / 20) ** 2).toBeGreaterThan(0.8);
    const first = pts[0], last = pts.at(-1)!;
    expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeGreaterThan(4);
  });
});
