// What the knee problem shows over the stage's own knee (D-028, D-032): the torn ends of the ACL, where a
// healthy shin would have stopped, the force of the injury, the bruise it leaves in the bone and the menisci
// a knee that keeps giving way puts at risk (Q-023). Built in knee.glb's own space (+x the outer side of a left knee, +y up, +z the
// front) inside the knee's root, so a right knee mirrors with it. Two layers, as spine/motion.ts: a pure
// choreographer that is a function of where the knee stands, and a rig that only draws what it is handed.
import {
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
  softStop,
  tornShare,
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
 * KneeSurgeryPlayback. It names the step and gates the labels; where the knee stands comes from the shin.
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
  /** 1 the instant the ligament gives way, fading out as its ends spring back. */
  snapFlash: number;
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
  | "knee-tibial-slip"
  | "knee-healthy-stop"
  | "knee-acl-intact"
  | "knee-acl-hold";

export interface ProblemVisualsOptions {
  /** The knee's tibia, borrowed for the healthy-stop ghost: never cloned, never disposed here. */
  tibiaGeometry?: BufferGeometry | null;
  /** The menisci in the knee's own space: their back halves are copied once to light up while the knee gives way. */
  meniscusGeometry?: BufferGeometry | null;
  lateralMeniscusGeometry?: BufferGeometry | null;
  cal?: Calibration;
}

export interface ProblemVisualUpdate {
  frame: ProblemVisualFrame;
  lowerMatrix: Matrix4;
  healthyStopMatrix?: Matrix4 | null;
  opacity: number;
  /** How much of the ACL itself is shown: its frayed ends go with it. */
  aclOpacity?: number;
  timeSec?: number;
}

export interface ProblemVisualsRig {
  root: Group;
  update(params: ProblemVisualUpdate): void;
  /** Where the named thing is in the world, written into `out` when given, or null while it is not shown. */
  anchor(id: ProblemAnchorId, out?: Vector3): Vector3 | null;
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
  return resetFrame({} as ProblemVisualFrame, trigger);
}

function resetFrame(out: ProblemVisualFrame, trigger: InjuryTrigger | null): ProblemVisualFrame {
  out.aclStress = 0;
  out.aclTorn = 0;
  out.bundleShimmer = 0;
  out.recoil = 0;
  out.wispFlare = 0;
  out.snapFlash = 0;
  out.ghostOpacity = 0;
  out.glideCueOpacity = 0;
  out.meniscusShear = 0;
  out.forceRibbonOpacity = 0;
  out.bruiseFemur = 0;
  out.bruiseTibia = 0;
  out.clunkPulse = 0;
  out.trigger = trigger;
  return out;
}

/** The torn ligament as it rests once it has sprung back: its frayed ends out, nothing else. */
function tornAtRest(out: ProblemVisualFrame): ProblemVisualFrame {
  out.aclTorn = 1;
  out.recoil = 1;
  out.wispFlare = 0.85;
  return out;
}

/**
 * The problem's visual channels for one moment (D-028, D-032). A function of where the knee stands only, so
 * the slider shows the same picture going forwards or backwards as the knee does playing. Written into `out`
 * when given, so a frame loop makes nothing new.
 */
export function problemVisualFrame(
  input: ProblemVisualInput,
  cal: Calibration = CALIBRATION,
  out: ProblemVisualFrame = emptyFrame(),
): ProblemVisualFrame {
  const s = clamp01(input.progress);
  const trigger = input.trigger ?? null;
  const maxForward = Math.max(1e-5, cal.clamps.forward);
  const maxTwist = Math.max(1e-5, cal.clamps.twist);
  resetFrame(out, null);

  if (input.kind === "idle") return out;

  if (input.kind === "healthy-check") {
    const heldMax = Math.max(1e-5, cal.clamps.forward * HELD_SHARE);
    const load = input.pose
      ? clamp01(Math.max(0, input.pose.slide) / heldMax)
      : bell(s, 0.08, 0.32, 0.68, 0.94);
    const wave = 0.5 + 0.5 * Math.sin((input.timeSec ?? s * 2.4) * Math.PI * 1.25);
    out.aclStress = 0.42 * load;
    out.bundleShimmer = clamp01(0.28 + 0.42 * wave + 0.30 * load);
    // The pull on the shin, which the ligament answers: it shows the pull, the shin barely goes.
    out.glideCueOpacity = 0.7 * smooth(load);
    return out;
  }

  if (input.kind === "injury") {
    const inj = input.injury ?? injuryFrame(s * INJURY_SECONDS, cal, trigger);
    const recoil = clamp01(inj.recoil);
    const bruise = clamp01(inj.bruise);
    out.aclStress = clamp01(inj.stress);
    out.aclTorn = inj.torn ? 1 : 0;
    out.recoil = recoil;
    // Ease peak post-rupture flare smoothly down to tornAtRest's 0.85 so Step 2 flows into Step 3 without a pop (D-032).
    const settleWisp = 1 - 0.15 * range(s, 0.72, 0.96);
    out.wispFlare = inj.torn ? clamp01((0.35 + 0.65 * recoil) * settleWisp) : 0;
    out.snapFlash = inj.torn ? 1 - range(s, 0.44, 0.58) : 0;
    // The meniscus is the next chapter's point; while the ligament tears it would only blur the picture.
    out.meniscusShear = 0;
    out.forceRibbonOpacity = bell(s, 0.06, 0.20, 0.42, 0.56);
    out.bruiseFemur = bruise;
    out.bruiseTibia = bruise;
    out.trigger = trigger;
    return out;
  }

  if (input.kind === "lachman") {
    const pose = input.pose ?? respond("torn", showInput(s * SHOW_SECONDS, cal), cal);
    const slideNorm = clamp01(Math.max(0, pose.slide) / maxForward);
    // Gives the healthy-stop ghost a quiet baseline once sliding passes 15% so the contrast reads early.
    out.ghostOpacity = slideNorm <= 0.02
      ? 0
      : clamp01(0.24 * range(slideNorm, 0.02, 0.15) + 0.76 * smooth(slideNorm));
    // The arrow ramps early as the shin approaches and passes where a held ligament would stop it, so mid-pull reads clearly (D-028).
    out.glideCueOpacity = range(slideNorm, HELD_SHARE * 0.55, HELD_SHARE + 0.22);
    // The menisci stay quiet: their sentence is about a knee that keeps giving way, which is the pivot shift,
    // and lit here beside the torn ends they read as more of the ACL ("risk-instability", Q-023).
    out.meniscusShear = 0;
    return tornAtRest(out);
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
    out.ghostOpacity = subluxSmooth;
    // The arrow says forward; as the shin drops back it eases away cleanly.
    out.glideCueOpacity = smooth(range(sublux, 0.14, 0.85));
    // Warm amber pinch warning cools down gradually after reduction instead of flashing and popping off like a snap (D-028, D-040).
    const meniscusTail = 0.72 * bell(s, 0.12, 0.32, 0.56, 0.90);
    out.meniscusShear = clamp01(Math.max(subluxSmooth * 0.85, meniscusTail));
    out.clunkPulse = clunk;
    return tornAtRest(out);
  }

  // "meniscus-load": the menisci alone, lit as the shin is pulled ("risk-instability" only, Q-023).
  out.meniscusShear = input.pose
    ? smooth(clamp01(Math.max(0, input.pose.slide) / maxForward))
    : bell(s, 0.04, 0.28, 0.72, 0.96);
  return input.mode === "torn" ? tornAtRest(out) : out;
}

/** Each of the problem's labels as one bit, so a frame can say which of them may show. */
export const PROBLEM_LABEL_BITS: Readonly<Record<ProblemAnchorId, number>> = {
  "knee-acl-tear": 1,
  "knee-bone-bruise": 2,
  "knee-meniscus-shear": 4,
  "knee-tibial-slip": 8,
  "knee-healthy-stop": 16,
  "knee-acl-intact": 32,
  "knee-acl-hold": 64,
};

/**
 * The problem's labels that may show for what is drawn, as bits of PROBLEM_LABEL_BITS, never more than two:
 * the intact ACL at rest and under load; the tear and its bruise as it happens; on the torn pull the slide
 * and where a healthy knee stops (falling back to the tear at rest so the step is never unlabeled); in the
 * pivot shift the slip and the menisci it puts at risk ("risk-instability", Q-023, D-028).
 */
export function problemLabelsFor(kind: ProblemVisualKind, f: ProblemVisualFrame): number {
  if (kind === "idle") return 0;
  if (kind === "healthy-check") return f.aclStress >= 0.08 ? 64 : 32;
  const tear = f.aclTorn >= 0.5 && f.wispFlare > 0.3 ? 1 : 0;
  if (kind === "injury") {
    if (f.aclTorn < 0.5) return 32;
    return tear | (tear && f.bruiseFemur > 0.18 ? 2 : 0);
  }
  if (kind === "meniscus-load") return f.meniscusShear > 0.25 ? 4 : 0;
  if (kind === "lachman") {
    const slide = (f.glideCueOpacity > 0.10 ? 8 : 0) | (f.ghostOpacity > 0.15 ? 16 : 0);
    return slide || tear;
  }
  // In the pivot shift the slip is named while the arrow says forward; meniscus warning stays as the amber glow cools down.
  const meniscus = f.meniscusShear > 0.25 ? 4 : 0;
  return f.glideCueOpacity > 0.14 ? 8 | meniscus : tear | meniscus;
}

/**
 * Where a held ACL would have stopped the same pull that took a torn knee to `pose` (D-028): the torn answer
 * (drag.ts `respond`) run backwards to the pull, then the healthy answer to it. Written into `out`.
 */
export function healthyStopPose(pose: Pose, out: Pose, cal: Calibration = CALIBRATION): Pose {
  const c = cal.clamps;
  out.bend = pose.bend;
  out.twist = 0;
  if (pose.slide <= 0) {
    out.slide = pose.slide;
    return out;
  }
  const reach = c.forward * tornShare(pose.bend, cal);
  const pull = reach > 0 ? reach * Math.atanh(Math.min(0.999, pose.slide / reach)) : pose.slide;
  out.slide = softStop(pull, c.forward * HELD_SHARE);
  return out;
}

const JOINT_STEP = new Matrix4();

/**
 * The lower leg's transform as drag.ts builds it (lowerMatrix, injuryMatrix, pivotShiftMatrix), without a
 * matrix made per call: bend round the pivot, then at the joint line the buckle, the twist and the slide.
 */
export function jointMatrix(
  bend: number,
  buckle: number,
  twist: number,
  slide: number,
  line: number,
  out: Matrix4,
  cal: Calibration = CALIBRATION,
): Matrix4 {
  const [x, y, z] = cal.pivot;
  out.makeTranslation(x, y, z);
  out.multiply(JOINT_STEP.makeRotationX(bend));
  out.multiply(JOINT_STEP.makeTranslation(0, line - y, 0));
  out.multiply(JOINT_STEP.makeRotationZ(buckle));
  out.multiply(JOINT_STEP.makeRotationY(-twist));
  out.multiply(JOINT_STEP.makeTranslation(0, 0, slide));
  return out.multiply(JOINT_STEP.makeTranslation(-x, -line, -z));
}

// The ligament's own colours, warm enough to read against the stage's pale glass bones and lavender field.
const ACL_CALM = new Color("#e8987a");
const ACL_SHIMMER = new Color("#ffd6b0");
const ACL_AMBER = new Color("#ffb21a");
const ACL_CORAL = new Color("#f03a1e");
const ACL_TORN_END = new Color("#d81e2a");
const ACL_ATTACHED = new Color("#e6a07a");
/** The ligament's palette, for checks that must not hard-code a colour chosen by looking at frames. */
export const ACL_COLORS: Readonly<Record<"calm" | "shimmer" | "amber" | "coral" | "tornEnd" | "attached", Readonly<Color>>> = {
  calm: ACL_CALM, shimmer: ACL_SHIMMER, amber: ACL_AMBER, coral: ACL_CORAL, tornEnd: ACL_TORN_END, attached: ACL_ATTACHED,
};

const MENISCUS_AMBER = new Color("#ffb02e");
const MENISCUS_CORAL = new Color("#f2452e");
const MENISCUS_EMISSIVE = new Color("#d2471c");

// Brand indigo ramping to inflamed coral keeps the inward twist ribbon crisp against pale frosted bone (D-032).
const RIBBON_CALM = new Color("#5b47d6");
const RIBBON_HOT = new Color("#ee4334");
const RIBBON_EMISSIVE_CALM = new Color("#3d2fa8");
const RIBBON_EMISSIVE_HOT = new Color("#b82418");

// Cool says healthy, warm says what went wrong: the pull on a held shin is blue, the slide of a torn one coral,
// of the torn ends' family.
const GLIDE_TEAL = new Color("#139be0");
const GLIDE_EMISSIVE_TEAL = new Color("#1576b0");
const GLIDE_CORAL = new Color("#f04a32");
const GLIDE_EMISSIVE_CORAL = new Color("#c42a1c");

const SCRATCH_COLOR = new Color();
const SCRATCH_V1 = new Vector3();
const SCRATCH_V2 = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * A translucent shape whose edge fades out as its surface turns away from the camera, so a glow is a soft
 * cloud and never a disc with a cut edge. One function for every such material: they share one program.
 */
function softEdge(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <opaque_fragment>",
    "float facing = abs( dot( normalize( normal ), normalize( vViewPosition ) ) );\n\tdiffuseColor.a *= facing * facing;\n\t#include <opaque_fragment>",
  );
}

