// Procedural 3D visual storytelling rig for the knee ACL problem chapters (D-028, D-032).
// Mounted inside roots.knee in native knee.glb left-knee pack space (+X lateral, -X medial, +Y superior, +Z anterior)
// so right-knee mirroring (scale.x = -1) works automatically without side-specific math.
// Two-layer split mirrors web/src/body3d/spine/motion.ts: pure scrubbable choreographer + zero-allocation 3D rig.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import {
  CALIBRATION,
  HELD_SHARE,
  INJURY_SECONDS,
  PIVOT_SHIFT_SECONDS,
  SHOW_SECONDS,
  injuryFrame,
  pivotShiftPose,
  respond,
  showInput,
  type Calibration,
  type InjuryFrame,
  type InjuryTrigger,
  type KneeMode,
  type Pose,
} from "../kneeDrag/drag";

export type ProblemVisualKind =
  | "idle"
  | "healthy-check"
  | "injury"
  | "lachman"
  | "pivot-shift"
  | "meniscus-load";

/**
 * What the stage asks of the knee problem visuals for the step that is up, shaped like LumbarPlayback and
 * KneeSurgeryPlayback: `progress` holds it where a slider stands, null lets it play; a new `key` is a new step.
 */
export interface KneeProblemPlayback {
  kind: Exclude<ProblemVisualKind, "idle">;
  progress: number | null;
  trigger?: InjuryTrigger | null;
  key: string;
}

export interface ProblemVisualInput {
  kind: ProblemVisualKind;
  progress: number;
  trigger?: InjuryTrigger | null;
  mode?: KneeMode;
  pose?: Pose;
  injury?: InjuryFrame;
  clunk?: number;
  timeSec?: number;
}

export interface ProblemVisualFrame {
  aclStress: number;
  aclTorn: number;
  bundleShimmer: number;
  recoil: number;
  wispFlare: number;
  ghostOpacity: number;
  glideCueOpacity: number;
  meniscusShear: number;
  forceRibbonOpacity: number;
  bruiseFemur: number;
  bruiseTibia: number;
  clunkPulse: number;
  trigger: InjuryTrigger | null;
}

export interface AclPaintState {
  stress: number;
  torn: boolean;
  bundleShimmer: number;
  timeSec?: number;
}

export type ProblemAnchorId =
  | "knee-acl-tear"
  | "knee-bone-bruise"
  | "knee-meniscus-shear"
  | "knee-tibial-slip";

export interface ProblemVisualsOptions {
  tibiaGeometry?: BufferGeometry | null;
  meniscusBox?: Box3 | null;
  cal?: Calibration;
}

export interface ProblemVisualUpdate {
  frame: ProblemVisualFrame;
  lowerMatrix: Matrix4;
  healthyStopMatrix?: Matrix4 | null;
  opacity: number;
  timeSec?: number;
}

