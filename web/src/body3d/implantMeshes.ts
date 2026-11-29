// Procedural 3D surgical hardware, stepped tunnels, braided/BTB grafts, and arthroscopic instruments
// for ACL reconstruction in the open knee (D-029).
// Anchors tunnels to the real femur/tibia cortices via Three.js Raycaster (implants.ts) and supports both
// rich multi-beat choreography on legacy set()/hold() calls and full step choreography via setSurgery().
import { aclWeights, alongLine, weightedGeometry } from "./kneeDrag/skin";
import {
  Box3,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Raycaster,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Side,
} from "three";
import {
  SCREW_FIT,
  SCREW_OFFSET_RATIO,
  centreLine,
  ligamentAxis,
  planImplants,
  type BoneRaycast,
  type ImplantAsk,
  type ImplantKind,
  type ImplantPlan,
  type Segment,
  type Vec3,
} from "./implants";
import {
  KNEE_SURGERY_SECONDS,
  femoralDrill,
  kneeSurgeryFrame,
  pinDepth,
  tibialDrill,
  type FemoralDrill,
  type GraftVariant,
  type KneeSurgeryFrame,
  type KneeSurgeryStep,
  type TibialDrill,
} from "./knee/surgeryMotion";
import {
  GRAFT_REACH,
  ORDER_HARDWARE,
  SCREW_CORE_RATIO,
  buildArthroscope,
  buildBTBGraftGeometry,
  buildCorticalButton,
  buildFlutedReamer,
  buildGuidePin,
  buildInterferenceScrewGeometry,
  buildQuadrupledGraftGeometry,
  buildRetroCutter,
  buildShaver,
  buildSteppedTunnel,
  buildTendonStripper,
  createHardwareMaterials,
  disposeHardwareMaterials,
  updateGraftColors,
  updateGraftSlide,
  type ArthroscopeRig,
  type CorticalButtonRig,
  type FlutedReamerRig,
  type GraftMeshData,
  type GuidePinRig,
  type GraftSqueeze,
  type HardwareMaterials,
  type RetroCutterRig,
  type ShaverRig,
  type SimpleToolRig,
  type SteppedTunnelRig,
} from "./knee/tools";

/** Seconds each shape takes to grow in legacy set() mode when not scrubbed; reduced motion snaps to 1. */
const GROW: Record<ImplantKind, number> = { tunnel: 1.35, graft: 1.85, screw: 1.45, button: 1.25 };
const FADE = 0.36;
/**
 * Turns a screw makes over its whole way in, in surgery and legacy mode alike: its angle follows its own depth, so
 * a seated screw stays still and is at the same angle in every step and mode that shows it seated.
 */
const SCREW_TURNS = 4.5;

// Scratch math shared by the placement helpers, so placing the hardware allocates nothing. What still allocates,
// each frame: kneeSurgeryFrame's two small objects in surgery mode, and the Vector3 anchor() returns per label.
const UP = new Vector3(0, 1, 0);
const _zAxis = new Vector3(0, 0, 1);
const _v1 = new Vector3();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _v4 = new Vector3();
const _v5 = new Vector3();
const _q1 = new Quaternion();
const _q2 = new Quaternion();
const _m1 = new Matrix4();
const _c1 = new Color();
const _tibDrill: TibialDrill = { pinIn: 0, reamerIn: 0, tunnel: 0, spin: 0 };
const _femDrill: FemoralDrill = { pinIn: 0, cutterIn: 0, channel: 0, socket: 0, spin: 0 };

const _btnBaseEmissive = new Color("#222c3e");
const _tensionEmissive = new Color("#8ab4f8");
const _peekBaseEmissive = new Color("#33415a");
const _tiBaseEmissive = new Color("#2c3a52");

export interface KneeSurgeryPlayback {
  step: KneeSurgeryStep;
  variant: GraftVariant;
  progress: number | null;
  key: string;
}

/** A polyline with the running length at each of its points, for sliding a tool along it without allocating. */
interface Track {
  points: Vector3[];
  at: number[];
  length: number;
  radius: number;
}

interface Landmarks {
  aclCenter: Vector3;
  aclTibial: Vector3;
  aclFemoral: Vector3;
  medialTarget: Vector3;
  lateralTarget: Vector3;
  hamstring: Track;
  scale: number;
}

interface LegacyItem {
  kind: ImplantKind;
  want: number;
  level: number;
  grow: number;
  held: number | null;
}

interface SegmentVectors {
  from: Vector3;
  to: Vector3;
  dir: Vector3;
  length: number;
  offset: Vector3;
}

const vec = (a: Vec3) => new Vector3(a[0], a[1], a[2]);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const range = (t: number, a: number, b: number) => smooth((t - a) / Math.max(1e-5, b - a));
const bell = (t: number, a: number, peakA: number, peakB: number, b: number) => {
  if (t <= a || t >= b) return 0;
  if (t < peakA) return range(t, a, peakA);
  if (t <= peakB) return 1;
  return 1 - range(t, peakB, b);
};
/** Eases past the goal and settles back: the button snapping flat lands with a small rebound. */
const backOut = (t: number) => {
  const c = clamp01(t) - 1;
  const k = 1.25;
  return 1 + (k + 1) * c * c * c + k * c * c;
};

function approach(value: number, goal: number, step: number): number {
  return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
}

function segmentVectors(s: Segment, offset?: Vec3): SegmentVectors {
  const from = vec(s.from);
  const to = vec(s.to);
  const dir = to.clone().sub(from);
  const length = Math.max(1e-5, dir.length());
  dir.divideScalar(length);
  return { from, to, dir, length, offset: offset ? vec(offset) : new Vector3() };
}

function track(points: Vector3[], radius: number): Track {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + points[i].distanceTo(points[i - 1]));
  return { points, at, length: Math.max(1e-5, at[at.length - 1]), radius };
}

/** Point and forward direction a share `u` along a track; below 0 it carries on straight past the first point. */
function along(t: Track, u: number, point: Vector3, dir: Vector3): void {
  const d = u * t.length;
  let k = 0;
  while (k < t.points.length - 2 && t.at[k + 1] < d) k++;
  dir.copy(t.points[k + 1]).sub(t.points[k]).normalize();
  point.copy(t.points[k]).addScaledVector(dir, d - t.at[k]);
}

/** The vertices of a mesh in knee-root space, or null if absent. */
function rootPositions(mesh: Mesh | undefined, toRoot: Matrix4): Float32Array | null {
  if (!mesh) return null;
  const pos = mesh.geometry.getAttribute("position");
  if (!pos || pos.count === 0) return null;
  const own = toRoot.clone().multiply(mesh.matrixWorld);
  const flat = new Float32Array(pos.count * 3);
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) p.fromBufferAttribute(pos, i).applyMatrix4(own).toArray(flat, i * 3);
  return flat;
}

function boundsOf(flat: Float32Array | null): Box3 | null {
  if (!flat) return null;
  const box = new Box3();
  const p = new Vector3();
  for (let i = 0; i < flat.length; i += 3) box.expandByPoint(p.set(flat[i], flat[i + 1], flat[i + 2]));
  return box.isEmpty() ? null : box;
}

/** The centre line of a donor tendon, from its shin end up, as a track; `fallback` when the mesh is missing. */
function donorTrack(flat: Float32Array | null, fallback: [Vector3, Vector3], radius: number): Track {
  const line = flat ? centreLine(flat, 12) : null;
  if (line) return track(line.line.map(vec), line.radius);
  return track(fallback, radius);
}

/** Share along a curve of the point on it nearest `p`, from 120 evenly spaced samples. */
/**
 * How a graft gives way beside its screw, for GraftSqueeze: it keeps the room the screw leaves in the hole, from
 * the far wall to half-way up the screw's thread, so the two lie side by side inside the tunnel and only the
 * thread bites into the graft. With a fixed squeeze the graft kept the middle of the hole and the screw ran
 * through it or stood outside the wall.
 */
