import { describe, expect, it, vi } from "vitest";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import {
  CALIBRATION,
  HELD_SHARE,
  INJURY_SECONDS,
  PIVOT_SHIFT_SECONDS,
  injuryFrame,
  lowerMatrix,
  pivotShiftMatrix,
  pivotShiftPose,
  respond,
  type InjuryTrigger,
} from "../kneeDrag/drag";
import {
  ACL_COLORS,
  GHOST_LABEL_DEPTH,
  PROBLEM_LABEL_BITS,
  createProblemVisuals,
  ensureAclVertexColors,
  healthyStopPose,
  jointMatrix,
  paintAclVertexColors,
  problemLabelsFor,
  problemVisualFrame,
  type ProblemAnchorId,
  type ProblemVisualFrame,
  type ProblemVisualKind,
} from "./problemVisuals";

const ALL_KINDS: readonly ProblemVisualKind[] = [
  "idle",
  "healthy-check",
  "injury",
  "lachman",
  "pivot-shift",
  "meniscus-load",
];

const ALL_TRIGGERS: readonly (InjuryTrigger | null)[] = ["turning", "landing", "contact", null];

const NUMERIC_KEYS: readonly Exclude<keyof ProblemVisualFrame, "trigger">[] = [
  "aclStress",
  "aclTorn",
  "bundleShimmer",
  "recoil",
  "wispFlare",
  "ghostOpacity",
  "glideCueOpacity",
  "meniscusShear",
  "forceRibbonOpacity",
  "bruiseFemur",
  "bruiseTibia",
  "clunkPulse",
];

function makeAclStripGeometry(samples = 11): { geometry: BufferGeometry; along: Float32Array } {
  const positions = new Float32Array(samples * 3);
  const along = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const u = i / (samples - 1);
    along[i] = u;
    positions[i * 3] = 0;
    positions[i * 3 + 1] = u;
    positions[i * 3 + 2] = 0;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  return { geometry, along };
}

