import { describe, expect, it } from "vitest";
import { viewDirection, type ViewAngle } from "./cameraView";

const angles: ViewAngle[] = ["front", "back", "outer", "inner", "above"];

describe("viewDirection", () => {
  it("is a unit vector for every view, on either leg", () => {
    for (const a of angles) for (const side of [1, -1]) expect(Math.hypot(...viewDirection(a, side))).toBeCloseTo(1, 9);
  });

  it("stands in front for front, behind for back, overhead for above", () => {
    expect(viewDirection("front", 1)[2]).toBeGreaterThan(0.9);
    expect(viewDirection("back", 1)[2]).toBeLessThan(-0.9);
    expect(viewDirection("above", 1)[1]).toBeGreaterThan(0.9);
  });

  it("puts outer away from the other leg and inner towards it, mirrored for the right leg", () => {
    expect(viewDirection("outer", 1)[0]).toBeGreaterThan(0.9);
    expect(viewDirection("inner", 1)[0]).toBeLessThan(-0.9);
    expect(viewDirection("outer", -1)[0]).toBeLessThan(-0.9);
    expect(viewDirection("inner", -1)[0]).toBeGreaterThan(0.9);
  });

  it("never looks from below, and keeps the side views a little to the front", () => {
    for (const a of angles) for (const side of [1, -1]) expect(viewDirection(a, side)[1]).toBeGreaterThan(0);
    expect(viewDirection("outer", 1)[2]).toBeGreaterThan(0);
    expect(viewDirection("inner", -1)[2]).toBeGreaterThan(0);
  });
});
