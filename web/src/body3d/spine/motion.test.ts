import { Box3, BufferAttribute, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { LUMBAR_FLEX_WEIGHTS, LUMBAR_FRAGMENT, LUMBAR_NERVE, lumbarFrame, lumbarIllustration, lumbarRotation } from "./motion";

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

  it("deflects and inflames the traversing L4 nerve on herniation, retracts and extracts with instruments, and decompresses cleanly", () => {
    const art = lumbarIllustration(new Box3(new Vector3(-0.024, 1.041, -0.025), new Vector3(0.022, 1.059, 0.013)));
    const nerve = art.root.getObjectByName(LUMBAR_NERVE) as Mesh;
    const sac = art.root.getObjectByName("thecal-sac")!;
    const retractor = art.root.getObjectByName("nerve-retractor")!;
    const rongeur = art.root.getObjectByName("pituitary-rongeur")!;
    expect(sac).toBeTruthy();
    expect(retractor).toBeTruthy();
    expect(rongeur).toBeTruthy();

    const pos = nerve.geometry.getAttribute("position") as BufferAttribute;
    const col = nerve.geometry.getAttribute("color") as BufferAttribute;
    // Mid-curve ring (impingement site around ring 15 of 32, radialCols = 13)
    const sampleIdx = 15 * 13;

    // Rest state (herniate t=0): uncompressed, calm yellow nerve, no surgical instruments visible
    art.pose(lumbarFrame("herniate", 0), "herniate", 1, { timeSec: 0 });
    const restZ = pos.getZ(sampleIdx);
    const restX = pos.getX(sampleIdx);
    const restGreen = col.getY(sampleIdx);
    expect(retractor.parent?.visible).toBe(false);
    expect(rongeur.parent?.visible).toBe(false);

    // Peak herniation (t=1): nerve root is physically pushed posteriorly (-Z) and turns inflamed red-orange (lower green channel)
    art.pose(lumbarFrame("herniate", 1), "herniate", 1, { timeSec: 1 });
    expect(pos.getZ(sampleIdx)).toBeLessThan(restZ - 0.001);
    expect(col.getY(sampleIdx)).toBeLessThan(restGreen - 0.15);

    // Microdiscectomy beat 1-2 (t=0.22): retractor sweeps nerve medially (-X), rongeur approaches with open jaws
    const beat1 = lumbarFrame("remove", 0.22);
    expect(beat1.retraction).toBeGreaterThan(0.5);
    expect(beat1.jawOpen).toBe(1);
    art.pose(beat1, "remove", 1, { timeSec: 1.5 });
    expect(retractor.parent?.visible).toBe(true);
    expect(rongeur.parent?.visible).toBe(true);
    expect(pos.getX(sampleIdx)).toBeLessThan(restX);

    // Microdiscectomy beat 3 (t=0.5): jaws closed on fragment during extraction
    const beat3 = lumbarFrame("remove", 0.5);
    expect(beat3.jawOpen).toBe(0);
    expect(beat3.removal).toBeGreaterThan(0.2);

    // Microdiscectomy complete (t=1): tools withdrawn, nerve springs back to neutral Z and calm yellow color
    art.pose(lumbarFrame("remove", 1), "remove", 1, { timeSec: 3.5 });
    expect(retractor.parent?.visible).toBe(false);
    expect(rongeur.parent?.visible).toBe(false);
    expect(pos.getZ(sampleIdx)).toBeCloseTo(restZ, 4);
    expect(col.getY(sampleIdx)).toBeCloseTo(restGreen, 2);

    // Post-op bend keeps the decompressed nerve visible and calm (not hidden as in the old single-tube version)
    art.pose(lumbarFrame("bend", 0.5), "bend", 1, { timeSec: 4 });
    expect(nerve.visible).toBe(true);
    expect(col.getY(sampleIdx)).toBeCloseTo(restGreen, 2);
    art.dispose();
  });

  it("weights sagittal flexion physiologically caudally with unit mean", () => {
    expect(LUMBAR_FLEX_WEIGHTS.length).toBe(5);
    expect(LUMBAR_FLEX_WEIGHTS[4]).toBeGreaterThan(LUMBAR_FLEX_WEIGHTS[0]);
    const mean = LUMBAR_FLEX_WEIGHTS.reduce((a, b) => a + b, 0) / LUMBAR_FLEX_WEIGHTS.length;
    expect(mean).toBeCloseTo(1, 5);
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
    expect(before.compression).toBeGreaterThan(1);
    expect(after.compression).toBe(0);
    expect(lumbarFrame("bend-with-fragment", 1).bend).toBe(0);
  });
});