describe("problemVisualFrame choreographer", () => {
  it("keeps every numeric channel finite and within [0, 1] across all 6 kinds and progress values", () => {
    const progresses = [-0.2, 0, 0.1, 0.25, 0.43, 0.45, 0.6, 0.8, 1, 1.3];
    for (const kind of ALL_KINDS) {
      for (const progress of progresses) {
        const frame = problemVisualFrame({ kind, progress });
        for (const key of NUMERIC_KEYS) {
          expect(Number.isFinite(frame[key]), `${kind} p=${progress} ${key}`).toBe(true);
          expect(frame[key], `${kind} p=${progress} ${key}`).toBeGreaterThanOrEqual(0);
          expect(frame[key], `${kind} p=${progress} ${key}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("is 100% deterministic for timeline scrubbing forwards and backwards", () => {
    for (const kind of ALL_KINDS) {
      for (const trigger of ALL_TRIGGERS) {
        const a = problemVisualFrame({ kind, progress: 0.37, trigger, timeSec: 1.5 });
        const b = problemVisualFrame({ kind, progress: 0.37, trigger, timeSec: 1.5 });
        expect(a).toEqual(b);
      }
    }
  });

  it("zeros every channel in idle mode", () => {
    const frame = problemVisualFrame({ kind: "idle", progress: 0.5, trigger: "turning" });
    for (const key of NUMERIC_KEYS) expect(frame[key]).toBe(0);
    expect(frame.trigger).toBeNull();
  });

  it("pulses bundleShimmer and caps aclStress at 0.42 in healthy-check without tearing", () => {
    const rest = problemVisualFrame({ kind: "healthy-check", progress: 0 });
    const loaded = problemVisualFrame({ kind: "healthy-check", progress: 0.5 });
    expect(rest.aclTorn).toBe(0);
    expect(loaded.aclTorn).toBe(0);
    expect(rest.aclStress).toBe(0);
    expect(loaded.aclStress).toBeCloseTo(0.42, 4);
    expect(loaded.bundleShimmer).toBeGreaterThan(0.25);
    expect(loaded.bundleShimmer).toBeLessThanOrEqual(1);

    const byPose = problemVisualFrame({
      kind: "healthy-check",
      progress: 0,
      pose: { slide: CALIBRATION.clamps.forward * HELD_SHARE * 0.5, twist: 0, bend: 0.2 },
    });
    expect(byPose.aclStress).toBeCloseTo(0.21, 3);
  });

  it("ramps forceRibbonOpacity before s=0.44 and dissolves cleanly after rupture across all triggers", () => {
    for (const trigger of ALL_TRIGGERS) {
      const start = problemVisualFrame({ kind: "injury", progress: 0.02, trigger });
      const loading = problemVisualFrame({ kind: "injury", progress: 0.32, trigger });
      const preSnap = problemVisualFrame({ kind: "injury", progress: 0.43, trigger });
      const postSnap = problemVisualFrame({ kind: "injury", progress: 0.52, trigger });
      const settled = problemVisualFrame({ kind: "injury", progress: 0.60, trigger });

      expect(start.trigger).toBe(trigger);
      expect(start.forceRibbonOpacity).toBe(0);
      expect(loading.forceRibbonOpacity).toBe(1);
      expect(loading.aclTorn).toBe(0);
      expect(loading.wispFlare).toBe(0);
      expect(loading.bruiseFemur).toBe(0);

      expect(preSnap.aclStress).toBeGreaterThan(0.8);
      expect(preSnap.aclTorn).toBe(0);

      expect(postSnap.aclTorn).toBe(1);
      expect(postSnap.aclStress).toBe(0);
      expect(postSnap.wispFlare).toBeGreaterThan(0.5);
      expect(postSnap.bruiseFemur).toBeGreaterThan(0.4);
      expect(postSnap.bruiseTibia).toBe(postSnap.bruiseFemur);
      expect(postSnap.meniscusShear).toBe(0);
      expect(postSnap.snapFlash).toBeGreaterThan(0.3);
      expect(loading.snapFlash).toBe(0);
      expect(postSnap.forceRibbonOpacity).toBeLessThan(0.35);

      expect(settled.forceRibbonOpacity).toBe(0);
    }

    // Respects a caller-supplied InjuryFrame directly.
    const explicit = injuryFrame(0.52 * INJURY_SECONDS, CALIBRATION, "contact");
    const derived = problemVisualFrame({ kind: "injury", progress: 0.52, trigger: "contact", injury: explicit });
    expect(derived.bruiseFemur).toBe(explicit.bruise);
    expect(derived.recoil).toBe(explicit.recoil);
  });

  it("drives lachman ghost presence above 15% slide and ramps the glide cue early for mid-pull clarity, with the menisci left quiet", () => {
    const maxF = CALIBRATION.clamps.forward;
    const atRest = problemVisualFrame({ kind: "lachman", progress: 0, pose: { slide: 0, twist: 0, bend: 0.2 } });
    const slight = problemVisualFrame({ kind: "lachman", progress: 0.2, pose: { slide: maxF * 0.15, twist: 0, bend: 0.2 } });
    const mid = problemVisualFrame({ kind: "lachman", progress: 0.4, pose: { slide: maxF * 0.35, twist: 0.02, bend: 0.25 } });
    const full = problemVisualFrame({ kind: "lachman", progress: 0.5, pose: { slide: maxF, twist: 0.05, bend: 0.3 } });

    expect(atRest.aclTorn).toBe(1);
    expect(atRest.wispFlare).toBe(0.85);
    expect(atRest.ghostOpacity).toBe(0);
    expect(atRest.glideCueOpacity).toBe(0);

    // Subtle ghost shows by 15% slide while the glide arrow waits until slide passes HELD_SHARE * 0.55.
    expect(slight.ghostOpacity).toBeGreaterThan(0.22);
    expect(slight.glideCueOpacity).toBe(0);
    expect(slight.meniscusShear).toBe(0);

    // Mid-Lachman shows both the healthy-stop ghost and the warm slip arrow clearly.
    expect(mid.ghostOpacity).toBeGreaterThan(0.4);
    expect(mid.glideCueOpacity).toBeGreaterThan(0.4);

    expect(full.ghostOpacity).toBeCloseTo(1, 4);
    expect(full.glideCueOpacity).toBeCloseTo(1, 4);
    // The menisci's sentence is about a knee that keeps giving way: the pivot shift, not the plain pull.
    expect(full.meniscusShear).toBe(0);
  });

  it("tracks lateral plateau subluxation, smooth drop-back, and gradual meniscus cool-down during pivot-shift", () => {
    const subluxFrame = problemVisualFrame({ kind: "pivot-shift", progress: 0.4 });
    const clunkProgress = 0.62;
    const ps = pivotShiftPose(clunkProgress * PIVOT_SHIFT_SECONDS, CALIBRATION);
    const clunkFrame = problemVisualFrame({ kind: "pivot-shift", progress: clunkProgress });
    const coolingFrame = problemVisualFrame({ kind: "pivot-shift", progress: 0.76 });
    const settledFrame = problemVisualFrame({ kind: "pivot-shift", progress: 0.95 });

    expect(subluxFrame.aclTorn).toBe(1);
    expect(subluxFrame.wispFlare).toBe(0.85);
    expect(subluxFrame.ghostOpacity).toBeGreaterThan(0.5);
    expect(subluxFrame.glideCueOpacity).toBeGreaterThan(0.5);
    expect(subluxFrame.meniscusShear).toBeGreaterThan(0.5);
    expect(subluxFrame.clunkPulse).toBe(0);

    expect(ps.clunk).toBeGreaterThan(0.9);
    expect(clunkFrame.clunkPulse).toBeCloseTo(ps.clunk, 5);
    expect(clunkFrame.glideCueOpacity).toBeGreaterThan(0.2);
    // Meniscus warning never spikes brighter on reduction and fades gently after the shin drops back.
    expect(clunkFrame.meniscusShear).toBeLessThanOrEqual(subluxFrame.meniscusShear + 0.05);
    expect(coolingFrame.meniscusShear).toBeGreaterThan(0.15);
    expect(coolingFrame.meniscusShear).toBeLessThan(subluxFrame.meniscusShear);
    expect(settledFrame.meniscusShear).toBe(0);
  });

  it("tracks meniscus-load smoothly across progress and reflects torn mode when requested", () => {
    const start = problemVisualFrame({ kind: "meniscus-load", progress: 0 });
    const peak = problemVisualFrame({ kind: "meniscus-load", progress: 0.5, mode: "torn" });
    const end = problemVisualFrame({ kind: "meniscus-load", progress: 1 });

    expect(start.meniscusShear).toBe(0);
    expect(start.aclTorn).toBe(0);
    expect(peak.meniscusShear).toBe(1);
    expect(peak.aclTorn).toBe(1);
    expect(peak.wispFlare).toBe(0.85);
    expect(end.meniscusShear).toBe(0);
  });
});

describe("ACL PBR vertex colors", () => {
  it("initializes an RGB color attribute to the calm ligament colour and reuses it without reallocating", () => {
    const { geometry } = makeAclStripGeometry(5);
    const first = ensureAclVertexColors(geometry);
    const second = ensureAclVertexColors(geometry);
    expect(first).toBe(second);
    expect(first.length).toBe(15);

    const ivory = ACL_COLORS.calm;
    expect(first[0]).toBeCloseTo(ivory.r, 4);
    expect(first[1]).toBeCloseTo(ivory.g, 4);
    expect(first[2]).toBeCloseTo(ivory.b, 4);
    geometry.dispose();
  });

  it("paints a Gaussian mid-substance hotspot under pre-rupture stress while keeping bone attachments calm", () => {
    const { geometry, along } = makeAclStripGeometry(11);
    paintAclVertexColors(geometry, along, { stress: 1, torn: false, bundleShimmer: 0 });
    const colors = geometry.getAttribute("color") as BufferAttribute;
    const ivory = ACL_COLORS.calm;
    const coral = ACL_COLORS.coral;

    // Bone ends (u = 0, u = 1) remain calm ivory; mid-substance (u = 0.5, index 5) peaks at coral-red.
    expect(colors.getX(0)).toBeCloseTo(ivory.r, 2);
    expect(colors.getY(0)).toBeCloseTo(ivory.g, 2);
    expect(colors.getX(10)).toBeCloseTo(ivory.r, 2);
    expect(colors.getX(5)).toBeCloseTo(coral.r, 2);
    expect(colors.getY(5)).toBeCloseTo(coral.g, 2);
    expect(colors.getZ(5)).toBeCloseTo(coral.b, 2);
    geometry.dispose();
  });

  it("keeps torn ACL bone attachments calm while inflaming the frayed mid-substance tips", () => {
    const { geometry, along } = makeAclStripGeometry(11);
    paintAclVertexColors(geometry, along, { stress: 0, torn: true, bundleShimmer: 0 });
    const colors = geometry.getAttribute("color") as BufferAttribute;
    const ivory = ACL_COLORS.attached;
    const coral = ACL_COLORS.tornEnd;

    // u = 0.0 and u = 0.1 (idx 0, 1) and u = 0.9, 1.0 (idx 9, 10) stay calm ivory.
    for (const idx of [0, 1, 9, 10]) {
      expect(colors.getX(idx)).toBeCloseTo(ivory.r, 2);
      expect(colors.getY(idx)).toBeCloseTo(ivory.g, 2);
      expect(colors.getZ(idx)).toBeCloseTo(ivory.b, 2);
    }
    // Mid-substance tear tips (u = 0.5, idx 5) are inflamed coral-red.
    expect(colors.getX(5)).toBeCloseTo(coral.r, 2);
    expect(colors.getY(5)).toBeCloseTo(coral.g, 2);
    expect(colors.getZ(5)).toBeCloseTo(coral.b, 2);
    geometry.dispose();
  });

  it("modulates calm ivory with subtle AM/PL shimmer when healthy", () => {
    const { geometry, along } = makeAclStripGeometry(11);
    paintAclVertexColors(geometry, along, { stress: 0, torn: false, bundleShimmer: 0 });
    const calmB = (geometry.getAttribute("color") as BufferAttribute).getZ(4);

    paintAclVertexColors(geometry, along, { stress: 0, torn: false, bundleShimmer: 1, timeSec: 0 });
    const shimmerB = (geometry.getAttribute("color") as BufferAttribute).getZ(4);
    expect(shimmerB).not.toBeCloseTo(calmB, 3);
    geometry.dispose();
  });
});

describe("createProblemVisuals 3D rig", () => {
  it("obeys pastel-backdrop PBR rules across all generated materials", () => {
    const rig = createProblemVisuals();
    rig.root.traverse((obj) => {
      if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial) {
        expect(obj.material.depthTest, obj.name).toBe(true);
        expect(obj.material.metalness, obj.name).toBeLessThan(0.75);
      }
    });
    rig.dispose();
  });

  it("tracks lowerMatrix on the tibial group and switches force ribbons per trigger", () => {
    const rig = createProblemVisuals();
    const tibial = rig.root.getObjectByName("knee-problem-tibial")!;
    const turning = rig.root.getObjectByName("force-ribbon-turning")!;
    const landing = rig.root.getObjectByName("force-ribbon-landing")!;
    const contact = rig.root.getObjectByName("force-ribbon-contact")!;

    const poseMat = lowerMatrix({ slide: 0.05, twist: 0.04, bend: 0.35 }, CALIBRATION);
    rig.update({
      frame: problemVisualFrame({ kind: "injury", progress: 0.30, trigger: "turning" }),
      lowerMatrix: poseMat,
      opacity: 1,
      timeSec: 1.0,
    });
    expect(tibial.matrix.equals(poseMat)).toBe(true);
    expect(turning.visible).toBe(true);
    expect(landing.visible).toBe(false);
    expect(contact.visible).toBe(false);

    rig.update({
      frame: problemVisualFrame({ kind: "injury", progress: 0.30, trigger: "landing" }),
      lowerMatrix: poseMat,
      opacity: 1,
    });
    expect(turning.visible).toBe(false);
    expect(landing.visible).toBe(true);
    expect(contact.visible).toBe(false);

    rig.update({
      frame: problemVisualFrame({ kind: "injury", progress: 0.30, trigger: "contact" }),
      lowerMatrix: poseMat,
      opacity: 1,
    });
    expect(turning.visible).toBe(false);
    expect(landing.visible).toBe(false);
    expect(contact.visible).toBe(true);

    // With no trigger named it is the twist alone, the common pattern its sentence names: no side blow.
    rig.update({
      frame: problemVisualFrame({ kind: "injury", progress: 0.30, trigger: null }),
      lowerMatrix: poseMat,
      opacity: 1,
    });
    expect(turning.visible).toBe(true);
    expect(landing.visible).toBe(false);
    expect(contact.visible).toBe(false);

    rig.dispose();
  });

  it("reuses tibiaGeometry for healthy-stop ghost without cloning or disposing it on dispose()", () => {
    const borrowedGeo = new BoxGeometry(0.1, 0.2, 0.1);
    const disposeSpy = vi.spyOn(borrowedGeo, "dispose");
    const parent = new Group();
    const rig = createProblemVisuals({
      tibiaGeometry: borrowedGeo,
      meniscusGeometry: new BoxGeometry(0.16, 0.06, 0.2),
    });
    parent.add(rig.root);

    const ghost = rig.root.getObjectByName("healthy-stop-ghost-tibia") as Mesh;
    expect(ghost).toBeTruthy();
    expect(ghost.geometry).toBe(borrowedGeo);

    const tornMat = lowerMatrix({ slide: 0.085, twist: 0.06, bend: 0.3 }, CALIBRATION);
    const stopMat = lowerMatrix({ slide: 0.025, twist: 0, bend: 0.3 }, CALIBRATION);
    rig.update({
      frame: problemVisualFrame({ kind: "lachman", progress: 0.5, pose: { slide: 0.085, twist: 0.06, bend: 0.3 } }),
      lowerMatrix: tornMat,
      healthyStopMatrix: stopMat,
      opacity: 1,
    });

    expect(ghost.visible).toBe(true);
    expect(ghost.matrix.equals(stopMat)).toBe(true);
    expect((ghost.material as MeshStandardMaterial).opacity).toBeGreaterThan(0.05);

    rig.dispose();
    expect(rig.root.parent).toBeNull();
    expect(disposeSpy).not.toHaveBeenCalled();
    borrowedGeo.dispose();
  });

  it("reports world-space anchors only when active and mirrors cleanly under right-knee scale.x = -1", () => {
    const parent = new Group();
    const rig = createProblemVisuals({ meniscusGeometry: new BoxGeometry(0.3, 0.08, 0.4).translate(-0.15, -0.22, 0.04) });
    parent.add(rig.root);
    const tornIds: readonly ProblemAnchorId[] = [
      "knee-acl-tear",
      "knee-bone-bruise",
      "knee-meniscus-shear",
      "knee-tibial-slip",
      "knee-healthy-stop",
    ];
    const allIds: readonly ProblemAnchorId[] = [...tornIds, "knee-acl-intact", "knee-acl-hold"];
    const idMat = new Matrix4();

    // In idle -> every damage/load anchor is null.
    rig.update({ frame: problemVisualFrame({ kind: "idle", progress: 0 }), lowerMatrix: idMat, opacity: 1 });
    for (const id of [...tornIds, "knee-acl-hold" as const]) expect(rig.anchor(id)).toBeNull();

    // Healthy-check at rest activates knee-acl-intact at the femur/tibia ACL midpoint; loaded activates knee-acl-hold too.
    const expectedMid = new Vector3(...CALIBRATION.acl.femur).lerp(new Vector3(...CALIBRATION.acl.tibia), 0.5);
    rig.update({ frame: problemVisualFrame({ kind: "healthy-check", progress: 0 }), lowerMatrix: idMat, opacity: 1 });
    const intactAt = rig.anchor("knee-acl-intact")!;
    expect(intactAt).toBeInstanceOf(Vector3);
    expect(intactAt.distanceTo(expectedMid)).toBeLessThan(1e-5);
    expect(rig.anchor("knee-acl-hold")).toBeNull();

    rig.update({ frame: problemVisualFrame({ kind: "healthy-check", progress: 0.5 }), lowerMatrix: idMat, opacity: 1 });
    const holdAt = rig.anchor("knee-acl-hold")!;
    expect(holdAt).toBeInstanceOf(Vector3);
    expect(holdAt.distanceTo(expectedMid)).toBeLessThan(1e-5);

    // Post-rupture injury activates the tear and bone bruise anchors, drops the intact anchors, and leaves the meniscus out of it.
    rig.update({
      frame: problemVisualFrame({ kind: "injury", progress: 0.52, trigger: "turning" }),
      lowerMatrix: idMat,
      opacity: 1,
    });
    const tearLeft = rig.anchor("knee-acl-tear");
    const bruiseLeft = rig.anchor("knee-bone-bruise", new Vector3());
    expect(tearLeft).toBeInstanceOf(Vector3);
    expect(bruiseLeft).toBeInstanceOf(Vector3);
    expect(rig.anchor("knee-acl-intact")).toBeNull();
    expect(rig.anchor("knee-acl-hold")).toBeNull();
    expect(rig.anchor("knee-meniscus-shear")).toBeNull();
    expect(rig.anchor("knee-tibial-slip")).toBeNull();

    // Right-knee mirroring flips anchor X seamlessly.
    parent.scale.set(-1, 1, 1);
    const bruiseRight = rig.anchor("knee-bone-bruise")!;
    expect(bruiseRight.x).toBeCloseTo(-bruiseLeft!.x, 5);
    expect(bruiseRight.y).toBeCloseTo(bruiseLeft!.y, 5);

    // Lachman activates tibial-slip anchor; opacity 0 suppresses all anchors.
    parent.scale.set(1, 1, 1);
    rig.update({
      frame: problemVisualFrame({
        kind: "lachman",
        progress: 0.5,
        pose: { slide: CALIBRATION.clamps.forward * 0.9, twist: 0.05, bend: 0.3 },
      }),
      lowerMatrix: idMat,
      opacity: 1,
    });
    expect(rig.anchor("knee-tibial-slip")).toBeInstanceOf(Vector3);
    expect(rig.anchor("knee-meniscus-shear")).toBeNull();

    // The pivot shift is the knee giving way: there the menisci are lit and named.
    rig.update({ frame: problemVisualFrame({ kind: "pivot-shift", progress: 0.4 }), lowerMatrix: idMat, opacity: 1 });
    expect(rig.anchor("knee-meniscus-shear")).toBeInstanceOf(Vector3);

    rig.update({
      frame: problemVisualFrame({ kind: "lachman", progress: 0.5 }),
      lowerMatrix: idMat,
      opacity: 0,
    });
    for (const id of allIds) expect(rig.anchor(id)).toBeNull();

    rig.dispose();
  });
});

describe("what the problem names, and the ghost it names", () => {
  const named = (bits: number) => (Object.keys(PROBLEM_LABEL_BITS) as ProblemAnchorId[]).filter((id) => bits & PROBLEM_LABEL_BITS[id]).sort();
  const fullPull = { slide: CALIBRATION.clamps.forward, twist: 0.05, bend: 0.3 };

  it("names the curated pair each shot is about, never more than two, and never leaves active problem steps unlabeled", () => {
    expect(named(problemLabelsFor("idle", problemVisualFrame({ kind: "idle", progress: 0.5 })))).toEqual([]);
    expect(named(problemLabelsFor("healthy-check", problemVisualFrame({ kind: "healthy-check", progress: 0 })))).toEqual(["knee-acl-intact"]);
    expect(named(problemLabelsFor("healthy-check", problemVisualFrame({ kind: "healthy-check", progress: 0.5 })))).toEqual(["knee-acl-hold"]);
    expect(named(problemLabelsFor("injury", problemVisualFrame({ kind: "injury", progress: 0.3 })))).toEqual(["knee-acl-intact"]);
    expect(named(problemLabelsFor("injury", problemVisualFrame({ kind: "injury", progress: 0.6 })))).toEqual(["knee-acl-tear", "knee-bone-bruise"]);
    const pull = problemVisualFrame({ kind: "lachman", progress: 0.5, pose: fullPull });
    expect(named(problemLabelsFor("lachman", pull))).toEqual(["knee-healthy-stop", "knee-tibial-slip"]);
    const rest = problemVisualFrame({ kind: "lachman", progress: 0, pose: { slide: 0, twist: 0, bend: 0.2 } });
    expect(named(problemLabelsFor("lachman", rest))).toEqual(["knee-acl-tear"]);
    expect(named(problemLabelsFor("pivot-shift", problemVisualFrame({ kind: "pivot-shift", progress: 0.4 })))).toEqual(["knee-meniscus-shear", "knee-tibial-slip"]);
    expect(named(problemLabelsFor("pivot-shift", problemVisualFrame({ kind: "pivot-shift", progress: 0.95 })))).toEqual(["knee-acl-tear"]);
    expect(named(problemLabelsFor("meniscus-load", problemVisualFrame({ kind: "meniscus-load", progress: 0.5 })))).toEqual(["knee-meniscus-shear"]);
    for (const kind of ALL_KINDS) {
      for (let i = 0; i <= 40; i++) {
        const bits = problemLabelsFor(kind, problemVisualFrame({ kind, progress: i / 40 }));
        expect(named(bits).length, `${kind} ${i / 40}`).toBeLessThanOrEqual(2);
      }
    }
  });

  it("draws the pull on a held shin cool and the slide of a torn one warm", () => {
    const rig = createProblemVisuals();
    const cue = rig.root.getObjectByName("anterior-glide-cue")!;
    const mat = (cue.children[0] as Mesh).material as MeshStandardMaterial;
    const id = new Matrix4();
    rig.update({ frame: problemVisualFrame({ kind: "healthy-check", progress: 0.5 }), lowerMatrix: id, opacity: 1 });
    expect(cue.visible).toBe(true);
    expect(mat.color.b).toBeGreaterThan(mat.color.r);
    rig.update({ frame: problemVisualFrame({ kind: "lachman", progress: 0.5, pose: fullPull }), lowerMatrix: id, opacity: 1 });
    expect(cue.visible).toBe(true);
    expect(mat.color.r).toBeGreaterThan(mat.color.b);
    rig.dispose();
  });

  it("points the healthy-stop label at the ghost's own front edge, and only while the ghost shows", () => {
    const line = CALIBRATION.joint.line;
    const tibia = new BoxGeometry(0.6, 0.5, 0.5, 1, 10, 1).translate(0.1, line - 0.25, 0);
    const parent = new Group();
    const rig = createProblemVisuals({ tibiaGeometry: tibia });
    parent.add(rig.root);
    const stopMat = lowerMatrix(healthyStopPose(fullPull, { slide: 0, twist: 0, bend: 0 }));
    rig.update({ frame: problemVisualFrame({ kind: "lachman", progress: 0.5, pose: fullPull }), lowerMatrix: lowerMatrix(fullPull), healthyStopMatrix: stopMat, opacity: 1 });
    const at = rig.anchor("knee-healthy-stop");
    expect(at).toBeInstanceOf(Vector3);
    const onGhost = at!.clone().applyMatrix4(stopMat.clone().invert());
    expect(onGhost.z).toBeCloseTo(0.25, 5);
    expect(onGhost.y).toBeGreaterThanOrEqual(line - GHOST_LABEL_DEPTH[1]);
    expect(onGhost.y).toBeLessThanOrEqual(line - GHOST_LABEL_DEPTH[0]);

    rig.update({ frame: problemVisualFrame({ kind: "lachman", progress: 0, pose: { slide: 0, twist: 0, bend: 0.2 } }), lowerMatrix: new Matrix4(), healthyStopMatrix: stopMat, opacity: 1 });
    expect(rig.anchor("knee-healthy-stop")).toBeNull();
    rig.dispose();
    tibia.dispose();
  });

  it("shows only the frayed torn strands for torn-rest and shrinks them away with remnantScale", () => {
    const f = problemVisualFrame({ kind: "torn-rest", progress: 0 });
    expect(f.aclTorn).toBe(1);
    expect(f.recoil).toBe(1);
    expect(f.wispFlare).toBeGreaterThan(0.8);
    expect(f.ghostOpacity).toBe(0);
    expect(f.glideCueOpacity).toBe(0);
    expect(f.meniscusShear).toBe(0);
    expect(f.bruiseFemur).toBe(0);
    expect(f.bruiseTibia).toBe(0);
    expect(problemLabelsFor("torn-rest", f)).toBe(0);

    const rig = createProblemVisuals();
    const fem = rig.root.getObjectByName("acl-femoral-wisps")!;
    const tib = rig.root.getObjectByName("acl-tibial-wisps")!;
    const eye = new Matrix4();

    rig.update({ frame: f, lowerMatrix: eye, opacity: 1, aclOpacity: 1, remnantScale: 1, timeSec: 0 });
    expect(fem.visible).toBe(true);
    expect(tib.visible).toBe(true);
    const fullScale = fem.scale.x;
    const fullDist = fem.position.distanceTo(tib.position);

    rig.update({ frame: f, lowerMatrix: eye, opacity: 1, aclOpacity: 1, remnantScale: 0.45, timeSec: 0 });
    expect(fem.visible).toBe(true);
    expect(fem.scale.x).toBeLessThan(fullScale * 0.55);
    expect(fem.position.distanceTo(tib.position)).toBeGreaterThan(fullDist);

    rig.update({ frame: f, lowerMatrix: eye, opacity: 1, aclOpacity: 1, remnantScale: 0, timeSec: 0 });
    expect(fem.visible).toBe(false);
    expect(tib.visible).toBe(false);
    rig.dispose();
  });
});

describe("where a healthy shin would stop", () => {
  it("runs the torn answer back to the pull and gives the held answer to it", () => {
    for (const input of [{ forward: 0.02, bend: 0.1 }, { forward: 0.08, bend: 0.3 }, { forward: 0.3, bend: 0.25 }]) {
      const torn = respond("torn", input);
      const healthy = respond("healthy", input);
      const stop = healthyStopPose(torn, { slide: 0, twist: 0, bend: 0 });
      expect(stop.bend).toBeCloseTo(torn.bend, 6);
      expect(stop.twist).toBe(0);
      // A pull deep into the torn knee's own stop is only recovered up to the clamp; the held answer is flat there.
      expect(stop.slide).toBeCloseTo(healthy.slide, 3);
      expect(stop.slide).toBeLessThanOrEqual(torn.slide + 1e-9);
    }
  });

  it("builds the same lower-leg matrix as drag.ts, for a pull and for the pivot shift", () => {
    const out = new Matrix4();
    const pose = { slide: 0.05, twist: 0.04, bend: 0.35 };
    jointMatrix(pose.bend, 0, pose.twist, pose.slide, CALIBRATION.pivot[1], out);
    const ref = lowerMatrix(pose);
    out.elements.forEach((v, i) => expect(v).toBeCloseTo(ref.elements[i], 9));

    const ps = pivotShiftPose(0.4 * PIVOT_SHIFT_SECONDS);
    jointMatrix(ps.pose.bend, ps.buckle, ps.pose.twist, ps.pose.slide, CALIBRATION.joint.line, out);
    const pref = pivotShiftMatrix(ps);
    out.elements.forEach((v, i) => expect(v).toBeCloseTo(pref.elements[i], 9));
  });

  it("writes a frame into the one it is given, so a frame loop makes nothing new", () => {
    const out = problemVisualFrame({ kind: "idle", progress: 0 });
    const same = problemVisualFrame({ kind: "injury", progress: 0.5, trigger: "landing" }, CALIBRATION, out);
    expect(same).toBe(out);
    expect(out.aclTorn).toBe(1);
    problemVisualFrame({ kind: "healthy-check", progress: 0 }, CALIBRATION, out);
    expect(out.aclTorn).toBe(0);
    expect(out.trigger).toBeNull();
  });
});