function besideScrew(tunnel: number, graft: number, screw: number): { keep: number; push: number; maxRadius: number } {
  // Let the screw's helical threads bite cleanly into the graft flank so the compressed bundle hugs the screw with zero gap.
  const bite = screw * (SCREW_CORE_RATIO + (1 - SCREW_CORE_RATIO) * 0.32);
  const near = tunnel * SCREW_OFFSET_RATIO - bite;
  const far = -tunnel * SCREW_FIT;
  return { keep: (near - far) / 2 / (graft * GRAFT_REACH), push: -(near + far) / 2 / graft, maxRadius: tunnel * SCREW_FIT };
}

function shareNear(points: readonly Vector3[], p: Vector3): number {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = points[i].distanceToSquared(p);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best / Math.max(1, points.length - 1);
}

/** Builds a real Three.js Raycaster-backed BoneRaycast probing DoubleSide hits on femur and tibia in root space. */
function makeBoneRaycast(root: Object3D, toRoot: Matrix4, femur?: Mesh, tibia?: Mesh): BoneRaycast {
  const raycaster = new Raycaster();
  const worldOrigin = new Vector3();
  const worldDir = new Vector3();
  const localHit = new Vector3();

  const withDoubleSide = <T,>(mesh: Mesh, fn: () => T): T => {
    const mat = mesh.material;
    const list: Material[] = Array.isArray(mat) ? mat : mat ? [mat] : [];
    const prev: Side[] = list.map((m) => m.side);
    for (const m of list) m.side = DoubleSide;
    try {
      return fn();
    } finally {
      list.forEach((m, i) => { m.side = prev[i]; });
    }
  };

  return {
    exit(bone, origin, dir) {
      const target = bone === "femur" ? femur : tibia;
      if (!target) return null;
      worldOrigin.set(origin[0], origin[1], origin[2]).applyMatrix4(root.matrixWorld);
      worldDir.set(dir[0], dir[1], dir[2]).transformDirection(root.matrixWorld).normalize();
      raycaster.set(worldOrigin, worldDir);
      const hits = withDoubleSide(target, () => raycaster.intersectObject(target, false));
      if (!hits.length) return null;
      localHit.copy(hits[hits.length - 1].point).applyMatrix4(toRoot);
      return [localHit.x, localHit.y, localHit.z];
    },
  };
}

/**
 * Sets how solid a piece of hardware is. It stays in the see-through queue at every opacity, so it is drawn
 * after the glass bones (knee/tools.ts); while it fades it stops writing depth, so it hides nothing behind it.
 */
function setSolidOpacity(mat: MeshStandardMaterial, opacity: number): void {
  const clamped = clamp01(opacity);
  mat.opacity = clamped;
  mat.depthWrite = clamped > 0.6;
}

/** Names every instrument's group, so tests can tell that none is left in the picture. */
function tool<T extends { group: Group }>(rig: T, name: string): T {
  rig.group.name = `tool-${name}`;
  return rig;
}

export class Implants {
  readonly plan: ImplantPlan;

  private readonly movingHamstring: ReturnType<typeof weightedGeometry>;
  private readonly movingBTB: ReturnType<typeof weightedGeometry>;
  private readonly hamstringData: GraftMeshData;
  private readonly btbData: GraftMeshData;
  private readonly hamstringMesh: Mesh;
  private readonly btbMesh: Mesh;

  private readonly mats: HardwareMaterials;
  private readonly femScrewMat: MeshStandardMaterial;
  private readonly tibScrewPeekMat: MeshStandardMaterial;
  private readonly tibScrewTiMat: MeshStandardMaterial;
  private readonly buttonPlateMat: MeshStandardMaterial;
  private readonly buttonDarkMat: MeshStandardMaterial;
  private readonly buttonLoopMat: MeshStandardMaterial;
  private readonly tibCavityMat: MeshStandardMaterial;
  private readonly tibVeilMat: MeshStandardMaterial;
  private readonly tibCollarMat: MeshStandardMaterial;
  private readonly femCavityMat: MeshStandardMaterial;
  private readonly femVeilMat: MeshStandardMaterial;
  private readonly femCollarMat: MeshStandardMaterial;

  private readonly femTunnel: SteppedTunnelRig;
  private readonly tibTunnel: SteppedTunnelRig;
  private readonly femScrewMesh: Mesh;
  private readonly tibScrewMesh: Mesh;
  private readonly buttonRig: CorticalButtonRig;
  /** The turn that lays the flipped plate on the bone's surface, and where its centre then rests, in its own frame. */
  private readonly buttonLean: Quaternion;
  private readonly buttonSeat: Vector3;

  private readonly tibPin: SimpleToolRig;
  private readonly tibReamer: FlutedReamerRig;
  private readonly femPin: SimpleToolRig;
  private readonly femCutter: RetroCutterRig;
  private readonly femGuidewire: GuidePinRig;
  private readonly tibGuidewire: GuidePinRig;
  /** Along the femoral screw's axis from its `from` end: where the notch mouth is, and how far in the wire's tip goes. */
  private readonly femWireMouth: number;
  private readonly femWireReach: number;
  private readonly passingSuture: Group;
  private readonly passingSutureMesh: Mesh;
  private readonly passingSutureIndices: number;
  private readonly scopeRig: ArthroscopeRig;
  private readonly shaverRig: ShaverRig;
  private readonly stripperRig: SimpleToolRig;

  private readonly femTunnelVec: SegmentVectors;
  private readonly tibTunnelVec: SegmentVectors;
  private readonly femScrewVec: SegmentVectors;
  private readonly tibScrewVec: SegmentVectors;
  private readonly femSocketLen: number;
  private readonly femChannelLen: number;
  private readonly femCutterOpenMin: number;
  /** How far the graft's tibial end is from the tunnel's outer mouth, the run its trailing part shows while pulled in. */
  private readonly graftTailRoom: number;
  private readonly buttonPos: Vector3;
  private readonly buttonQuat: Quaternion;
  private readonly buttonLength: number;
  private readonly buttonThickness: number;
  private readonly landmarks: Landmarks;

