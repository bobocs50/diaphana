import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { LUMBAR_FRAGMENT, LUMBAR_NERVE, lumbarFrame, lumbarIllustration, lumbarRotation } from "./motion";

describe("lumbar playback", () => {
  it("moves the fragment out of the model and keeps it gone during the bend", () => {
    const art = lumbarIllustration(new Box3(new Vector3(-0.04, 0.97, -0.04), new Vector3(0.04, 1, 0.02)));
    const fragment = art.root.getObjectByName("disc-fragment")!;
    art.pose(lumbarFrame("herniate", 1), "herniate", 1);
    const atDisc = fragment.position.clone();
    expect(fragment.visible).toBe(true);
    expect(art.anchor(LUMBAR_FRAGMENT)?.distanceTo(fragment.getWorldPosition(new Vector3()))).toBe(0);
    expect(art.anchor(LUMBAR_NERVE)).not.toBeNull();
    art.pose(lumbarFrame("remove", 0.5), "remove", 1);
    expect(fragment.position.z).toBeLessThan(atDisc.z);
    expect(fragment.position.x).toBeGreaterThan(atDisc.x);
    expect(fragment.visible).toBe(true);
    art.pose(lumbarFrame("remove", 1), "remove", 1);
    expect(fragment.visible).toBe(false);
    expect(art.anchor(LUMBAR_FRAGMENT)).toBeNull();
    expect(art.anchor(LUMBAR_NERVE)).not.toBeNull();
    art.pose(lumbarFrame("bend", 0.5), "bend", 1);
    expect(fragment.visible).toBe(false);
    expect(art.anchor(LUMBAR_NERVE)).toBeNull();
    art.dispose();
  });

  it("bends around the disc centre and returns exactly to neutral", () => {
    const pivot = new Vector3(0, 0.9, -0.03);
    const above = pivot.clone().add(new Vector3(0, 0.07, 0));
    const rotation = lumbarRotation(pivot, lumbarFrame("bend", 0.5).bend);
    expect(pivot.clone().applyMatrix4(rotation).distanceTo(pivot)).toBeCloseTo(0);
    expect(above.clone().applyMatrix4(rotation).z).toBeGreaterThan(above.z);
    expect(lumbarFrame("bend", 0).bend).toBe(0);
    expect(lumbarFrame("bend", 1).bend).toBe(0);
  });

  it("uses the same bend before and after removal and keeps the fragment visible before treatment", () => {
    const before = lumbarFrame("bend-with-fragment", 0.5);
    const after = lumbarFrame("bend", 0.5);
    expect(before.bend).toBe(after.bend);
    expect(before.fragmentOpacity).toBe(1);
    expect(before.removal).toBe(0);
    expect(after.fragmentOpacity).toBe(0);
    expect(lumbarFrame("bend-with-fragment", 1).bend).toBe(0);
  });
});