/**
 * The reverse: an outline that is strongest where the surface turns away, for a ghost of a bone. Its face is
 * all but clear, so it reads as a line to compare against and never as a second bone.
 */
function rimOnly(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <opaque_fragment>",
    "float facing = abs( dot( normalize( normal ), normalize( vViewPosition ) ) );\n\tdiffuseColor.a *= 0.07 + 0.93 * pow( 1.0 - facing, 2.0 );\n\t#include <opaque_fragment>",
  );
}

/**
 * Ensures an RGB vertex-color attribute exists on an ACL geometry, so the ligament is painted under the
 * stage's own light instead of replaced by a flat, unlit red.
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
    colors[k] = ACL_CALM.r;
    colors[k + 1] = ACL_CALM.g;
    colors[k + 2] = ACL_CALM.b;
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return colors;
}

/**
 * Paints the ACL in place along `along` (0 at the thigh bone, 1 at the shin bone): warm and alive at rest
 * with a light running along its fibres (twisted round it when `around`, each point's angle round the
 * ligament, is given), amber to coral in its middle as it is pulled tight, and once torn its ends inflamed
 * while the parts on the bones stay calm.
 */
export function paintAclVertexColors(
  geometry: BufferGeometry,
  along: ArrayLike<number>,
  state: AclPaintState,
  around?: ArrayLike<number>,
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
      // Calm where it still sits on the bone, inflamed towards the frayed tips.
      const attachMask = range(u, 0.12, 0.24) * (1 - range(u, 0.76, 0.88));
      const tearHot = gauss(u, 0.50, 0.24) * attachMask;
      SCRATCH_COLOR.copy(ACL_ATTACHED).lerp(ACL_TORN_END, tearHot);
    } else {
      SCRATCH_COLOR.copy(ACL_CALM);
      if (shimmer > 0) {
        const twist = around ? around[i] : 0;
        const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 3.0 + twist - timeSec * 3.6);
        SCRATCH_COLOR.lerp(ACL_SHIMMER, shimmer * wave * wave * 0.85);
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

/** Each point's angle round the line from `from` to `to`, so a light can run round the ligament as its fibres do. */
export function aroundLine(positions: ArrayLike<number>, from: readonly number[], to: readonly number[]): Float32Array {
  const axis = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
  const ref = Math.abs(axis.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = new Vector3().crossVectors(axis, ref).normalize();
  const v = new Vector3().crossVectors(axis, u).normalize();
  const p = new Vector3();
  const out = new Float32Array(positions.length / 3);
  for (let i = 0; i < out.length; i++) {
    p.set(positions[i * 3] - from[0], positions[i * 3 + 1] - from[1], positions[i * 3 + 2] - from[2]);
    out[i] = Math.atan2(p.dot(v), p.dot(u));
  }
  return out;
}

// Which order the stage draws its see-through queue in (D-040): the glass bones first, then what must read
// inside them, solid and writing depth, then the glows, which test depth and write none.
const SOLID_ORDER = 5;
const GLOW_ORDER = 6;

function createArrowRibbon(
  points: readonly Vector3[],
  tubeRadius: number,
  headRadius: number,
  headLength: number,
  material: MeshStandardMaterial,
  ownedGeometries: BufferGeometry[],
): { group: Group; tip: Mesh } {
  const group = new Group();
  const curve = new CatmullRomCurve3([...points]);
  const tubeGeo = new TubeGeometry(curve, 32, tubeRadius, 10, false);
  ownedGeometries.push(tubeGeo);
  const shaft = new Mesh(tubeGeo, material);
  shaft.renderOrder = GLOW_ORDER;

  const coneGeo = new ConeGeometry(headRadius, headLength, 18);
  ownedGeometries.push(coneGeo);
  const tip = new Mesh(coneGeo, material);
  const end = curve.getPoint(1);
  const tangent = curve.getTangent(1).normalize();
  tip.position.copy(end).addScaledVector(tangent, headLength * 0.35);
  tip.quaternion.setFromUnitVectors(UP, tangent);
  tip.renderOrder = GLOW_ORDER;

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
  // A frame round the ligament's line, so the loose fibres splay out into the gap the tear left.
  const ref = Math.abs(dir.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const uAxis = new Vector3().crossVectors(dir, ref).normalize();
  const vAxis = new Vector3().crossVectors(dir, uAxis).normalize();

  const strands = 7;
  for (let i = 0; i < strands; i++) {
    const angle = (i / strands) * Math.PI * 2 + seedOffset;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const len = 0.05 + ((i * 5) % 3) * 0.012;
    const spread = 0.02 + ((i + 1) % 3) * 0.008;
    const radial = new Vector3().addScaledVector(uAxis, cos).addScaledVector(vAxis, sin);
    const curl = new Vector3().addScaledVector(uAxis, -sin).addScaledVector(vAxis, cos);

    const p0 = radial.clone().multiplyScalar(0.012);
    const p1 = dir.clone().multiplyScalar(len * 0.45).addScaledVector(radial, spread * 0.65).addScaledVector(curl, 0.006);
    const p2 = dir.clone().multiplyScalar(len).addScaledVector(radial, spread).addScaledVector(curl, -0.008);

    const curve = new CatmullRomCurve3([p0, p1, p2]);
    const geo = new TubeGeometry(curve, 12, 0.0062 - (i % 3) * 0.0008, 7, false);
    ownedGeometries.push(geo);
    const mesh = new Mesh(geo, material);
    mesh.renderOrder = SOLID_ORDER;
    group.add(mesh);
  }
  return group;
}

/**
 * The back of a meniscus, copied once: its own shape, lit from the back horn forwards, so the highlight
 * sits exactly on it and nowhere else. Its weights live in the copy's colour alpha.
 */
function meniscusBack(source: BufferGeometry): { geometry: BufferGeometry; horn: Vector3 } {
  const pos = source.getAttribute("position") as BufferAttribute;
  const normal = source.getAttribute("normal") as BufferAttribute | undefined;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(pos.array as ArrayLike<number>), 3));
  if (normal) geometry.setAttribute("normal", new BufferAttribute(Float32Array.from(normal.array as ArrayLike<number>), 3));
  if (source.index) geometry.setIndex(new BufferAttribute(Uint32Array.from(source.index.array as ArrayLike<number>), 1));
  if (!normal) geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const depth = Math.max(1e-5, box.max.z - box.min.z);
  const colors = new Float32Array(pos.count * 4);
  const horn = new Vector3();
  let weightSum = 0;
  for (let i = 0; i < pos.count; i++) {
    // 1 on the back horn, nothing on the front half, as first drawn: no source says which part is at risk (Q-023).
    const w = 1 - smooth((pos.getZ(i) - box.min.z) / (0.5 * depth));
    colors[i * 4] = 1;
    colors[i * 4 + 1] = 1;
    colors[i * 4 + 2] = 1;
    colors[i * 4 + 3] = w;
    const strong = w * w * w;
    horn.x += pos.getX(i) * strong;
    horn.y += pos.getY(i) * strong;
    horn.z += pos.getZ(i) * strong;
    weightSum += strong;
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 4));
  if (weightSum > 0) horn.multiplyScalar(1 / weightSum);
  // A hair larger round its own middle, so it lies on the meniscus without fighting it for the same depth.
  const mid = box.getCenter(new Vector3());
  geometry.translate(-mid.x, -mid.y, -mid.z);
  geometry.scale(1.04, 1.12, 1.04);
  geometry.translate(mid.x, mid.y, mid.z);
  return { geometry, horn };
}