  private readonly items = new Map<string, LegacyItem>();
  private readonly holders: Object3D[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly extraMaterials: Material[] = [];

  private variant: GraftVariant = "hamstring";
  private variantExplicit = false;
  private surgery: KneeSurgeryPlayback | null = null;
  private surgeryKey = "";
  private surgeryTime = 0;

  private tension = 0;
  private healed = 0;
  private lastRemnant = 1;
  private lastDonor = 0;
  private lastSlideHam = -1;
  private lastSlideBTB = -1;
  private lastColorLig = -1;
  private lastColorTen = -1;
  private lastShin: Matrix4 | null = null;
  private shinBent = false;

  /**
   * Builds the surgical hardware and instruments for the open knee under `root`, anchored to the real
   * femur and tibia meshes via raycasting. Call with the knee at rest.
   */
  static forKnee(root: Object3D, mesh: (id: string) => Mesh | undefined): Implants | null {
    const acl = mesh("anterior_cruciate_ligament");
    if (!acl) return null;
    root.updateMatrixWorld(true);
    const toRoot = new Matrix4().copy(root.matrixWorld).invert();
    const flat = rootPositions(acl, toRoot);
    const axis = flat ? ligamentAxis(flat) : null;
    if (!axis) return null;

    const femur = mesh("femur");
    const tibia = mesh("tibia");
    const raycast = makeBoneRaycast(root, toRoot, femur, tibia);
    const plan = planImplants(axis, raycast);

    const aclTibial = vec(axis.tibial);
    const aclFemoral = vec(axis.femoral);
    const aclCenter = aclTibial.clone().add(aclFemoral).multiplyScalar(0.5);
    const scale = axis.length;

    const medBox = boundsOf(rootPositions(mesh("medial_meniscus"), toRoot));
    const latBox = boundsOf(rootPositions(mesh("lateral_meniscus"), toRoot));
    const medialTarget = medBox
      ? medBox.getCenter(new Vector3())
      : aclCenter.clone().add(new Vector3(-scale * 0.42, -scale * 0.25, scale * 0.14));
    const lateralTarget = latBox
      ? latBox.getCenter(new Vector3())
      : aclCenter.clone().add(new Vector3(scale * 0.45, -scale * 0.18, -scale * 0.08));

    const semi = rootPositions(mesh("semitendinosus_tendon"), toRoot) ?? rootPositions(mesh("gracilis_tendon"), toRoot);
    const hamstring = donorTrack(semi, [
      new Vector3(-scale * 0.55, -scale * 1.05, -scale * 0.15),
      new Vector3(-scale * 0.5, scale * 0.95, -scale * 0.58),
    ], scale * 0.06);

    return new Implants(
      root,
      { femur, tibia },
      plan,
      { aclCenter, aclTibial, aclFemoral, medialTarget, lateralTarget, hamstring, scale },
    );
  }

  private constructor(
    root: Object3D,
    bones: { femur?: Mesh; tibia?: Mesh },
    plan: ImplantPlan,
    landmarks: Landmarks,
  ) {
    this.plan = plan;
    this.landmarks = landmarks;

    const holder = (bone?: Mesh): Object3D => {
      const g = new Group();
      if (bone) {
        // Root space seen from the bone so bone-anchored hardware rides along when the knee bends or pulls apart.
        g.matrixAutoUpdate = false;
        g.matrix.copy(bone.matrixWorld).invert().multiply(root.matrixWorld);
        bone.add(g);
      } else {
        root.add(g);
      }
      this.holders.push(g);
      return g;
    };
    const across = holder();
    const inFemur = holder(bones.femur);
    const inTibia = holder(bones.tibia);
    const keep = <T extends { geometries: BufferGeometry[] }>(rig: T): T => {
      this.geometries.push(...rig.geometries);
      return rig;
    };

    this.femTunnelVec = segmentVectors(plan.tunnel.femur);
    this.tibTunnelVec = segmentVectors(plan.tunnel.tibia);
    this.femScrewVec = segmentVectors(plan.screw.femur, plan.screwOffset.femur);
    this.tibScrewVec = segmentVectors(plan.screw.tibia, plan.screwOffset.tibia);
    this.femSocketLen = vec(plan.femoralSocket.from).distanceTo(vec(plan.femoralSocket.to));
    this.femChannelLen = Math.max(1e-4, vec(plan.femoralChannel.from).distanceTo(vec(plan.femoralChannel.to)));
    this.buttonPos = vec(plan.button.at);
    this.graftTailRoom = vec(plan.graft.line[0]).distanceTo(this.tibTunnelVec.to);

    this.mats = createHardwareMaterials();
    const trackMat = <T extends Material>(m: T): T => {
      this.extraMaterials.push(m);
      return m;
    };

    // Each tunnel, screw and the button fade on their own, so each has its own copy of its materials.
    this.tibCavityMat = trackMat(this.mats.cavity.clone());
    this.tibVeilMat = trackMat(this.mats.veil.clone());
    this.tibCollarMat = trackMat(this.mats.collar.clone());
    this.femCavityMat = trackMat(this.mats.cavity.clone());
    this.femVeilMat = trackMat(this.mats.veil.clone());
    this.femCollarMat = trackMat(this.mats.collar.clone());
    this.femScrewMat = trackMat(this.mats.titaniumScrew.clone());
    this.tibScrewPeekMat = trackMat(this.mats.peekScrew.clone());
    this.tibScrewTiMat = trackMat(this.mats.titaniumScrew.clone());
    this.buttonPlateMat = trackMat(this.mats.titanium.clone());
    this.buttonDarkMat = trackMat(this.mats.dark.clone());
    // The eyelets are holes: matt and nearly black, so no highlight turns them into white dots.
    this.buttonDarkMat.color.set("#262c38");
    this.buttonDarkMat.roughness = 0.75;
    this.buttonDarkMat.metalness = 0.1;
    this.buttonLoopMat = trackMat(this.mats.sutureStripe.clone());

    // 1. Tunnels: the femoral one a wide socket from the notch with a narrow channel on to the outer cortex.
    this.femTunnel = keep(buildSteppedTunnel(
      plan.femoralSocket.radius,
      plan.femoralChannel.radius,
      this.femCavityMat,
      this.femVeilMat,
      this.femCollarMat,
    ));
    this.femTunnel.group.visible = false;
    inFemur.add(this.femTunnel.group);

    this.tibTunnel = keep(buildSteppedTunnel(plan.tunnel.tibia.radius, null, this.tibCavityMat, this.tibVeilMat, this.tibCollarMat));
    this.tibTunnel.group.visible = false;
    inTibia.add(this.tibTunnel.group);

    // 2. Grafts, pressed aside where a screw sits beside them.
    const graftCurve = new CatmullRomCurve3(plan.graft.line.map(vec));
    const samples = graftCurve.getSpacedPoints(120);
    const tibSqueeze: GraftSqueeze = {
      toward: vec(plan.screwOffset.tibia).normalize(),
      from: 0,
      to: shareNear(samples, this.tibScrewVec.to),
      fade: 0.07,
      ...besideScrew(plan.tunnel.tibia.radius, plan.graft.radius, plan.screw.tibia.radius),
    };
    const femSqueeze: GraftSqueeze = {
      toward: vec(plan.screwOffset.femur).normalize(),
      from: shareNear(samples, this.femScrewVec.from),
      to: 1,
      // This screw's head stands at the tunnel's mouth, so the graft leaves the mouth off its centre: it leans
      // over across the joint's upper part instead of kinking sideways at the mouth.
      fade: 0.16,
      ...besideScrew(plan.tunnel.femur.radius, plan.graft.radius, plan.screw.femur.radius),
    };
    this.hamstringData = buildQuadrupledGraftGeometry(graftCurve, plan.graft.radius, 60, [tibSqueeze]);
    this.btbData = buildBTBGraftGeometry(graftCurve, plan.graft.radius, 56, [tibSqueeze, femSqueeze]);
    this.geometries.push(this.hamstringData.geometry, this.btbData.geometry);

    const hamWeights = aclWeights(
      alongLine(this.hamstringData.geometry.getAttribute("position").array, plan.tunnel.femur.from, plan.tunnel.tibia.from),
    );
    const btbWeights = aclWeights(
      alongLine(this.btbData.geometry.getAttribute("position").array, plan.tunnel.femur.from, plan.tunnel.tibia.from),
    );
    this.movingHamstring = weightedGeometry(this.hamstringData.geometry, hamWeights);
    this.movingBTB = weightedGeometry(this.btbData.geometry, btbWeights);

    this.hamstringMesh = new Mesh(this.hamstringData.geometry, this.mats.graft);
    this.hamstringMesh.name = "graft-hamstring";
    this.btbMesh = new Mesh(this.btbData.geometry, this.mats.graft);
    this.btbMesh.name = "graft-btb";
    for (const m of [this.hamstringMesh, this.btbMesh]) {
      m.renderOrder = ORDER_HARDWARE;
      m.visible = false;
      // Its vertices move while it slides in, so a bounding sphere taken on its first frame would be wrong later.
      m.frustumCulled = false;
    }
    across.add(this.hamstringMesh, this.btbMesh);

    // 3. Threaded screws, one unit geometry scaled per bone.
    const screwGeo = buildInterferenceScrewGeometry(1, 1);
    this.geometries.push(screwGeo);
    this.femScrewMesh = new Mesh(screwGeo, this.femScrewMat);
    this.femScrewMesh.name = "screw-femur";
    this.femScrewMesh.scale.set(plan.screw.femur.radius, this.femScrewVec.length, plan.screw.femur.radius);
    this.tibScrewMesh = new Mesh(screwGeo, this.tibScrewPeekMat);
    this.tibScrewMesh.name = "screw-tibia";
    this.tibScrewMesh.scale.set(plan.screw.tibia.radius, this.tibScrewVec.length, plan.screw.tibia.radius);
    for (const m of [this.femScrewMesh, this.tibScrewMesh]) {
      m.renderOrder = ORDER_HARDWARE;
      m.visible = false;
    }
    inFemur.add(this.femScrewMesh);
    inTibia.add(this.tibScrewMesh);

    // 4. Cortical button: sleek surgical EndoButton/TightRope proportions that still read clearly during the 90° flip.
    const wide = plan.tunnel.femur.radius;
    this.buttonLength = wide * 2.85;
    this.buttonThickness = wide * 0.36;
    this.buttonRig = keep(buildCorticalButton(
      wide * 0.72,
      this.buttonLength,
      this.buttonThickness,
      this.buttonPlateMat,
      this.buttonDarkMat,
      this.buttonLoopMat,
      wide * 0.068,
      // Keep both loop eyelets strictly inside the center of the 4.5 mm cortical channel even when the plate leans on bone.
      plan.femoralChannel.radius * 0.40,
    ));
    // It turns about its width, and that width faces the viewer in front, turned a little aside so the flat
    // face shows too: the flip is seen as the plate swinging across the hole, not as a sliver.
    const axis = this.femTunnelVec.dir;
    const width = _v1.set(0, 0.14, 1).addScaledVector(axis, -_v2.set(0, 0.14, 1).dot(axis)).normalize();
    width.applyAxisAngle(axis, 0.6);
    const thick = _v3.crossVectors(axis, width).normalize();
    this.buttonQuat = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(thick, axis, width));
    // The tunnel leaves the bone at a slant, so a plate flipped square to the tunnel stands on one end, clear of
    // the bone: once flipped it leans onto the bone's own surface. In the button's frame, where +Y is the tunnel.
    const onBone = new Quaternion().setFromUnitVectors(axis, _v4.copy(vec(plan.button.normal)).normalize());
    this.buttonLean = this.buttonQuat.clone().invert().multiply(onBone).multiply(this.buttonQuat);
    // Align the narrow channel's outer cortical aperture collar to the same slanted bone normal so it sits flush under the button.
    const tunnelQuat = new Quaternion().setFromUnitVectors(UP, axis);
    this.femTunnel.exitRing.quaternion.copy(tunnelQuat).invert().multiply(onBone).multiply(tunnelQuat);
    this.buttonSeat = new Vector3(0, 1, 0).applyQuaternion(this.buttonLean).multiplyScalar(this.buttonThickness * 0.55 + wide * 0.06);
    this.buttonRig.group.visible = false;
    inFemur.add(this.buttonRig.group);

    // 5. Instruments.
    const pinR = plan.tunnel.tibia.radius * 0.16;
    this.tibPin = keep(tool(buildGuidePin(pinR, this.tibTunnelVec.length * 1.7, this.mats.steel), "tibial-pin"));
    this.tibReamer = keep(tool(buildFlutedReamer(
      plan.tunnel.tibia.radius * 0.94,
      this.tibTunnelVec.length * 1.6,
      this.mats.steel,
      this.mats.dark,
      this.mats.titaniumScrew,
    ), "tibial-reamer"));
    inTibia.add(this.tibPin.group, this.tibReamer.group);

    this.femPin = keep(tool(buildGuidePin(pinR, this.femTunnelVec.length * 1.6, this.mats.steel), "femoral-pin"));
    const cutterR = plan.femoralSocket.radius * 0.94;
    this.femCutter = keep(tool(buildRetroCutter(cutterR, this.mats.titaniumScrew), "femoral-cutter"));
    this.femCutterOpenMin = (pinR * 1.4) / cutterR;
    inFemur.add(this.femPin.group, this.femCutter.group);

    // The femoral wire is cut off at the notch mouth every frame (placeGuidewire), so it is never seen in the joint.
    this.femWireMouth = _v1.copy(this.femTunnelVec.from).sub(this.femScrewVec.from).dot(this.femScrewVec.dir);
    this.femWireReach = this.femScrewVec.length * 1.1 - this.femWireMouth;
    this.femGuidewire = keep(tool(buildGuidePin(pinR * 0.8, this.femWireReach, this.mats.steel), "femoral-guidewire"));
    this.tibGuidewire = keep(tool(buildGuidePin(pinR * 0.8, this.tibTunnelVec.length * 1.5, this.mats.steel), "tibial-guidewire"));
    inFemur.add(this.femGuidewire.group);
    inTibia.add(this.tibGuidewire.group);

    // Blue passing suture from outside the tibia, along the graft's path, out through the lateral femoral cortex.
    const suturePts = [
      this.tibTunnelVec.to.clone().addScaledVector(this.tibTunnelVec.dir, this.tibTunnelVec.length * 0.22),
      ...plan.graft.line.map(vec),
      this.buttonPos.clone(),
      this.buttonPos.clone().addScaledVector(axis, this.femTunnelVec.length * 0.36),
    ];
    const sutureGeo = new TubeGeometry(new CatmullRomCurve3(suturePts), 32, plan.graft.radius * 0.15, 6, false);
    this.passingSutureIndices = 32 * 6 * 6;
    this.geometries.push(sutureGeo);
    this.passingSutureMesh = new Mesh(sutureGeo, this.mats.sutureBlue);
    this.passingSutureMesh.renderOrder = ORDER_HARDWARE;
    this.passingSutureMesh.frustumCulled = false;
    this.passingSuture = tool({ group: new Group() }, "passing-suture").group;
    this.passingSuture.add(this.passingSutureMesh);
    across.add(this.passingSuture);

    this.scopeRig = keep(tool(buildArthroscope(landmarks.scale, this.mats.steel, this.mats.dark, this.mats.lightCone, this.mats.lightSpot), "scope"));
    this.shaverRig = keep(tool(buildShaver(landmarks.scale, this.mats.steel, this.mats.dark), "shaver"));
    const donorR = Math.max(landmarks.hamstring.radius, landmarks.scale * 0.03);
    this.stripperRig = keep(tool(buildTendonStripper(donorR * 1.9, landmarks.scale * 1.15, this.mats.steel, this.mats.dark), "stripper"));
    across.add(this.scopeRig.group, this.shaverRig.group, this.stripperRig.group);

    for (const rig of [this.tibPin, this.tibReamer, this.femPin, this.femCutter, this.femGuidewire, this.tibGuidewire, this.scopeRig, this.shaverRig, this.stripperRig]) {
      rig.group.visible = false;
    }
    this.passingSuture.visible = false;

    for (const [key, kind] of [
      ["tunnel:femur", "tunnel"],
      ["tunnel:tibia", "tunnel"],
      ["graft", "graft"],
      ["screw:femur", "screw"],
      ["screw:tibia", "screw"],
      ["button:femur", "button"],
    ] as const) {
      this.items.set(key, { kind, want: 0, level: 0, grow: 0, held: null });
    }
  }

