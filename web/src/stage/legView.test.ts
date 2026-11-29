import { describe, expect, it } from "vitest";
import { LEG_REACH, legView } from "./legView";

describe("the camera for a leg movement", () => {
  it("stands on the outer side of the leg, far enough back for thigh and shin, looking at the knee", () => {
    const left = legView([0.088, 0.443, -0.015]);
    expect(left.look).toEqual([0.088, 0.443, -0.015]);
    expect(left.at[0]).toBeGreaterThan(1);
    expect(Math.hypot(left.at[0] - 0.088, left.at[1] - 0.443, left.at[2] + 0.015)).toBeCloseTo(LEG_REACH, 6);
    // In front of the knee a little, never behind it.
    expect(left.at[2]).toBeGreaterThan(-0.015);
  });

  it("turns to the other side for the other knee", () => {
    expect(legView([-0.088, 0.443, -0.015]).at[0]).toBeLessThan(-1);
  });
});