export interface ProblemVisualsRig {
  root: Group;
  update(params: ProblemVisualUpdate): void;
  anchor(id: ProblemAnchorId): Vector3 | null;
  dispose(): void;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

const range = (t: number, a: number, b: number) => smooth((t - a) / Math.max(1e-5, b - a));

const gauss = (u: number, center: number, width: number) => {
  const d = (u - center) / width;
  return Math.exp(-(d * d));
};

const bell = (t: number, a: number, peakA: number, peakB: number, b: number) => {
  if (t <= a || t >= b) return 0;
  if (t < peakA) return range(t, a, peakA);
  if (t <= peakB) return 1;
  return 1 - range(t, peakB, b);
};

function emptyFrame(trigger: InjuryTrigger | null = null): ProblemVisualFrame {
  return {
    aclStress: 0,
    aclTorn: 0,
    bundleShimmer: 0,
    recoil: 0,
    wispFlare: 0,
    ghostOpacity: 0,
    glideCueOpacity: 0,
    meniscusShear: 0,
    forceRibbonOpacity: 0,
    bruiseFemur: 0,
    bruiseTibia: 0,
    clunkPulse: 0,
    trigger,
  };
}

/**
 * Pure deterministic choreographer for knee problem visual channels (D-028, D-032).
 * Depends only on scalar inputs so timeline scrubbing forwards or backwards produces identical visuals.
 */
export function problemVisualFrame(
  input: ProblemVisualInput,
  cal: Calibration = CALIBRATION,
): ProblemVisualFrame {
  const s = clamp01(input.progress);
  const trigger = input.trigger ?? null;
  const maxForward = Math.max(1e-5, cal.clamps.forward);
  const maxTwist = Math.max(1e-5, cal.clamps.twist);

  if (input.kind === "idle") {
    return emptyFrame(null);
  }

  if (input.kind === "healthy-check") {
    const heldMax = Math.max(1e-5, cal.clamps.forward * HELD_SHARE);
    const load = input.pose
      ? clamp01(Math.max(0, input.pose.slide) / heldMax)
      : bell(s, 0.08, 0.32, 0.68, 0.94);
    const wave = 0.5 + 0.5 * Math.sin((input.timeSec ?? s * 2.4) * Math.PI * 1.25);
    return {
      ...emptyFrame(null),
      aclStress: 0.42 * load,
      bundleShimmer: clamp01(0.28 + 0.42 * wave + 0.30 * load),
    };
  }

  if (input.kind === "injury") {
    const inj = input.injury ?? injuryFrame(s * INJURY_SECONDS, cal, trigger);
    const torn = inj.torn ? 1 : 0;
    const recoil = clamp01(inj.recoil);
    const slideNorm = clamp01(Math.max(0, inj.slide) / maxForward);
    // Keeps meniscus shear continuous across s = 0.44 before rising with post-rupture tibial give.
    const shearScale = inj.torn ? 0.35 + 0.50 * smooth(recoil) : 0.35;
    const bruise = clamp01(inj.bruise);
    return {
      aclStress: clamp01(inj.stress),
      aclTorn: torn,
      bundleShimmer: 0,
      recoil,
      wispFlare: inj.torn ? clamp01(0.35 + 0.65 * recoil) : 0,
      ghostOpacity: 0,
      glideCueOpacity: 0,
      meniscusShear: clamp01(slideNorm * shearScale),
      forceRibbonOpacity: bell(s, 0.06, 0.20, 0.42, 0.56),
      bruiseFemur: bruise,
      bruiseTibia: bruise,
      clunkPulse: 0,
      trigger,
    };
  }

  if (input.kind === "lachman") {
    const pose = input.pose ?? respond("torn", showInput(s * SHOW_SECONDS, cal), cal);
    const slideNorm = clamp01(Math.max(0, pose.slide) / maxForward);
    // Gives the healthy-stop ghost a quiet baseline once sliding passes 15% so the contrast reads early.
    const ghostOpacity = slideNorm <= 0.02
      ? 0
      : clamp01(0.24 * range(slideNorm, 0.02, 0.15) + 0.76 * smooth(slideNorm));
    const excess = clamp01((slideNorm - HELD_SHARE) / Math.max(1e-5, 1 - HELD_SHARE));
    return {
      aclStress: 0,
      aclTorn: 1,
      bundleShimmer: 0,
      recoil: 1,
      wispFlare: 0.85,
      ghostOpacity,
      glideCueOpacity: smooth(excess),
      meniscusShear: smooth(clamp01(slideNorm * 1.05)),
      forceRibbonOpacity: 0,
      bruiseFemur: 0,
      bruiseTibia: 0,
      clunkPulse: 0,
      trigger: null,
    };
  }

  if (input.kind === "pivot-shift") {
    const ps = input.pose === undefined || input.clunk === undefined
      ? pivotShiftPose(s * PIVOT_SHIFT_SECONDS, cal)
      : null;
    const pose = input.pose ?? ps!.pose;
    const clunk = clamp01(input.clunk ?? ps!.clunk);
    const slideNorm = clamp01(Math.max(0, pose.slide) / maxForward);
    const twistNorm = clamp01(Math.max(0, pose.twist) / maxTwist);
    const sublux = clamp01(0.55 * slideNorm + 0.45 * twistNorm);
    const subluxSmooth = smooth(sublux);
    return {
      aclStress: 0,
      aclTorn: 1,
      bundleShimmer: 0,
      recoil: 1,
      wispFlare: 0.85,
      ghostOpacity: clamp01(Math.max(subluxSmooth, clunk * 0.45)),
      glideCueOpacity: clamp01(smooth(range(sublux, 0.14, 0.85)) + 0.35 * clunk),
      meniscusShear: clamp01(subluxSmooth * 0.88 + clunk * 0.25),
      forceRibbonOpacity: 0,
      bruiseFemur: 0,
      bruiseTibia: 0,
      clunkPulse: clunk,
      trigger: null,
    };
  }

  // "meniscus-load": isolates posterior-horn brake-stop shear under load.
  const load = input.pose
    ? smooth(clamp01(Math.max(0, input.pose.slide) / maxForward))
    : bell(s, 0.04, 0.28, 0.72, 0.96);
  const isTorn = input.mode === "torn";
  return {
    aclStress: 0,
    aclTorn: isTorn ? 1 : 0,
    bundleShimmer: 0,
    recoil: isTorn ? 1 : 0,
    wispFlare: isTorn ? 0.85 : 0,
    ghostOpacity: 0,
    glideCueOpacity: 0,
    meniscusShear: load,
    forceRibbonOpacity: 0,
    bruiseFemur: 0,
    bruiseTibia: 0,
    clunkPulse: 0,
    trigger: null,
  };
}

// Pastel-backdrop PBR palette constants (pre-allocated to keep per-frame loops allocation-free).
const ACL_IVORY = new Color("#f2e5cb");
const ACL_SHIMMER = new Color("#f2d583");
const ACL_AMBER = new Color("#f59e0b");
const ACL_CORAL = new Color("#ee3f32");

const MENISCUS_AMBER = new Color("#f59e0b");
const MENISCUS_CORAL = new Color("#ee3f32");
const MENISCUS_EMISSIVE = new Color("#c23b1e");

const RIBBON_INDIGO = new Color("#6c5ce7");
const RIBBON_CORAL = new Color("#ee4334");
const RIBBON_EMISSIVE_INDIGO = new Color("#4839b5");
const RIBBON_EMISSIVE_CORAL = new Color("#b82418");

const GLIDE_TEAL = new Color("#4ea8de");
const GLIDE_CLUNK = new Color("#ff7a52");
const GLIDE_EMISSIVE_TEAL = new Color("#2b7db8");
const GLIDE_EMISSIVE_CLUNK = new Color("#c94324");

const SCRATCH_COLOR = new Color();
const SCRATCH_V1 = new Vector3();
const SCRATCH_V2 = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * Ensures an RGB vertex-color attribute exists on an ACL mesh so PBR shading stays intact
 * instead of replacing the ligament with an unlit flat red overlay.
 */
export function ensureAclVertexColors(geometry: BufferGeometry): Float32Array {
  const pos = geometry.getAttribute("position") as BufferAttribute | undefined;
  const count = pos ? pos.count : 0;
  const existing = geometry.getAttribute("color") as BufferAttribute | undefined;
  if (existing && existing.itemSize === 3 && existing.count === count && existing.array instanceof Float32Array) {
    return existing.array;
  }
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const k = i * 3;
    colors[k] = ACL_IVORY.r;
    colors[k + 1] = ACL_IVORY.g;
    colors[k + 2] = ACL_IVORY.b;
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return colors;
}

/**
 * Paints ACL vertex colors in-place along normalized femur-to-tibia coordinate `along` (0..1):
 * calm pearlescent ivory at rest with optional AM/PL bundle shimmer, mid-substance Gaussian
 * amber-to-coral stress hotspot prior to rupture, and inflamed frayed tear tips with calm bone ends once torn.
 */
export function paintAclVertexColors(
  geometry: BufferGeometry,
  along: ArrayLike<number>,
  state: AclPaintState,
): void {
  const colors = ensureAclVertexColors(geometry);
  const attr = geometry.getAttribute("color") as BufferAttribute;
  const count = Math.min(attr.count, along.length);
  const stress = clamp01(state.stress);
  const shimmer = clamp01(state.bundleShimmer);
  const timeSec = state.timeSec ?? 0;

  for (let i = 0; i < count; i++) {
    const u = clamp01(along[i]);
    if (state.torn) {
      // Taper inflammation off near bone attachments so only the frayed mid-substance tear tips redden.
      const attachMask = range(u, 0.12, 0.24) * (1 - range(u, 0.76, 0.88));
      const tearHot = gauss(u, 0.50, 0.24) * attachMask;
      SCRATCH_COLOR.copy(ACL_IVORY).lerp(ACL_CORAL, tearHot);
    } else {
      SCRATCH_COLOR.copy(ACL_IVORY);
      if (shimmer > 0) {
        const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 3.0 - timeSec * 3.6);
        SCRATCH_COLOR.lerp(ACL_SHIMMER, shimmer * (0.28 + 0.42 * wave));
      }
      if (stress > 0) {
        const hot = clamp01(gauss(u, 0.50, 0.18) * stress);
        if (hot <= 0.5) {
          SCRATCH_COLOR.lerp(ACL_AMBER, hot * 2);
        } else {
          SCRATCH_COLOR.copy(ACL_AMBER).lerp(ACL_CORAL, (hot - 0.5) * 2);
        }
      }
    }
    const k = i * 3;
    colors[k] = SCRATCH_COLOR.r;
    colors[k + 1] = SCRATCH_COLOR.g;
    colors[k + 2] = SCRATCH_COLOR.b;
  }
  attr.needsUpdate = true;
}

