import { describe, expect, it } from "vitest";
import { floorView, viewDirection, type ViewAngle } from "./cameraView";

const angles: ViewAngle[] = ["front", "front-outer", "back", "outer", "inner", "above"];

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

describe("floorView", () => {
  it("leaves the picture alone when nothing stands under it and it is not moved", () => {
    expect(floorView(1280, 720, 0, 0)).toBeNull();
  });

  it("draws the picture smaller by the floor's share, top edge and middle kept", () => {
    const [fullW, fullH, x, y, w, h] = floorView(1000, 800, 200, 0)!;
    expect([fullW, fullH]).toEqual([1000, 800]);
    // 800 px of picture in the 600 px above the floor: a third more is seen each way
    expect(w / fullW).toBeCloseTo(800 / 600, 9);
    expect(h / fullH).toBeCloseTo(800 / 600, 9);
    expect(y).toBe(0);
    expect(x + w / 2).toBeCloseTo(fullW / 2, 9);
  });

  it("is the plain sideways move when there is no floor", () => {
    expect(floorView(1000, 800, 0, 0.1)).toEqual([1000, 800, -100, 0, 1000, 800]);
  });

  it("never divides by a floor as tall as the canvas", () => {
    for (const n of floorView(1000, 800, 900, 0)!) expect(Number.isFinite(n)).toBe(true);
  });
});
