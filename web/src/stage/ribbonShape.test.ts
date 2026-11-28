import { describe, expect, it } from "vitest";
import { RIBBON_PERIOD, RIBBON_WIDTH, bandPath, centre, linePath, swing, thickness } from "./ribbonShape";

describe("the voice ribbon's shapes", () => {
  it("repeat after half their width, so sliding them along by that half leaves no seam", () => {
    for (const [waves, phase] of [[2, 0], [3, 1.9], [2, 4.1]]) for (const x of [0, 137, 400, 799]) {
      expect(centre(x + RIBBON_PERIOD, 12, waves, phase)).toBeCloseTo(centre(x, 12, waves, phase), 9);
      expect(thickness(x + RIBBON_PERIOD, 0.5)).toBeCloseTo(thickness(x, 0.5), 9);
    }
    expect(RIBBON_PERIOD * 2).toBe(RIBBON_WIDTH);
  });

  it("swing a little in silence and widely with a full voice, and never beyond", () => {
    expect(swing(0)).toBe(4);
    expect(swing(1)).toBe(22);
    expect(swing(7)).toBe(22);
    expect(swing(-1)).toBe(4);
  });

  it("make the front band thicker with a louder voice, and never thinner than a hairline", () => {
    for (let x = 0; x < RIBBON_PERIOD; x += 40) {
      expect(thickness(x, 1)).toBeGreaterThanOrEqual(thickness(x, 0));
      expect(thickness(x, 0)).toBeGreaterThanOrEqual(1.2);
    }
    const quiet = Math.max(...Array.from({ length: 100 }, (_, i) => thickness(i * 8, 0)));
    const loud = Math.max(...Array.from({ length: 100 }, (_, i) => thickness(i * 8, 1)));
    expect(loud).toBeGreaterThan(quiet * 2);
  });

  it("vary the band's thickness along its length", () => {
    const all = Array.from({ length: 100 }, (_, i) => thickness(i * 8, 0.5));
    expect(Math.max(...all) / Math.min(...all)).toBeGreaterThan(3);
  });

  it("draw a line from end to end and the band as a closed shape", () => {
    expect(linePath(8, 2, 0)).toMatch(/^M0 [\d.]+L8 /);
    expect(linePath(8, 2, 0)).toContain(`L${RIBBON_WIDTH} `);
    const band = bandPath(0.5, 2, 0);
    expect(band.startsWith("M0 ")).toBe(true);
    expect(band.endsWith("Z")).toBe(true);
    expect(band.match(/L/g)!.length).toBe((RIBBON_WIDTH / 8) * 2 + 1);
  });
});