function createArrowRibbon(
  points: readonly Vector3[],
  tubeRadius: number,
  headRadius: number,
  headLength: number,
  material: MeshStandardMaterial,
  renderOrder: number,
  ownedGeometries: BufferGeometry[],
): { group: Group; tip: Mesh } {
  const group = new Group();
  const curve = new CatmullRomCurve3([...points]);
  const tubeGeo = new TubeGeometry(curve, 24, tubeRadius, 10, false);
  ownedGeometries.push(tubeGeo);
  const shaft = new Mesh(tubeGeo, material);
  shaft.renderOrder = renderOrder;

  const coneGeo = new ConeGeometry(headRadius, headLength, 14);
  ownedGeometries.push(coneGeo);
  const tip = new Mesh(coneGeo, material);
  const end = curve.getPoint(1);
  const tangent = curve.getTangent(1).normalize();
  tip.position.copy(end).addScaledVector(tangent, headLength * 0.35);
  tip.quaternion.setFromUnitVectors(UP, tangent);
  tip.renderOrder = renderOrder;

  group.add(shaft, tip);
  return { group, tip };
}

function buildWispCluster(
  axisDir: Vector3,
  material: MeshStandardMaterial,
  ownedGeometries: BufferGeometry[],
  seedOffset: number,
): Group {
  const group = new Group();
  const dir = axisDir.clone().normalize();
  // Build an orthonormal frame around the ligament axis so frayed strands splay cleanly into the tear gap.
  const ref = Math.abs(dir.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const uAxis = new Vector3().crossVectors(dir, ref).normalize();
  const vAxis = new Vector3().crossVectors(dir, uAxis).normalize();

  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + seedOffset;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const len = 0.044 + (i % 2) * 0.015;
    const spread = 0.018 + ((i + 1) % 2) * 0.008;
    const radial = new Vector3()
      .addScaledVector(uAxis, cos)
      .addScaledVector(vAxis, sin);
    const curl = new Vector3()
      .addScaledVector(uAxis, -sin)
      .addScaledVector(vAxis, cos);

    const p0 = radial.clone().multiplyScalar(0.007);
    const p1 = dir.clone().multiplyScalar(len * 0.45).addScaledVector(radial, spread * 0.65).addScaledVector(curl, 0.004);
    const p2 = dir.clone().multiplyScalar(len).addScaledVector(radial, spread).addScaledVector(curl, -0.005);

    const curve = new CatmullRomCurve3([p0, p1, p2]);
    const geo = new TubeGeometry(curve, 12, 0.0044 - i * 0.00025, 7, false);
    ownedGeometries.push(geo);
    const mesh = new Mesh(geo, material);
    mesh.renderOrder = 2;
    group.add(mesh);
  }
  return group;
}