  /**
   * Bends the active graft along with the shin bone during interactive Lachman / drawer dragging. Only a graft
   * that is seated (or not yet placed) is bent: one held part-way in keeps the shape it slid to. The other
   * variant's graft is not drawn, so it is not moved each frame; its cache is cleared instead, and placeGraft
   * seats it and bends it to the last shin when it next shows.
   */
  moveShin(matrix: Matrix4): void {
    this.lastShin = matrix;
    this.shinBent = true;
    const seatedOrUnset = (slide: number) => slide < 0 || slide >= 0.999;
    if (this.variant === "hamstring") {
      if (seatedOrUnset(this.lastSlideHam)) this.movingHamstring.move(matrix);
      if (this.lastSlideBTB >= 0.999) this.lastSlideBTB = -1;
    } else {
      if (seatedOrUnset(this.lastSlideBTB)) this.movingBTB.move(matrix);
      if (this.lastSlideHam >= 0.999) this.lastSlideHam = -1;
    }
  }

  /** Switches between quadrupled braided hamstring (+ PEEK screw + cortical button) and BTB (+ dual titanium screws). */
  setVariant(variant: GraftVariant): void {
    this.variant = variant;
    this.variantExplicit = true;
  }

  /**
   * Drives all hardware and instruments from a named knee.json surgery step, or null for legacy set()/hold().
   * Leaving a surgery keeps what it had put in place: the legacy shapes take over from where it stood.
   */
  setSurgery(playback: KneeSurgeryPlayback | null): void {
    if (!playback && this.surgery) this.keepSurgeryResult(this.surgery);
    this.surgery = playback;
    if (playback) {
      this.variant = playback.variant;
      this.variantExplicit = true;
      if (playback.key !== this.surgeryKey) {
        this.surgeryKey = playback.key;
        this.surgeryTime = 0;
      }
    } else {
      this.surgeryKey = "";
    }
  }