/** How strong the healthy-stop ghost gets: crisp enough to compare at mid-pull without reading as a solid bone (D-028). */
const GHOST_PEAK = 1.0;
/** How far under the joint line the healthy-stop label may point, top and bottom of the band. */
export const GHOST_LABEL_DEPTH: readonly [number, number] = [0.04, 0.1];

/** The front-most point of `geometry` between two heights, written into `out`: a place on its front edge. */
function frontEdge(geometry: BufferGeometry, low: number, high: number, out: Vector3): Vector3 {
  const pos = geometry.getAttribute("position") as BufferAttribute | undefined;
  let best = -Infinity;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), z = pos.getZ(i);
      if (y < low || y > high || z <= best) continue;
      best = z;
      out.set(pos.getX(i), y, z);
    }
  }
  return out;
}

/**
 * Builds the rig that draws the knee problem inside `roots.knee` (D-028, D-032). Everything it makes is let
 * go by `dispose()`; the borrowed tibia geometry is never cloned or disposed.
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

  // 1. The frayed ends: loose fibres on the thigh's stump, and on the shin's, which goes where the shin goes.
  const femurEnd = new Vector3(...cal.acl.femur);
  const tibiaEnd = new Vector3(...cal.acl.tibia);
  const femurToTibia = tibiaEnd.clone().sub(femurEnd);
  const tibiaToFemur = femurEnd.clone().sub(tibiaEnd);

  const wispMaterial = new MeshStandardMaterial({
    color: "#e8322c",
    emissive: new Color("#c41e1a"),
    emissiveIntensity: 0.5,
    roughness: 0.42,
    metalness: 0.02,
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

  // The ligament pulled tight glows in its middle; the instant it gives way that glow bursts and is gone.
  const strainMaterial = new MeshStandardMaterial({
    color: "#ff6a2a",
    emissive: new Color("#ff3a12"),
    emissiveIntensity: 1.1,
    roughness: 0.5,
    metalness: 0,
    transparent: true,
    opacity: 0,
    depthTest: true,
    depthWrite: false,
  });
  strainMaterial.onBeforeCompile = softEdge;
  ownedMaterials.push(strainMaterial);
  const glowGeo = new SphereGeometry(1, 28, 20);
  ownedGeometries.push(glowGeo);
  const strainGlow = new Mesh(glowGeo, strainMaterial);
  strainGlow.name = "acl-strain-glow";
  strainGlow.renderOrder = GLOW_ORDER;
  strainGlow.visible = false;
  root.add(strainGlow);

  // 2. Where a healthy shin would have stopped: a ghost of the knee's own tibia, and an arrow for the slide past it.
  const ghostMaterial = new MeshStandardMaterial({
    color: "#38a3d8",
    emissive: new Color("#1f7db5"),
    emissiveIntensity: 0.62,
    roughness: 0.4,
    metalness: 0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ghostMaterial.onBeforeCompile = rimOnly;
  ownedMaterials.push(ghostMaterial);

  let ghostTibia: Mesh | null = null;
  // Its label points at the front of the ghost's top, where the healthy shin's front stands behind the torn
  // one's: above the arrow's tip, so the two labels stack without one pushing the other onto the arrow.
  const ghostFront = new Vector3();
  if (opts.tibiaGeometry) {
    frontEdge(opts.tibiaGeometry, cal.joint.line - GHOST_LABEL_DEPTH[1], cal.joint.line - GHOST_LABEL_DEPTH[0], ghostFront);
    ghostTibia = new Mesh(opts.tibiaGeometry, ghostMaterial);
    ghostTibia.name = "healthy-stop-ghost-tibia";
    ghostTibia.matrixAutoUpdate = false;
    ghostTibia.renderOrder = GLOW_ORDER;
    ghostTibia.visible = false;
    root.add(ghostTibia);
  }

  const glideMaterial = new MeshStandardMaterial({
    color: GLIDE_TEAL.clone(),
    emissive: GLIDE_EMISSIVE_TEAL.clone(),
    emissiveIntensity: 0.5,
    roughness: 0.35,
    metalness: 0.02,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(glideMaterial);

  // On the outer side of the shin just under the joint, pointing to the front: it rides with the shin.
  const glideY = cal.joint.line - 0.07;
  const { group: glideGroup, tip: glideTip } = createArrowRibbon(
    [
      new Vector3(0.6, glideY, -0.02),
      new Vector3(0.63, glideY - 0.01, 0.12),
      new Vector3(0.6, glideY - 0.02, 0.26),
    ],
    0.016,
    0.036,
    0.07,
    glideMaterial,
    ownedGeometries,
  );
  glideGroup.name = "anterior-glide-cue";
  glideGroup.visible = false;
  tibialGroup.add(glideGroup);

  const clunkMaterial = new MeshStandardMaterial({
    color: "#ff7a52",
    emissive: new Color("#e2452a"),
    emissiveIntensity: 0.7,
    roughness: 0.35,
    metalness: 0.02,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(clunkMaterial);

  const clunkGeo = new TorusGeometry(0.06, 0.009, 12, 40);
  ownedGeometries.push(clunkGeo);
  const clunkRing = new Mesh(clunkGeo, clunkMaterial);
  clunkRing.name = "pivot-shift-clunk-ring";
  // Facing out of the knee's outer side, at the front of the outer half of the shin's top, where it drops back.
  clunkRing.position.set(0.5, cal.joint.line - 0.05, 0.2);
  clunkRing.rotation.y = Math.PI / 2;
  clunkRing.renderOrder = GLOW_ORDER;
  clunkRing.visible = false;
  root.add(clunkRing);

  // 3. The menisci, lit only on the sentence that a knee that keeps giving way puts them at risk: no source we
  // read says which part is loaded or how ("risk-instability", server/treatments/knee.json; Q-023).
  const meniscusMat = new MeshStandardMaterial({
    color: MENISCUS_AMBER.clone(),
    emissive: MENISCUS_EMISSIVE.clone(),
    emissiveIntensity: 0.6,
    roughness: 0.4,
    metalness: 0,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(meniscusMat);
  let meniscusMesh: Mesh | null = null;
  const meniscusHorn = new Vector3();
  const meniscusGroup = new Group();
  meniscusGroup.name = "meniscus-at-risk";
  meniscusGroup.visible = false;
  tibialGroup.add(meniscusGroup);
  for (const source of [opts.meniscusGeometry, opts.lateralMeniscusGeometry]) {
    if (!source) continue;
    const back = meniscusBack(source);
    ownedGeometries.push(back.geometry);
    // The label points at the outer one when there is one: it is the one in front from the outer side.
    meniscusHorn.copy(back.horn);
    const mesh = new Mesh(back.geometry, meniscusMat);
    mesh.renderOrder = GLOW_ORDER;
    meniscusGroup.add(mesh);
    meniscusMesh = mesh;
  }

  // 4. The force that does it, one cue for each way it happens: a knowing departure from D-032's one movement
  // for every trigger, asked for by Vitor on 2026-11-29 (Q-023). With no trigger named it is the twist alone,
  // the common pattern its sentence names.
  const ribbonMaterial = new MeshStandardMaterial({
    color: RIBBON_CALM.clone(),
    emissive: RIBBON_EMISSIVE_CALM.clone(),
    emissiveIntensity: 0.45,
    roughness: 0.34,
    metalness: 0.02,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
  });
  ownedMaterials.push(ribbonMaterial);

  // The shin turning inward: an arc round its front from the outer side to the inner one, tipped towards
  // the viewer so it reads as a turn and not as a flat line. Thin, so the loading ligament leads and it supports.
  const turnPoints: Vector3[] = [];
  const tilt = new Matrix4().makeRotationX(0.45);
  for (let i = 0; i <= 8; i++) {
    const a = (1.75 - (3.5 * i) / 8);
    turnPoints.push(new Vector3(0.3 * Math.sin(a), 0, 0.3 * Math.cos(a)).applyMatrix4(tilt).add(new Vector3(0.06, -0.36, 0.04)));
  }
  const { group: turningRibbon } = createArrowRibbon(turnPoints, 0.01, 0.028, 0.06, ribbonMaterial, ownedGeometries);
  turningRibbon.name = "force-ribbon-turning";
  turningRibbon.visible = false;
  root.add(turningRibbon);

  const landingRibbon = new Group();
  landingRibbon.name = "force-ribbon-landing";
  // Down onto the outer half of the joint from over the thigh bone's end, short enough to start under the
  // page's title when the knee is framed close from the front.
  const { group: landingAxial } = createArrowRibbon(
    [
      new Vector3(0.2, 0.34, 0.14),
      new Vector3(0.2, 0.22, 0.14),
      new Vector3(0.2, 0.1, 0.14),
    ],
    0.018,
    0.04,
    0.08,
    ribbonMaterial,
    ownedGeometries,
  );
  landingRibbon.add(landingAxial);
  landingRibbon.visible = false;
  root.add(landingRibbon);

  // In from the outer side, short enough to stay clear of the doctor's panel on the right.
  const { group: contactRibbon } = createArrowRibbon(
    [
      new Vector3(0.75, -0.06, 0.08),
      new Vector3(0.665, -0.07, 0.07),
      new Vector3(0.58, -0.08, 0.06),
    ],
    0.018,
    0.04,
    0.08,
    ribbonMaterial,
    ownedGeometries,
  );
  contactRibbon.name = "force-ribbon-contact";
  contactRibbon.visible = false;
  root.add(contactRibbon);

  // 5. The bruise the two bones leave on each other on the outer side as the shin slips: soft, inside the bone.
  const bruiseCoreGeo = new SphereGeometry(0.06, 24, 18);
  const bruiseHaloGeo = new SphereGeometry(0.11, 24, 18);
  ownedGeometries.push(bruiseCoreGeo, bruiseHaloGeo);

  const makeBruiseSite = (name: string, pos: [number, number, number]) => {
    const coreMat = new MeshStandardMaterial({
      color: "#e8303a",
      emissive: new Color("#c4182a"),
      emissiveIntensity: 0.7,
      roughness: 0.45,
      metalness: 0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
    });
    const haloMat = new MeshStandardMaterial({
      color: "#ff6a5a",
      emissive: new Color("#e23a3a"),
      emissiveIntensity: 0.5,
      roughness: 0.5,
      metalness: 0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
    });
    coreMat.onBeforeCompile = softEdge;
    haloMat.onBeforeCompile = softEdge;
    ownedMaterials.push(coreMat, haloMat);

    const group = new Group();
    group.name = name;
    group.position.set(pos[0], pos[1], pos[2]);
    group.visible = false;

    const core = new Mesh(bruiseCoreGeo, coreMat);
    core.scale.set(1.15, 0.8, 1.15);
    core.renderOrder = GLOW_ORDER;

    const halo = new Mesh(bruiseHaloGeo, haloMat);
    halo.scale.set(1.15, 0.75, 1.2);
    halo.renderOrder = GLOW_ORDER;

    group.add(core, halo);
    return { group, coreMat, haloMat };
  };

  const femurBruise = makeBruiseSite("bone-bruise-femur", [0.26, -0.06, -0.04]);
  root.add(femurBruise.group);

  const tibiaBruise = makeBruiseSite("bone-bruise-tibia", [0.26, -0.22, -0.12]);
  tibialGroup.add(tibiaBruise.group);

  let lastOpacity = 0;
  let lastAclOpacity = 0;
  let lastAclTorn = 1;
  let lastAclStress = 0;
  const aclMid = femurEnd.clone().lerp(tibiaEnd, 0.5);

  return {
    root,

    update(params: ProblemVisualUpdate) {
      const { frame, lowerMatrix, healthyStopMatrix } = params;
      const opacity = clamp01(params.opacity);
      const aclOpacity = clamp01(params.aclOpacity ?? 1) * opacity;
      const timeSec = params.timeSec ?? 0;
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
      lastOpacity = opacity;
      lastAclOpacity = aclOpacity;
      lastAclTorn = frame.aclTorn;
      lastAclStress = frame.aclStress;
      root.visible = opacity > 0.002;

      tibialGroup.matrix.copy(lowerMatrix);
      tibialGroup.matrixWorldNeedsUpdate = true;

      // 1. The frayed ends follow their stumps back towards the bones and splay as they go.
      const wispAlpha = clamp01(frame.aclTorn * frame.wispFlare * aclOpacity / 0.85);
      const showWisps = wispAlpha > 0.005;
      wispMaterial.opacity = wispAlpha;
      wispMaterial.depthWrite = wispAlpha > 0.98;
      femoralWispGroup.visible = showWisps;
      tibialWispGroup.visible = showWisps;
      if (showWisps) {
        const recoil = clamp01(frame.recoil);
        // From the middle where it split back to where the retracted stumps end (skin.ts, STUMP_SHRINK).
        const stumpU = 0.50 - 0.14 * recoil;
        femoralWispGroup.position.copy(femurEnd).lerp(tibiaEnd, stumpU);
        tibialWispGroup.position.copy(tibiaEnd).lerp(femurEnd, stumpU);
        const flareScale = 0.45 + 0.55 * clamp01(frame.wispFlare);
        const breath = 1 + 0.04 * Math.sin(timeSec * 3.1);
        femoralWispGroup.scale.setScalar(flareScale * breath);
        tibialWispGroup.scale.setScalar(flareScale * breath);
      }

      // The ligament's middle, where it is pulled and where it gives: halfway with the shin's half.
      SCRATCH_V1.copy(femurEnd).lerp(tibiaEnd, 0.5);
      SCRATCH_V2.copy(SCRATCH_V1).applyMatrix4(lowerMatrix);
      SCRATCH_V1.lerp(SCRATCH_V2, 0.5);
      aclMid.copy(SCRATCH_V1);
      const strain = clamp01(frame.aclStress) * (1 - frame.aclTorn);
      const flash = clamp01(frame.snapFlash) * frame.aclTorn;
      const strainAlpha = (0.55 * strain * strain * (0.85 + 0.15 * pulse) + 0.9 * flash) * aclOpacity;
      strainGlow.visible = strainAlpha > 0.005;
      if (strainGlow.visible) {
        strainGlow.position.copy(SCRATCH_V1);
        strainMaterial.opacity = Math.min(1, strainAlpha);
        // Pulled, it gathers round the middle; torn, it bursts out from there and fades.
        strainGlow.scale.setScalar(flash > 0 ? 0.06 + 0.2 * (1 - flash) : 0.05 + 0.035 * strain);
      }

      // 2. The healthy stop, the slide past it and, in the pivot shift, the drop back into place.
      const ghostAlpha = GHOST_PEAK * clamp01(frame.ghostOpacity) * opacity;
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
      const glideAlpha = 0.9 * clamp01(frame.glideCueOpacity) * opacity;
      const showGlide = glideAlpha > 0.005;
      glideGroup.visible = showGlide;
      if (showGlide) {
        const torn = frame.aclTorn > 0.5;
        glideMaterial.opacity = glideAlpha;
        glideMaterial.color.copy(torn ? GLIDE_CORAL : GLIDE_TEAL);
        glideMaterial.emissive.copy(torn ? GLIDE_EMISSIVE_CORAL : GLIDE_EMISSIVE_TEAL);
      }

      const clunkAlpha = 0.28 * clunk * opacity;
      clunkRing.visible = clunkAlpha > 0.005;
      if (clunkRing.visible) {
        clunkMaterial.opacity = clunkAlpha;
        clunkRing.scale.setScalar(0.92 + 0.18 * clunk);
      }

      // 3. The menisci at risk.
      const shear = clamp01(frame.meniscusShear);
      const meniscusAlpha = 0.85 * shear * opacity;
      if (meniscusMesh) {
        meniscusGroup.visible = meniscusAlpha > 0.005;
        if (meniscusGroup.visible) {
          meniscusMat.color.copy(MENISCUS_AMBER).lerp(MENISCUS_CORAL, shear);
          meniscusMat.emissiveIntensity = 0.45 + 0.3 * shear * (0.85 + 0.15 * pulse);
          meniscusMat.opacity = meniscusAlpha;
        }
      }

      // 4. The force of the injury, gone the moment the ligament gives way.
      const ribbonBase = clamp01(frame.forceRibbonOpacity) * opacity;
      const showRibbons = ribbonBase > 0.005;
      if (showRibbons) {
        // Hot as the ligament nears its end, and still hot as the force fades once it has given way.
        const stress = Math.max(clamp01(frame.aclStress), frame.aclTorn);
        ribbonMaterial.color.copy(RIBBON_CALM).lerp(RIBBON_HOT, stress);
        ribbonMaterial.emissive.copy(RIBBON_EMISSIVE_CALM).lerp(RIBBON_EMISSIVE_HOT, stress);
        ribbonMaterial.emissiveIntensity = 0.45 + 0.2 * stress;
        const turning = frame.trigger !== "landing" && frame.trigger !== "contact";
        ribbonMaterial.opacity = (turning ? 0.78 : 0.85) * ribbonBase;
        const ribbonScale = 0.92 + 0.1 * stress;
        turningRibbon.visible = turning;
        landingRibbon.visible = frame.trigger === "landing";
        contactRibbon.visible = frame.trigger === "contact";
        turningRibbon.scale.setScalar(ribbonScale);
        landingRibbon.scale.setScalar(ribbonScale);
        contactRibbon.scale.setScalar(ribbonScale);
      } else {
        turningRibbon.visible = false;
        landingRibbon.visible = false;
        contactRibbon.visible = false;
      }

      // 5. The bruise on both bones of the outer side.
      const fBruise = clamp01(frame.bruiseFemur);
      const showFBruise = fBruise * opacity > 0.005;
      femurBruise.group.visible = showFBruise;
      if (showFBruise) {
        femurBruise.coreMat.opacity = 0.85 * fBruise * opacity * (0.88 + 0.12 * pulse);
        femurBruise.haloMat.opacity = 0.4 * fBruise * opacity * (0.85 + 0.15 * pulse);
        femurBruise.group.scale.setScalar(0.75 + 0.25 * fBruise + 0.04 * pulse);
      }

      const tBruise = clamp01(frame.bruiseTibia);
      const showTBruise = tBruise * opacity > 0.005;
      tibiaBruise.group.visible = showTBruise;
      if (showTBruise) {
        tibiaBruise.coreMat.opacity = 0.85 * tBruise * opacity * (0.88 + 0.12 * pulse);
        tibiaBruise.haloMat.opacity = 0.4 * tBruise * opacity * (0.85 + 0.15 * pulse);
        tibiaBruise.group.scale.setScalar(0.75 + 0.25 * tBruise + 0.04 * pulse);
      }
    },

    anchor(id: ProblemAnchorId, out = new Vector3()): Vector3 | null {
      if (!root.visible || lastOpacity <= 0.02) return null;
      if (id === "knee-acl-intact" || id === "knee-acl-hold") {
        if (lastAclTorn >= 0.5 || lastAclOpacity <= 0.02) return null;
        if (id === "knee-acl-hold" && lastAclStress < 0.08) return null;
        root.updateWorldMatrix(true, false);
        return out.copy(aclMid).applyMatrix4(root.matrixWorld);
      }
      if (id === "knee-acl-tear") {
        if (!femoralWispGroup.visible || wispMaterial.opacity <= 0.15) return null;
        femoralWispGroup.getWorldPosition(SCRATCH_V1);
        tibialWispGroup.getWorldPosition(SCRATCH_V2);
        return out.addVectors(SCRATCH_V1, SCRATCH_V2).multiplyScalar(0.5);
      }
      if (id === "knee-bone-bruise") {
        if (!femurBruise.group.visible || femurBruise.coreMat.opacity <= 0.08) return null;
        return femurBruise.group.getWorldPosition(out);
      }
      if (id === "knee-meniscus-shear") {
        if (!meniscusMesh || !meniscusGroup.visible || meniscusMat.opacity <= 0.08) return null;
        tibialGroup.updateWorldMatrix(true, false);
        return out.copy(meniscusHorn).applyMatrix4(tibialGroup.matrixWorld);
      }
      if (id === "knee-healthy-stop") {
        if (!ghostTibia?.visible || ghostMaterial.opacity <= 0.12 * GHOST_PEAK) return null;
        ghostTibia.updateWorldMatrix(true, false);
        return out.copy(ghostFront).applyMatrix4(ghostTibia.matrixWorld);
      }
      if (id === "knee-tibial-slip") {
        const glideActive = glideGroup.visible && glideMaterial.opacity > 0.08;
        const ghostActive = Boolean(ghostTibia?.visible && ghostMaterial.opacity > 0.02);
        if (!glideActive && !ghostActive) return null;
        return glideTip.getWorldPosition(out);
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