function resolveMeniscusAnchor(meniscusBox?: Box3 | null): Vector3 {
  if (!meniscusBox || meniscusBox.isEmpty()) {
    return new Vector3(-0.16, -0.21, -0.14);
  }
  const center = meniscusBox.getCenter(new Vector3());
  const size = meniscusBox.getSize(new Vector3());
  // Combined menisci boxes span both compartments (>0.30 wide); isolate the medial (-X) posterior horn.
  const x = size.x > 0.30 ? meniscusBox.min.x + size.x * 0.22 : center.x;
  const z = meniscusBox.min.z + size.z * 0.28;
  return new Vector3(x, center.y, z);
}

/**
 * Builds the zero-allocation 3D visual storytelling rig mounted inside `roots.knee` (D-028, D-032).
 * All created geometries and materials are tracked and cleaned up by `dispose()`; borrowed `tibiaGeometry`
 * is never cloned or disposed.
 */
export function createProblemVisuals(opts: ProblemVisualsOptions = {}): ProblemVisualsRig {
  const cal = opts.cal ?? CALIBRATION;
  const ownedGeometries: BufferGeometry[] = [];
  const ownedMaterials: MeshStandardMaterial[] = [];

  const root = new Group();
  root.name = "knee-problem-visuals";

  const tibialGroup = new Group();
  tibialGroup.name = "knee-problem-tibial";
  tibialGroup.matrixAutoUpdate = false;
  root.add(tibialGroup);

  // 1. Frayed collagen wisps: 4 femoral strands on thigh + 4 tibial strands tracking lowerMatrix.
  const femurEnd = new Vector3(...cal.acl.femur);
  const tibiaEnd = new Vector3(...cal.acl.tibia);
  const femurToTibia = tibiaEnd.clone().sub(femurEnd);
  const tibiaToFemur = femurEnd.clone().sub(tibiaEnd);

  const wispMaterial = new MeshStandardMaterial({
    color: "#ee5a44",
    emissive: new Color("#a82216"),
    emissiveIntensity: 0.34,
    roughness: 0.42,
    metalness: 0.04,
    transparent: true,
    opacity: 0,
    depthTest: true,
    depthWrite: true,
  });
  ownedMaterials.push(wispMaterial);

  const femoralWispGroup = buildWispCluster(femurToTibia, wispMaterial, ownedGeometries, 0.35);
  femoralWispGroup.name = "acl-femoral-wisps";
  femoralWispGroup.visible = false;
  root.add(femoralWispGroup);

  const tibialWispGroup = buildWispCluster(tibiaToFemur, wispMaterial, ownedGeometries, 1.15);
  tibialWispGroup.name = "acl-tibial-wisps";
  tibialWispGroup.visible = false;
  tibialGroup.add(tibialWispGroup);

  // 2. Healthy-stop ghost tibia (borrows geometry without cloning) + anterior-glide chevron arc.
  const ghostMaterial = new MeshStandardMaterial({
    color: "#7cc4e8",
    emissive: new Color("#4ea8de"),
    emissiveIntensity: 0.24,
    roughness: 0.30,
    metalness: 0.05,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(ghostMaterial);

  let ghostTibia: Mesh | null = null;
  if (opts.tibiaGeometry) {
    ghostTibia = new Mesh(opts.tibiaGeometry, ghostMaterial);
    ghostTibia.name = "healthy-stop-ghost-tibia";
    ghostTibia.matrixAutoUpdate = false;
    ghostTibia.renderOrder = 3;
    ghostTibia.visible = false;
    root.add(ghostTibia);
  }

  const glideMaterial = new MeshStandardMaterial({
    color: GLIDE_TEAL.clone(),
    emissive: GLIDE_EMISSIVE_TEAL.clone(),
    emissiveIntensity: 0.36,
    roughness: 0.32,
    metalness: 0.06,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(glideMaterial);

  const glideY = cal.joint.line - 0.03;
  const { group: glideGroup, tip: glideTip } = createArrowRibbon(
    [
      new Vector3(0.24, glideY, 0.04),
      new Vector3(0.26, glideY - 0.008, 0.14),
      new Vector3(0.24, glideY - 0.014, 0.24),
    ],
    0.011,
    0.025,
    0.052,
    glideMaterial,
    3,
    ownedGeometries,
  );
  glideGroup.name = "anterior-glide-cue";
  glideGroup.visible = false;
  root.add(glideGroup);

  const clunkMaterial = new MeshStandardMaterial({
    color: "#ff7a52",
    emissive: new Color("#d94426"),
    emissiveIntensity: 0.52,
    roughness: 0.35,
    metalness: 0.04,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(clunkMaterial);

  const clunkGeo = new TorusGeometry(0.052, 0.009, 10, 24);
  ownedGeometries.push(clunkGeo);
  const clunkRing = new Mesh(clunkGeo, clunkMaterial);
  clunkRing.name = "pivot-shift-clunk-ring";
  clunkRing.position.set(0.25, cal.joint.line - 0.02, 0.12);
  clunkRing.rotation.y = Math.PI * 0.42;
  clunkRing.renderOrder = 3;
  clunkRing.visible = false;
  root.add(clunkRing);

  // 3. Medial meniscus posterior-horn brake-stop shear highlight (tracks tibia inside tibialGroup).
  const meniscusAnchor = resolveMeniscusAnchor(opts.meniscusBox);
  const meniscusGroup = new Group();
  meniscusGroup.name = "meniscus-posterior-horn-shear";
  meniscusGroup.position.copy(meniscusAnchor);
  meniscusGroup.visible = false;
  tibialGroup.add(meniscusGroup);

  const meniscusCoreMat = new MeshStandardMaterial({
    color: MENISCUS_AMBER.clone(),
    emissive: MENISCUS_EMISSIVE.clone(),
    emissiveIntensity: 0.36,
    roughness: 0.36,
    metalness: 0.04,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  const meniscusHaloMat = new MeshStandardMaterial({
    color: MENISCUS_AMBER.clone(),
    emissive: MENISCUS_EMISSIVE.clone(),
    emissiveIntensity: 0.36,
    roughness: 0.48,
    metalness: 0.02,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(meniscusCoreMat, meniscusHaloMat);

  const crescentGeo = new TorusGeometry(0.068, 0.014, 12, 24, Math.PI * 0.85);
  crescentGeo.rotateX(Math.PI / 2);
  crescentGeo.rotateY(Math.PI * 0.72);
  ownedGeometries.push(crescentGeo);
  const meniscusCrescent = new Mesh(crescentGeo, meniscusCoreMat);
  meniscusCrescent.renderOrder = 3;

  const meniscusHaloGeo = new SphereGeometry(0.082, 18, 14);
  ownedGeometries.push(meniscusHaloGeo);
  const meniscusHalo = new Mesh(meniscusHaloGeo, meniscusHaloMat);
  meniscusHalo.scale.set(1.15, 0.42, 0.95);
  meniscusHalo.renderOrder = 3;

  meniscusGroup.add(meniscusCrescent, meniscusHalo);

  // 4. Architectural 3D force ribbons for turning, landing, and contact mechanisms (D-032).
  const ribbonMaterial = new MeshStandardMaterial({
    color: RIBBON_INDIGO.clone(),
    emissive: RIBBON_EMISSIVE_INDIGO.clone(),
    emissiveIntensity: 0.34,
    roughness: 0.34,
    metalness: 0.06,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(ribbonMaterial);

  const { group: turningRibbon } = createArrowRibbon(
    [
      new Vector3(0.28, -0.24, 0.18),
      new Vector3(0.04, -0.24, 0.30),
      new Vector3(-0.22, -0.24, 0.18),
    ],
    0.013,
    0.030,
    0.062,
    ribbonMaterial,
    3,
    ownedGeometries,
  );
  turningRibbon.name = "force-ribbon-turning";
  turningRibbon.visible = false;
  root.add(turningRibbon);

  const landingRibbon = new Group();
  landingRibbon.name = "force-ribbon-landing";
  const { group: landingAxial } = createArrowRibbon(
    [
      new Vector3(0.22, 0.44, -0.02),
      new Vector3(0.24, 0.24, -0.03),
      new Vector3(0.25, 0.06, -0.04),
    ],
    0.014,
    0.032,
    0.064,
    ribbonMaterial,
    3,
    ownedGeometries,
  );
  const { group: landingShear } = createArrowRibbon(
    [
      new Vector3(0.16, -0.26, -0.02),
      new Vector3(0.18, -0.26, 0.08),
      new Vector3(0.18, -0.26, 0.18),
    ],
    0.010,
    0.023,
    0.048,
    ribbonMaterial,
    3,
    ownedGeometries,
  );
  landingRibbon.add(landingAxial, landingShear);
  landingRibbon.visible = false;
  root.add(landingRibbon);

  const { group: contactRibbon } = createArrowRibbon(
    [
      new Vector3(0.56, -0.04, 0.02),
      new Vector3(0.42, -0.05, 0.01),
      new Vector3(0.28, -0.06, 0.00),
    ],
    0.015,
    0.034,
    0.066,
    ribbonMaterial,
    3,
    ownedGeometries,
  );
  contactRibbon.name = "force-ribbon-contact";
  contactRibbon.visible = false;
  root.add(contactRibbon);

  // 5. Layered radial-falloff lateral kissing bone-bruise edema patches (femoral + tibial).
  const bruiseCoreGeo = new SphereGeometry(0.052, 18, 14);
  const bruiseHaloGeo = new SphereGeometry(0.092, 18, 14);
  ownedGeometries.push(bruiseCoreGeo, bruiseHaloGeo);

  const makeBruiseSite = (name: string, pos: [number, number, number]) => {
    const coreMat = new MeshStandardMaterial({
      color: "#ee4334",
      emissive: new Color("#c42216"),
      emissiveIntensity: 0.44,
      roughness: 0.42,
      metalness: 0.02,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
    });
    const haloMat = new MeshStandardMaterial({
      color: "#ff6b4a",
      emissive: new Color("#e04328"),
      emissiveIntensity: 0.30,
      roughness: 0.50,
      metalness: 0.02,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
    });
    ownedMaterials.push(coreMat, haloMat);

    const group = new Group();
    group.name = name;
    group.position.set(pos[0], pos[1], pos[2]);
    group.visible = false;

    const core = new Mesh(bruiseCoreGeo, coreMat);
    core.scale.set(0.85, 0.95, 1.05);
    core.renderOrder = 3;

    const halo = new Mesh(bruiseHaloGeo, haloMat);
    halo.scale.set(0.88, 0.96, 1.08);
    halo.renderOrder = 3;

    group.add(core, halo);
    return { group, coreMat, haloMat };
  };

  const femurBruise = makeBruiseSite("bone-bruise-femur", [0.26, -0.06, -0.04]);
  root.add(femurBruise.group);

  const tibiaBruise = makeBruiseSite("bone-bruise-tibia", [0.26, -0.18, -0.10]);
  tibialGroup.add(tibiaBruise.group);

  let lastOpacity = 0;

  return {
    root,

    update(params: ProblemVisualUpdate) {
      const { frame, lowerMatrix, healthyStopMatrix } = params;
      const opacity = clamp01(params.opacity);
      const timeSec = params.timeSec ?? 0;
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
      lastOpacity = opacity;

      tibialGroup.matrix.copy(lowerMatrix);
      tibialGroup.matrixWorldNeedsUpdate = true;

      // 1. Frayed collagen wisps retract along ACL axis and flare smoothly with wispFlare.
      const wispAlpha = clamp01(frame.aclTorn * frame.wispFlare * opacity);
      const showWisps = wispAlpha > 0.005;
      wispMaterial.opacity = wispAlpha;
      femoralWispGroup.visible = showWisps;
      tibialWispGroup.visible = showWisps;
      if (showWisps) {
        const recoil = clamp01(frame.recoil);
        // Starts at mid-substance (0.50) at split and retracts to STUMP_SHRINK tip (~0.36).
        const stumpU = 0.50 - 0.14 * recoil;
        femoralWispGroup.position.copy(femurEnd).lerp(tibiaEnd, stumpU);
        tibialWispGroup.position.copy(tibiaEnd).lerp(femurEnd, stumpU);
        const flareScale = 0.35 + 0.65 * clamp01(frame.wispFlare);
        const breath = 1 + 0.03 * Math.sin(timeSec * 3.1);
        femoralWispGroup.scale.setScalar(flareScale * breath);
        tibialWispGroup.scale.setScalar(flareScale * breath);
      }

      // 2. Healthy-stop ghost tibia + anterior-glide chevron cue + pivot-shift clunk ring.
      const ghostAlpha = 0.16 * clamp01(frame.ghostOpacity) * opacity;
      if (ghostTibia) {
        const showGhost = Boolean(healthyStopMatrix) && ghostAlpha > 0.002;
        ghostTibia.visible = showGhost;
        if (showGhost && healthyStopMatrix) {
          ghostTibia.matrix.copy(healthyStopMatrix);
          ghostTibia.matrixWorldNeedsUpdate = true;
          ghostMaterial.opacity = ghostAlpha;
        }
      }

      const clunk = clamp01(frame.clunkPulse);
      const glideAlpha = 0.84 * clamp01(frame.glideCueOpacity) * opacity;
      const showGlide = glideAlpha > 0.005;
      glideGroup.visible = showGlide;
      if (showGlide) {
        glideMaterial.color.copy(GLIDE_TEAL).lerp(GLIDE_CLUNK, clunk * 0.85);
        glideMaterial.emissive.copy(GLIDE_EMISSIVE_TEAL).lerp(GLIDE_EMISSIVE_CLUNK, clunk * 0.85);
        glideMaterial.emissiveIntensity = 0.36 + 0.28 * clunk;
        glideMaterial.opacity = glideAlpha;
        const glideLen = 0.72 + 0.32 * clamp01(frame.glideCueOpacity) + 0.14 * clunk;
        glideGroup.scale.set(1 + 0.12 * clunk, 1 + 0.12 * clunk, glideLen);
      }

      const clunkAlpha = 0.72 * clunk * opacity;
      clunkRing.visible = clunkAlpha > 0.005;
      if (clunkRing.visible) {
        clunkMaterial.opacity = clunkAlpha;
        clunkRing.scale.setScalar(0.75 + 0.45 * clunk);
      }

      // 3. Medial meniscus posterior-horn brake-stop shear highlight.
      const shear = clamp01(frame.meniscusShear);
      const meniscusAlpha = 0.78 * shear * opacity;
      meniscusGroup.visible = meniscusAlpha > 0.005;
      if (meniscusGroup.visible) {
        meniscusCoreMat.color.copy(MENISCUS_AMBER).lerp(MENISCUS_CORAL, shear);
        meniscusHaloMat.color.copy(meniscusCoreMat.color);
        const emissiveBoost = 0.36 + 0.16 * shear * (0.9 + 0.1 * pulse);
        meniscusCoreMat.emissiveIntensity = emissiveBoost;
        meniscusHaloMat.emissiveIntensity = emissiveBoost * 0.85;
        meniscusCoreMat.opacity = meniscusAlpha;
        meniscusHaloMat.opacity = 0.26 * shear * opacity;
        const hoopStrain = 1 + 0.14 * shear;
        const axialSquash = 1 - 0.10 * shear;
        meniscusGroup.scale.set(hoopStrain, axialSquash, hoopStrain);
      }

      // 4. Architectural 3D force ribbons (dissolve cleanly as rupture hits).
      const ribbonBase = clamp01(frame.forceRibbonOpacity) * opacity;
      const showRibbons = ribbonBase > 0.005;
      if (showRibbons) {
        const stress = clamp01(frame.aclStress);
        ribbonMaterial.color.copy(RIBBON_INDIGO).lerp(RIBBON_CORAL, stress);
        ribbonMaterial.emissive.copy(RIBBON_EMISSIVE_INDIGO).lerp(RIBBON_EMISSIVE_CORAL, stress);
        ribbonMaterial.emissiveIntensity = 0.34 + 0.18 * stress;
        const isPair = frame.trigger === null;
        ribbonMaterial.opacity = (isPair ? 0.62 : 0.82) * ribbonBase;
        const ribbonScale = 0.90 + 0.12 * stress;
        turningRibbon.visible = isPair || frame.trigger === "turning";
        landingRibbon.visible = frame.trigger === "landing";
        contactRibbon.visible = isPair || frame.trigger === "contact";
        turningRibbon.scale.setScalar(ribbonScale);
        landingRibbon.scale.setScalar(ribbonScale);
        contactRibbon.scale.setScalar(ribbonScale);
      } else {
        turningRibbon.visible = false;
        landingRibbon.visible = false;
        contactRibbon.visible = false;
      }

      // 5. Layered lateral kissing bone-bruise edema patches.
      const fBruise = clamp01(frame.bruiseFemur);
      const showFBruise = fBruise * opacity > 0.005;
      femurBruise.group.visible = showFBruise;
      if (showFBruise) {
        femurBruise.coreMat.opacity = 0.48 * fBruise * opacity * (0.88 + 0.12 * pulse);
        femurBruise.haloMat.opacity = 0.20 * fBruise * opacity * (0.85 + 0.15 * pulse);
        femurBruise.group.scale.setScalar(0.78 + 0.22 * fBruise + 0.04 * pulse);
      }

      const tBruise = clamp01(frame.bruiseTibia);
      const showTBruise = tBruise * opacity > 0.005;
      tibiaBruise.group.visible = showTBruise;
      if (showTBruise) {
        tibiaBruise.coreMat.opacity = 0.48 * tBruise * opacity * (0.88 + 0.12 * pulse);
        tibiaBruise.haloMat.opacity = 0.20 * tBruise * opacity * (0.85 + 0.15 * pulse);
        tibiaBruise.group.scale.setScalar(0.78 + 0.22 * tBruise + 0.04 * pulse);
      }
    },

    anchor(id: ProblemAnchorId): Vector3 | null {
      if (!root.visible || lastOpacity <= 0.02) return null;
      if (id === "knee-acl-tear") {
        if (!femoralWispGroup.visible || wispMaterial.opacity <= 0.15) return null;
        femoralWispGroup.getWorldPosition(SCRATCH_V1);
        tibialWispGroup.getWorldPosition(SCRATCH_V2);
        return new Vector3().addVectors(SCRATCH_V1, SCRATCH_V2).multiplyScalar(0.5);
      }
      if (id === "knee-bone-bruise") {
        if (!femurBruise.group.visible || femurBruise.coreMat.opacity <= 0.08) return null;
        return femurBruise.group.getWorldPosition(new Vector3());
      }
      if (id === "knee-meniscus-shear") {
        if (!meniscusGroup.visible || meniscusCoreMat.opacity <= 0.08) return null;
        return meniscusGroup.getWorldPosition(new Vector3());
      }
      if (id === "knee-tibial-slip") {
        const glideActive = glideGroup.visible && glideMaterial.opacity > 0.08;
        const ghostActive = Boolean(ghostTibia?.visible && ghostMaterial.opacity > 0.02);
        if (!glideActive && !ghostActive) return null;
        return glideTip.getWorldPosition(new Vector3());
      }
      return null;
    },

    dispose() {
      root.removeFromParent();
      for (const geo of ownedGeometries) geo.dispose();
      for (const mat of ownedMaterials) mat.dispose();
    },
  };
}