  /**
   * Whatever the surgery had started stands finished in legacy terms: the legacy shapes play their beats in
   * another order, so carrying a part-way value over would turn a flipped button back or hide a half-drilled
   * channel, and would bring instruments back for a shape the picture already showed.
   */
  private keepSurgeryResult(s: KneeSurgeryPlayback): void {
    const f = kneeSurgeryFrame(s.step, s.progress ?? clamp01(this.surgeryTime / KNEE_SURGERY_SECONDS), s.variant);
    const seed = (key: string, started: number) => {
      const item = this.items.get(key);
      if (!item) return;
      item.grow = started > 0.002 ? 1 : 0;
      item.level = item.grow;
    };
    seed("tunnel:tibia", f.tibialTunnel);
    seed("tunnel:femur", Math.max(f.femoralChannel, f.femoralTunnel));
    seed("graft", f.graftSlide);
    seed("button:femur", s.variant === "hamstring" ? f.buttonProgress : 0);
    seed("screw:tibia", f.tibialScrewIn);
    seed("screw:femur", s.variant === "hamstring" ? 0 : f.femoralScrewIn);
  }

  /** Applies subtle taut highlight on the graft and anchor glow on hardware when the reconstructed shin hits its stop. */
  setTension(amount: number): void {
    this.tension = clamp01(amount);
  }

  /** Applies biological ligamentization remodeling sweep (0 fresh tendon -> 1 ligament-like). */
  setHealed(amount: number): void {
    this.healed = clamp01(amount);
  }

  /** Opacity multiplier (0..1) for the torn ACL remnant mesh in StageScene, synced with arthroscopic shaver clearance. */
  remnantOpacity(): number {
    return this.lastRemnant;
  }

  /** How much of the donor tendon has been taken (0..1) in the current surgery frame; 0 outside a surgery. */
  donorTaken(): number {
    return this.lastDonor;
  }

  /**
   * What to show from now on in legacy mode; whatever is not asked for fades out. With `settled`, every asked
   * shape is in place at once, with no instruments, so a finished reconstruction is not drilled all over again.
   */
  set(asks: readonly ImplantAsk[], opts?: { settled?: boolean }): void {
    const wanted = new Set(asks.map((a) => this.keyOf(a)));
    for (const [key, item] of this.items) {
      item.want = wanted.has(key) ? 1 : 0;
      if (opts?.settled && item.want === 1) item.grow = 1;
    }
    if (!this.variantExplicit) {
      if (wanted.has("screw:femur")) this.variant = "patellar-tendon";
      else if (wanted.has("button:femur")) this.variant = "hamstring";
    }
  }

  private keyOf(a: ImplantAsk): string {
    const key = a.kind === "graft" ? "graft" : `${a.kind}:${a.bone ?? "femur"}`;
    return key === "button:tibia" ? "screw:tibia" : key;
  }

  /** Holds requested shapes part-way in (0..1) sequentially for timeline scrubbing; empty list resumes autonomous growth. */
  hold(asks: readonly ImplantAsk[], t: number): void {
    for (const item of this.items.values()) item.held = null;
    asks.forEach((a, i) => {
      const item = this.items.get(this.keyOf(a));
      if (item) item.held = clamp01(t * asks.length - i);
    });
  }

  /** How far a shape has come into place (0..1), for tests and waiting UI. */
  grown(kind: ImplantKind, bone: "femur" | "tibia" = "femur"): number {
    if (this.surgery) {
      const t = this.surgery.progress ?? clamp01(this.surgeryTime / KNEE_SURGERY_SECONDS);
      const f = kneeSurgeryFrame(this.surgery.step, t, this.surgery.variant);
      if (kind === "graft") return f.graftSlide;
      if (kind === "button") return f.buttonFlip;
      if (kind === "tunnel") return bone === "femur" ? Math.min(f.femoralChannel, f.femoralTunnel) : f.tibialTunnel;
      return bone === "femur" ? f.femoralScrewIn : f.tibialScrewIn;
    }
    return this.items.get(kind === "graft" ? "graft" : `${kind}:${bone}`)?.grow ?? 0;
  }

  /**
   * Advances one frame. `on.hush` is not applied to the graft: it bends with the shin, so it stays in view
   * while the knee moves.
   */
  advance(dt: number, on: { reduced: boolean; level: number; hush: number; timeSec?: number }): void {
    const stageLevel = clamp01(on.level);
    // These three are the instruments' own (every implant draws with a clone of its own), so they follow the stage
    // as it fades instead of staying solid over a tunnel that is nearly gone.
    setSolidOpacity(this.mats.steel, stageLevel);
    setSolidOpacity(this.mats.dark, stageLevel);
    setSolidOpacity(this.mats.titaniumScrew, stageLevel);

    if (this.surgery) {
      if (this.surgery.progress === null && !on.reduced) {
        this.surgeryTime = Math.min(KNEE_SURGERY_SECONDS, this.surgeryTime + Math.max(0, dt));
      }
      const t = this.surgery.progress !== null
        ? clamp01(this.surgery.progress)
        : on.reduced
          ? 1
          : clamp01(this.surgeryTime / KNEE_SURGERY_SECONDS);
      const frame = kneeSurgeryFrame(this.surgery.step, t, this.surgery.variant);
      this.lastRemnant = frame.remnantRemain;
      this.lastDonor = frame.donorLift;
      this.applySurgeryFrame(frame, stageLevel, on.timeSec ?? 0);
      return;
    }

    this.lastRemnant = 1;
    this.lastDonor = 0;
    for (const item of this.items.values()) {
      item.level = on.reduced ? item.want : approach(item.level, item.want, dt / FADE);
      if (item.level === 0 && item.want === 0) item.grow = 0;
      else if (item.want === 1) item.grow = item.held ?? (on.reduced ? 1 : approach(item.grow, 1, dt / GROW[item.kind]));
      if (item.held !== null && item.want === 1) item.level = 1;
    }

    this.applyLegacyItems(stageLevel);
  }

  /** Drives every hardware element and instrument from an explicit KneeSurgeryFrame. */
  private applySurgeryFrame(f: KneeSurgeryFrame, stageLevel: number, timeSec: number): void {
    const isHamstring = this.variant === "hamstring";
    const vis = stageLevel > 0.004 ? stageLevel : 0;

    this.placeTibialTunnel(f.tibialTunnel, f.tibialTunnel > 0.002 ? vis : 0);
    this.placeFemoralTunnel(f.femoralTunnel, f.femoralChannel, f.femoralTunnel > 0.002 || f.femoralChannel > 0.002 ? vis : 0);
    this.placeTibialDrilling(f.tibialPinIn, f.tibialReamerIn, f.drillSpin, vis);
    this.placeFemoralDrilling(f.femoralPinIn, f.femoralCutterIn, f.femoralTunnel, f.drillSpin, vis);

    this.placePassingSuture(f.suturePass, f.graftSlide, vis);
    const activeTension = Math.max(this.tension, f.stabilityPull * 0.75);
    const activeHealed = Math.max(this.healed, f.ligamentization);
    this.placeGraft(f.graftSlide, f.graftSlide > 0.002 ? vis : 0, activeHealed, activeTension);

    this.placeCorticalButton(f.buttonProgress, f.buttonFlip, f.loopCinch, isHamstring && f.buttonProgress > 0.002 ? vis : 0, activeTension);

    this.tibScrewMesh.material = isHamstring ? this.tibScrewPeekMat : this.tibScrewTiMat;
    this.placeScrew("tibia", f.tibialScrewIn, f.tibialScrewIn > 0.002 ? vis : 0, activeTension);
    this.placeScrew("femur", f.femoralScrewIn, !isHamstring && f.femoralScrewIn > 0.002 ? vis : 0, activeTension);

    this.placeGuidewire("femur", isHamstring ? 0 : f.femoralGuidewireIn, vis);
    this.placeGuidewire("tibia", f.guidewireIn, vis);

    this.placeArthroscope(f.scopeIn, f.scopeSweep, vis, timeSec);
    this.placeShaver(f.shaverIn, f.shaverSpin, vis);
    this.placeStripper(f.stripperIn, f.stripperSlide, vis);
  }

