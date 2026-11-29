import { Box3, BufferAttribute, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { LUMBAR_FLEX_WEIGHTS, LUMBAR_FRAGMENT, LUMBAR_NERVE, lumbarFrame, lumbarIllustration, lumbarRotation, lumbarSettledFrame } from "./motion";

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

  it("shows how herniation happens under flexion: anterior load drives nucleus posteriorly, extrudes, and stays trapped upright", () => {
    const art = lumbarIllustration(new Box3(new Vector3(-0.024, 1.041, -0.025), new Vector3(0.022, 1.059, 0.013)));
    const nucleus = art.root.getObjectByName("nucleus-pulposus") as Mesh;
    const fragment = art.root.getObjectByName(LUMBAR_FRAGMENT)!;
    const nucMat = nucleus.material as MeshStandardMaterial;
    expect(nucleus).toBeTruthy();

    // Beat 0 (t=0): neutral upright, calm cyan nucleus centered, fragment hidden
    const f0 = lumbarFrame("herniate", 0);
    expect(f0.bend).toBe(0);
    expect(f0.nuclearShift).toBe(0);
    art.pose(f0, "herniate", 1, { timeSec: 0 });
    const restNucZ = nucleus.position.z;
    const restBlue = nucMat.color.b;
    expect(fragment.visible).toBe(false);

    // Beat 1 (t=0.25): forward flexion drives inner nucleus gel posteriorly (-Z)
    const f1 = lumbarFrame("herniate", 0.25);
    expect(f1.bend).toBeGreaterThan(0.05);
    expect(f1.nuclearShift).toBeGreaterThan(0.3);
    art.pose(f1, "herniate", 1, { timeSec: 1 });
    expect(nucleus.position.z).toBeLessThan(restNucZ - 0.002);

    // Beat 2-3 (t=0.55): peak flexion, pressurized gel turns coral-red (less blue) and fragment extrudes
    const f2 = lumbarFrame("herniate", 0.55);
    expect(f2.bend).toBeGreaterThan(0.09);
    expect(f2.annularStrain).toBeGreaterThan(0.8);
    expect(f2.emergence).toBeGreaterThan(0.3);
    art.pose(f2, "herniate", 1, { timeSec: 2.2 });
    expect(nucMat.color.b).toBeLessThan(restBlue - 0.2);
    expect(fragment.visible).toBe(true);

    // Beat 4 (t=1): spine returns upright (bend = 0) while extruded fragment stays trapped outside
    const f3 = lumbarFrame("herniate", 1);
    expect(f3.bend).toBe(0);
    expect(f3.emergence).toBe(1);
    expect(f3.fragmentOpacity).toBe(1);
    expect(f3.compression).toBe(1);
    art.pose(f3, "herniate", 1, { timeSec: 4 });
    expect(fragment.visible).toBe(true);

    // Continuous bulgeFocus hold (Step 2): keeps canal & fragment visible, suppresses fragment/nerve anchors
    art.pose(lumbarSettledFrame(), "herniate", 1, { timeSec: 4.5, bulgeFocus: true });
    expect(fragment.visible).toBe(true);
    expect(art.anchor(LUMBAR_FRAGMENT)).toBeNull();
    expect(art.anchor(LUMBAR_NERVE)).toBeNull();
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