  /**
   * Plays each legacy shape's own short choreography from its `grow` (0..1), the same beats as the surgery
   * steps: at grow = 1 every instrument is gone and only the result remains. A shape no longer asked for fades
   * out as it stands, without its instruments: they belong to putting it in.
   */
  private applyLegacyItems(stageLevel: number): void {
    const tibT = this.items.get("tunnel:tibia")!;
    const femT = this.items.get("tunnel:femur")!;
    const gr = this.items.get("graft")!;
    const btn = this.items.get("button:femur")!;
    const tibS = this.items.get("screw:tibia")!;
    const femS = this.items.get("screw:femur")!;

    this.scopeRig.group.visible = false;
    this.shaverRig.group.visible = false;
    this.stripperRig.group.visible = false;

    const isHamstring = this.variant === "hamstring";
    const tools = (item: LegacyItem) => (item.want === 1 ? item.level * stageLevel : 0);

    const tib = tibialDrill(tibT.grow, _tibDrill);
    this.placeTibialTunnel(tib.tunnel, tibT.level * stageLevel);
    this.placeTibialDrilling(tib.pinIn, tib.reamerIn, tib.spin, tools(tibT));

    const fem = femoralDrill(femT.grow, _femDrill);
    this.placeFemoralTunnel(fem.socket, fem.channel, femT.level * stageLevel);
    this.placeFemoralDrilling(fem.pinIn, fem.cutterIn, fem.socket, fem.spin, tools(femT));

    const gG = gr.grow;
    const gSlide = range(gG, 0.12, 0.88);
    this.placePassingSuture(bell(gG, 0.0, 0.20, 0.78, 0.96), gSlide, tools(gr));
    this.placeGraft(gSlide, gr.level * stageLevel, this.healed, this.tension);

    const bG = btn.grow;
    this.placeCorticalButton(range(bG, 0.0, 0.42), range(bG, 0.42, 0.74), range(bG, 0.74, 1.0), btn.level * stageLevel, this.tension);

    this.tibScrewMesh.material = isHamstring ? this.tibScrewPeekMat : this.tibScrewTiMat;
    const tsG = tibS.grow;
    this.placeScrew("tibia", range(tsG, 0.18, 0.85), tibS.level * stageLevel, this.tension);
    this.placeGuidewire("tibia", bell(tsG, 0.0, 0.22, 0.82, 0.99), tools(tibS));

    const fsG = femS.grow;
    this.placeScrew("femur", range(fsG, 0.18, 0.85), femS.level * stageLevel, this.tension);
    this.placeGuidewire("femur", bell(fsG, 0.0, 0.22, 0.82, 0.99), tools(femS));
  }

  private placeTibialTunnel(progress: number, alpha: number): void {
    const show = alpha > 0.004 && progress > 0.004;
    this.tibTunnel.group.visible = show;
    if (!show) return;

    // Drilled outside-in: the bore grows from the anteromedial cortex (`to`) up to the plateau (`from`).
    _v1.copy(this.tibTunnelVec.dir).negate();
    this.tibTunnel.group.position.copy(this.tibTunnelVec.to);
    this.tibTunnel.group.quaternion.setFromUnitVectors(UP, _v1);

    this.tibTunnel.socketGroup.scale.set(1, Math.max(1e-4, this.tibTunnelVec.length * progress), 1);
    this.tibTunnel.entryRing.position.set(0, 0, 0);
    this.tibTunnel.entryRing.visible = true;
    this.tibTunnel.exitRing.position.set(0, this.tibTunnelVec.length, 0);
    this.tibTunnel.exitRing.visible = progress > 0.97;

    this.tibCavityMat.opacity = this.mats.cavity.opacity * alpha;
    this.tibVeilMat.opacity = this.mats.veil.opacity * alpha;
    this.tibCollarMat.opacity = this.mats.collar.opacity * alpha;
  }

  /**
   * The femoral tunnel from the notch (local y = 0) to the outer cortex (y = length): the narrow channel grows in
   * from the cortex, the socket out from the notch, and where the socket has been reamed the channel gives way.
   */
  private placeFemoralTunnel(socket: number, channel: number, alpha: number): void {
    const show = alpha > 0.004 && (socket > 0.004 || channel > 0.004);
    this.femTunnel.group.visible = show;
    if (!show) return;

    const L = this.femTunnelVec.length;
    this.femTunnel.group.position.copy(this.femTunnelVec.from);
    this.femTunnel.group.quaternion.setFromUnitVectors(UP, this.femTunnelVec.dir);

    const sockLen = this.femSocketLen * socket;
    this.femTunnel.socketGroup.visible = socket > 0.004;
    this.femTunnel.socketGroup.scale.set(1, Math.max(1e-4, sockLen), 1);

    const chanStart = Math.max(L * (1 - channel), sockLen);
    if (this.femTunnel.channelGroup) {
      this.femTunnel.channelGroup.visible = channel > 0.004 && L - chanStart > 1e-4;
      this.femTunnel.channelGroup.position.set(0, chanStart, 0);
      this.femTunnel.channelGroup.scale.set(1, Math.max(1e-4, L - chanStart), 1);
    }
    // The notch mouth is the pin's narrow hole until the cutter starts on the socket.
    const narrow = this.plan.femoralChannel.radius / this.plan.femoralSocket.radius;
    const mouth = narrow + (1 - narrow) * range(socket, 0, 0.06);
    this.femTunnel.entryRing.visible = channel > 0.995 || socket > 0.004;
    this.femTunnel.entryRing.position.set(0, 0, 0);
    this.femTunnel.entryRing.scale.set(mouth, 1, mouth);
    if (this.femTunnel.stepRing) {
      this.femTunnel.stepRing.visible = socket > 0.06 && channel > 0.004;
      this.femTunnel.stepRing.position.set(0, sockLen, 0);
    }
    this.femTunnel.exitRing.visible = channel > 0.004;
    this.femTunnel.exitRing.position.set(0, L, 0);

    this.femCavityMat.opacity = this.mats.cavity.opacity * alpha;
    this.femVeilMat.opacity = this.mats.veil.opacity * alpha;
    this.femCollarMat.opacity = this.mats.collar.opacity * alpha;
  }

  private placeTibialDrilling(pinIn: number, reamerIn: number, spin: number, alpha: number): void {
    // +Y points from the outer anteromedial cortex inward to the plateau.
    _v1.copy(this.tibTunnelVec.dir).negate();
    _q1.setFromUnitVectors(UP, _v1);
    const L = this.tibTunnelVec.length;

    const showPin = alpha > 0.004 && pinIn > 0.004;
    this.tibPin.group.visible = showPin;
    if (showPin) {
      // Its tip just shows on the plateau at the end of its travel, where the surgeon sees it.
      this.tibPin.group.position.copy(this.tibTunnelVec.to).addScaledVector(_v1, L * 1.06 * pinDepth(pinIn));
      this.tibPin.group.quaternion.copy(_q1);
    }

    const showReam = alpha > 0.004 && reamerIn > 0.004;
    this.tibReamer.group.visible = showReam;
    if (showReam) {
      this.tibReamer.group.position.copy(this.tibTunnelVec.to).addScaledVector(_v1, -L * 0.18 + L * 1.18 * reamerIn);
      this.tibReamer.group.quaternion.copy(_q1);
      this.tibReamer.spinGroup.rotation.y = spin * Math.PI * 18;
    }
  }

  /**
   * Outside-in femoral drilling: the pin's tip comes in from the lateral cortex to the notch; once the cutter has
   * opened, the tip is the cutter and rides the socket's growing end back out. Nothing goes past the notch.
   */
  private placeFemoralDrilling(pinIn: number, cutterIn: number, socket: number, spin: number, alpha: number): void {
    const L = this.femTunnelVec.length;
    const depth = Math.min(pinDepth(pinIn), 1 - (this.femSocketLen / L) * socket);
    // Tip position, measured from the outer cortex inwards.
    _v2.copy(this.femTunnelVec.to).addScaledVector(this.femTunnelVec.dir, -L * depth);

    const showPin = alpha > 0.004 && pinIn > 0.004;
    this.femPin.group.visible = showPin;
    if (showPin) {
      _v1.copy(this.femTunnelVec.dir).negate();
      this.femPin.group.position.copy(_v2);
      this.femPin.group.quaternion.setFromUnitVectors(UP, _v1);
    }

    const showCutter = showPin && cutterIn > 0.004;
    this.femCutter.group.visible = showCutter;
    if (showCutter) {
      this.femCutter.group.position.copy(_v2);
      this.femCutter.group.quaternion.setFromUnitVectors(UP, this.femTunnelVec.dir);
      const open = this.femCutterOpenMin + (1 - this.femCutterOpenMin) * cutterIn;
      this.femCutter.head.scale.set(open, 1, open);
      this.femCutter.head.rotation.y = spin * Math.PI * 18;
    }
  }

  private placePassingSuture(sutureIn: number, graftSlide: number, alpha: number): void {
    const show = alpha > 0.004 && sutureIn > 0.004;
    this.passingSuture.visible = show;
    this.passingSutureMesh.visible = show;
    if (!show) return;
    // Leads ahead of the sliding graft, then is drawn out through the lateral femoral cortex.
    const startShare = graftSlide > 0.05 ? Math.min(0.92, graftSlide * 0.85) : 0;
    const endShare = clamp01(Math.max(sutureIn, startShare + 0.12));
    const startIdx = Math.floor((startShare * this.passingSutureIndices) / 6) * 6;
    const count = Math.max(0, Math.floor(((endShare - startShare) * this.passingSutureIndices) / 6) * 6);
    this.passingSutureMesh.geometry.setDrawRange(startIdx, count);
    this.mats.sutureBlue.opacity = alpha * sutureIn;
  }

  private placeGraft(slide: number, alpha: number, healed: number, tension: number): void {
    const isHamstring = this.variant === "hamstring";
    const show = alpha > 0.004 && slide > 0.004;

    this.hamstringMesh.visible = show && isHamstring;
    this.btbMesh.visible = show && !isHamstring;
    if (!show) return;

    setSolidOpacity(this.mats.graft, alpha);

    // Only rewrite sliding positions when slide changes (or restoring from < 1 to 1); leave bent shin intact when slide === 1.
    if (isHamstring) {
      if (slide < 0.999) {
        if (Math.abs(slide - this.lastSlideHam) > 1e-4) {
          updateGraftSlide(this.hamstringData, slide, this.graftTailRoom);
          this.lastSlideHam = slide;
          this.shinBent = false;
        }
      } else if (this.lastSlideHam < 0.999) {
        updateGraftSlide(this.hamstringData, 1);
        this.lastSlideHam = 1;
        if (this.lastShin && this.shinBent) this.movingHamstring.move(this.lastShin);
      }
    } else {
      if (slide < 0.999) {
        if (Math.abs(slide - this.lastSlideBTB) > 1e-4) {
          updateGraftSlide(this.btbData, slide, this.graftTailRoom);
          this.lastSlideBTB = slide;
          this.shinBent = false;
        }
      } else if (this.lastSlideBTB < 0.999) {
        updateGraftSlide(this.btbData, 1);
        this.lastSlideBTB = 1;
        if (this.lastShin && this.shinBent) this.movingBTB.move(this.lastShin);
      }
    }

    if (Math.abs(healed - this.lastColorLig) > 1e-3 || Math.abs(tension - this.lastColorTen) > 1e-3) {
      updateGraftColors(this.hamstringData, healed, tension);
      updateGraftColors(this.btbData, healed, tension);
      this.lastColorLig = healed;
      this.lastColorTen = tension;
      this.mats.graft.emissiveIntensity = 0.1 + 0.12 * tension + 0.04 * healed;
    }
  }

  /**
   * Three beats, all along the femoral tunnel's own axis (local +Y, out of the bone): the plate comes up the
   * channel lengthwise until it clears the cortex, swings flat across the hole (rocking over its end so it never
   * dips into the bone, overshooting a little and settling), then the loop below it shortens.
   */
  private placeCorticalButton(progress: number, flip: number, cinch: number, alpha: number, tension: number): void {
    const show = alpha > 0.004 && progress > 0.004;
    this.buttonRig.group.visible = show;
    if (!show) return;

    const L = this.buttonLength;
    const T = this.buttonThickness;
    this.buttonRig.group.position.copy(this.buttonPos);
    this.buttonRig.group.quaternion.copy(this.buttonQuat);

    const clearY = L * 0.5 + T * 0.35;
    const passY = -this.femChannelLen * 0.85 + (clearY + this.femChannelLen * 0.85) * progress;
    const angle = (Math.PI / 2) * backOut(flip);
    const lowest = (L / 2) * Math.abs(Math.cos(angle)) + (T / 2) * Math.abs(Math.sin(angle));
    const y = flip > 0 ? Math.max(passY + (T / 2 - passY) * smooth(flip), lowest) : passY;

    // It settles onto the bone as it flips: square to the tunnel while it passes, on the surface once it lies flat.
    const seated = smooth(flip);
    const pivot = this.buttonRig.platePivot;
    pivot.position.set(0, y, 0).lerp(this.buttonSeat, seated);
    pivot.quaternion.identity().slerp(this.buttonLean, seated).multiply(_q1.setFromAxisAngle(_zAxis, angle));

    // The two suspensory threads descend cleanly inside the middle of the 4.5 mm channel and converge inward
    // to cradle the rounded folded apex of the graft just inside the femoral socket.
    const bottomY = -this.femChannelLen * (1.24 - 0.20 * cinch);
    const spread = this.plan.femoralChannel.radius * 0.22;
    for (let i = 0; i < this.buttonRig.strands.length; i++) {
      const strand = this.buttonRig.strands[i];
      const side = i === 0 ? -1 : 1;
      _v4.set(0, side * this.buttonRig.eyelet, 0).applyQuaternion(pivot.quaternion).add(pivot.position);
      _v5.set(-side * spread, bottomY, 0);
      _v3.copy(_v5).sub(_v4);
      const len = Math.max(1e-4, _v3.length());
      strand.position.copy(_v4);
      strand.quaternion.setFromUnitVectors(UP, _v3.divideScalar(len));
      strand.scale.set(1, len, 1);
    }
    this.buttonRig.knot.position.set(0, bottomY, 0);

    setSolidOpacity(this.buttonPlateMat, alpha);
    setSolidOpacity(this.buttonDarkMat, alpha);
    setSolidOpacity(this.buttonLoopMat, alpha);

    // The anchor lights up a little when the shin is pulled against the graft's stop.
    _c1.copy(_btnBaseEmissive).lerp(_tensionEmissive, tension * 0.65);
    this.buttonPlateMat.emissive.copy(_c1);
    this.buttonPlateMat.emissiveIntensity = 0.2 + 0.25 * tension;
  }

  private placeScrew(bone: "femur" | "tibia", progress: number, alpha: number, tension: number): void {
    const mesh = bone === "femur" ? this.femScrewMesh : this.tibScrewMesh;
    const seg = bone === "femur" ? this.femScrewVec : this.tibScrewVec;
    const show = alpha > 0.004 && progress > 0.004;
    mesh.visible = show;
    if (!show) return;

    // Beside the graft, off the tunnel's axis, turning as it goes in.
    mesh.position.copy(seg.from).add(seg.offset).addScaledVector(seg.dir, -seg.length * (1 - progress));
    _q1.setFromUnitVectors(UP, seg.dir);
    _q2.setFromAxisAngle(UP, clamp01(progress) * SCREW_TURNS * Math.PI * 2);
    mesh.quaternion.copy(_q1).multiply(_q2);

    const mat = mesh.material as MeshStandardMaterial;
    setSolidOpacity(mat, alpha);
    const peek = mat === this.tibScrewPeekMat;
    _c1.copy(peek ? _peekBaseEmissive : _tiBaseEmissive).lerp(_tensionEmissive, tension * 0.55);
    mat.emissive.copy(_c1);
    mat.emissiveIntensity = (peek ? 0.16 : 0.2) + 0.18 * tension;
  }

  /**
   * The tibial wire comes in from outside the shin bone along its screw's axis. The femoral one goes up its screw's
   * axis into the socket but is drawn only from the notch mouth in: whole, it would reach back across the joint.
   */
  private placeGuidewire(bone: "femur" | "tibia", wireIn: number, alpha: number): void {
    const rig = bone === "femur" ? this.femGuidewire : this.tibGuidewire;
    const seg = bone === "femur" ? this.femScrewVec : this.tibScrewVec;
    const show = alpha > 0.004 && wireIn > 0.004;
    rig.group.visible = show;
    if (!show) return;

    rig.group.quaternion.setFromUnitVectors(UP, seg.dir);
    if (bone === "tibia") {
      rig.group.position.copy(seg.from).add(seg.offset).addScaledVector(seg.dir, -seg.length * 0.45 + seg.length * 1.55 * wireIn);
      return;
    }
    const inside = this.femWireReach * clamp01(wireIn);
    rig.group.position.copy(seg.from).add(seg.offset).addScaledVector(seg.dir, this.femWireMouth + inside);
    rig.tip.scale.y = Math.max(1e-4, Math.min(1, inside / rig.tipLength));
    rig.shaft.visible = inside > rig.tipLength;
    rig.shaft.scale.y = Math.max(1e-4, inside - rig.tipLength);
  }

  private placeArthroscope(scopeIn: number, sweep: number, alpha: number, timeSec: number): void {
    const show = alpha > 0.004 && scopeIn > 0.004;
    this.scopeRig.group.visible = show;
    if (!show) return;

    const s = this.landmarks.scale;
    // Anterolateral portal (+X, +Z near the joint line).
    _v1.copy(this.landmarks.aclCenter).add(_v4.set(s * 0.58, -s * 0.08, s * 0.78));
    // It looks from the medial meniscus across the notch to the lateral one.
    if (sweep < 0.5) _v2.copy(this.landmarks.medialTarget).lerp(this.landmarks.aclCenter, sweep * 2);
    else _v2.copy(this.landmarks.aclCenter).lerp(this.landmarks.lateralTarget, (sweep - 0.5) * 2);
    _v3.copy(_v1).sub(_v2).normalize();
    const standOff = s * (0.3 + (1 - scopeIn) * 0.85);
    this.scopeRig.group.position.copy(_v2).addScaledVector(_v3, standOff);
    _m1.lookAt(this.scopeRig.group.position, _v2, UP);
    this.scopeRig.group.quaternion.setFromRotationMatrix(_m1);

    // The beam reaches what the scope looks at, where a soft patch of light sits.
    const reach = standOff * 0.92;
    this.scopeRig.lightCone.scale.set(s * 0.2, s * 0.2, reach);
    this.scopeRig.spot.position.set(0, 0, -reach * 0.94);
    const glow = alpha * range(scopeIn, 0.3, 1) * (0.9 + 0.1 * Math.sin(timeSec * 3.2));
    this.mats.lightCone.opacity = glow;
    this.mats.lightSpot.opacity = glow;
  }

  private placeShaver(shaverIn: number, spin: number, alpha: number): void {
    const show = alpha > 0.004 && shaverIn > 0.004;
    this.shaverRig.group.visible = show;
    if (!show) return;

    const s = this.landmarks.scale;
    // Anteromedial working portal (-X, +Z near the joint line).
    _v1.copy(this.landmarks.aclCenter).add(_v4.set(-s * 0.54, -s * 0.12, s * 0.74));
    // Works up and down the torn ligament's length, between where its two stumps sit.
    const reach = 0.5 + 0.32 * Math.sin(spin * Math.PI * 5);
    _v2.copy(this.landmarks.aclTibial).lerp(this.landmarks.aclFemoral, reach);
    _v2.x += Math.cos(spin * Math.PI * 4) * s * 0.04;
    _v3.copy(_v1).sub(_v2).normalize();

    const standOff = s * (0.04 + (1 - shaverIn) * 0.82);
    this.shaverRig.group.position.copy(_v2).addScaledVector(_v3, standOff);
    _m1.lookAt(this.shaverRig.group.position, _v2, UP);
    this.shaverRig.group.quaternion.setFromRotationMatrix(_m1);
    this.shaverRig.blade.rotation.z = Math.sin(spin * Math.PI * 28) * 0.95;
  }

  /**
   * The ring goes round the hamstring tendon on its own centre line and slides from the shin end upwards, its rod
   * trailing back down the tendon; coming in and going out it travels along the same line, below the tendon.
   */
  private placeStripper(stripperIn: number, slide: number, alpha: number): void {
    const show = alpha > 0.004 && stripperIn > 0.004;
    this.stripperRig.group.visible = show;
    if (!show) return;

    const t = this.landmarks.hamstring;
    const u = 0.18 + 0.52 * slide - 0.35 * (1 - stripperIn);
    along(t, u, _v1, _v2);
    this.stripperRig.group.position.copy(_v1);
    this.stripperRig.group.quaternion.setFromUnitVectors(UP, _v2);
  }

  /** World-space anchor point for floating 3D surgery callout labels (StageScene.project). */
  anchor(id: string): Vector3 | null {
    if (id === "implant:scope" && this.scopeRig.group.visible) {
      return this.scopeRig.group.getWorldPosition(new Vector3());
    }
    if (id === "implant:stripper" && this.stripperRig.group.visible) {
      return this.stripperRig.group.getWorldPosition(new Vector3());
    }
    if (id === "implant:shaver" && this.shaverRig.group.visible) {
      return this.shaverRig.group.getWorldPosition(new Vector3());
    }
    if (id === "implant:button" && this.buttonRig.group.visible && this.buttonPlateMat.opacity > 0.25) {
      return this.buttonRig.platePivot.getWorldPosition(new Vector3());
    }
    if (id === "implant:screw-tibia" && this.tibScrewMesh.visible) {
      const m = this.tibScrewMesh.material as MeshStandardMaterial;
      if (m.opacity > 0.25) return this.tibScrewMesh.getWorldPosition(new Vector3());
    }
    if (id === "implant:screw-femur" && this.femScrewMesh.visible && this.femScrewMat.opacity > 0.25) {
      return this.femScrewMesh.getWorldPosition(new Vector3());
    }
    if (id === "implant:graft" && (this.hamstringMesh.visible || this.btbMesh.visible) && this.mats.graft.opacity > 0.25) {
      const parent = this.hamstringMesh.parent;
      if (!parent) return null;
      return this.landmarks.aclCenter.clone().applyMatrix4(parent.matrixWorld);
    }
    if (id === "implant:femoral-tunnel" && this.femTunnel.group.visible && this.femCavityMat.opacity > 0.2) {
      const parent = this.femTunnel.group.parent;
      if (!parent) return null;
      return this.femTunnelVec.from.clone().lerp(this.femTunnelVec.to, 0.55).applyMatrix4(parent.matrixWorld);
    }
    if (id === "implant:tibial-tunnel" && this.tibTunnel.group.visible && this.tibCavityMat.opacity > 0.2) {
      const parent = this.tibTunnel.group.parent;
      if (!parent) return null;
      return this.tibTunnelVec.from.clone().lerp(this.tibTunnelVec.to, 0.55).applyMatrix4(parent.matrixWorld);
    }
    return null;
  }

  dispose(): void {
    disposeHardwareMaterials(this.mats);
    for (const m of this.extraMaterials) m.dispose();
    for (const g of this.geometries) g.dispose();
    for (const h of this.holders) h.removeFromParent();
    this.extraMaterials.length = 0;
    this.geometries.length = 0;
    this.holders.length = 0;
    this.items.clear();
  }
}
