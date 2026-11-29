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
  kneeSurgeryFrame,
  type GraftVariant,
  type KneeSurgeryFrame,
  type KneeSurgeryStep,
} from "./knee/surgeryMotion";
import {
  ORDER_HARDWARE,
  buildArthroscope,
  buildBTBGraftGeometry,
  buildCorticalButton,
  buildFlutedReamer,
  buildGuidePin,
  buildInterferenceScrewGeometry,
  buildQuadrupledGraftGeometry,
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
  type HardwareMaterials,
  type ShaverRig,
  type SimpleToolRig,
  type SteppedTunnelRig,
} from "./knee/tools";

/** Seconds each shape takes to grow in legacy set() mode when not scrubbed; reduced motion snaps to 1. */
const GROW: Record<ImplantKind, number> = { tunnel: 1.35, graft: 1.85, screw: 1.45, button: 1.25 };
const FADE = 0.36;

// Pre-allocated scratch math: zero per-frame heap allocations inside advance() or placement helpers.
const UP = new Vector3(0, 1, 0);
const _v1 = new Vector3();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _v4 = new Vector3();
const _q1 = new Quaternion();
const _q2 = new Quaternion();
const _m1 = new Matrix4();
const _c1 = new Color();

const _btnBaseEmissive = new Color("#52647c");
const _tensionEmissive = new Color("#8ab4f8");
const _peekBaseEmissive = new Color("#6980a1");

export interface KneeSurgeryPlayback {
  step: KneeSurgeryStep;
  variant: GraftVariant;
  progress: number | null;
  key: string;
}

interface Landmarks {
  aclCenter: Vector3;
  medialTarget: Vector3;
  lateralTarget: Vector3;
  hamstringFrom: Vector3;
  hamstringTo: Vector3;
  patellarFrom: Vector3;
  patellarTo: Vector3;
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
const linear = (t: number, a: number, b: number) => clamp01((t - a) / Math.max(1e-5, b - a));
const bell = (t: number, a: number, peakA: number, peakB: number, b: number) => {
  if (t <= a || t >= b) return 0;
  if (t < peakA) return range(t, a, peakA);
  if (t <= peakB) return 1;
  return 1 - range(t, peakB, b);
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

/** Measures a mesh's bounding box in knee-root space, returning null if absent. */
function rootBoundsOf(mesh: Mesh | undefined, toRoot: Matrix4): Box3 | null {
  if (!mesh) return null;
  const pos = mesh.geometry.getAttribute("position");
  if (!pos || pos.count === 0) return null;
  const own = toRoot.clone().multiply(mesh.matrixWorld);
  const box = new Box3();
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    box.expandByPoint(p.fromBufferAttribute(pos, i).applyMatrix4(own));
  }
  return box.isEmpty() ? null : box;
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

/** Sets opacity on a material while switching transparency cleanly so solid hardware keeps crisp depth writes. */
function setSolidOpacity(mat: MeshStandardMaterial, opacity: number): void {
  const clamped = clamp01(opacity);
  mat.opacity = clamped;
  const needBlend = clamped < 0.995;
  if (mat.transparent !== needBlend) {
    mat.transparent = needBlend;
    mat.needsUpdate = true;
  }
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
  private readonly buttonSteelMat: MeshStandardMaterial;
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

  private readonly tibPin: SimpleToolRig;
  private readonly tibReamer: FlutedReamerRig;
  private readonly femPin: SimpleToolRig;
  private readonly femReamer: FlutedReamerRig;
  private readonly femGuidewire: SimpleToolRig;
  private readonly tibGuidewire: SimpleToolRig;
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
  private readonly buttonPos: Vector3;
  private readonly buttonAxis: Vector3;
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
    const own = toRoot.clone().multiply(acl.matrixWorld);
    const pos = acl.geometry.getAttribute("position");
    const flat = new Float32Array(pos.count * 3);
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) p.fromBufferAttribute(pos, i).applyMatrix4(own).toArray(flat, i * 3);
    const axis = ligamentAxis(flat);
    if (!axis) return null;

    const femur = mesh("femur");
    const tibia = mesh("tibia");
    const raycast = makeBoneRaycast(root, toRoot, femur, tibia);
    const plan = planImplants(axis, raycast);

    const aclCenter = vec(axis.femoral).add(vec(axis.tibial)).multiplyScalar(0.5);
    const scale = axis.length;

    const medBox = rootBoundsOf(mesh("medial_meniscus"), toRoot);
    const latBox = rootBoundsOf(mesh("lateral_meniscus"), toRoot);
    const semiBox = rootBoundsOf(mesh("semitendinosus_tendon"), toRoot) ?? rootBoundsOf(mesh("gracilis_tendon"), toRoot);
    const patBox = rootBoundsOf(mesh("patellar_ligament"), toRoot);

    const medialTarget = medBox
      ? medBox.getCenter(new Vector3())
      : aclCenter.clone().add(new Vector3(-scale * 0.42, -scale * 0.25, scale * 0.14));
    const lateralTarget = latBox
      ? latBox.getCenter(new Vector3())
      : aclCenter.clone().add(new Vector3(scale * 0.45, -scale * 0.18, -scale * 0.08));

    const hamstringFrom = semiBox
      ? new Vector3((semiBox.min.x + semiBox.max.x) * 0.5, semiBox.min.y + (semiBox.max.y - semiBox.min.y) * 0.12, semiBox.max.z - (semiBox.max.z - semiBox.min.z) * 0.22)
      : new Vector3(-scale * 0.55, -scale * 1.05, -scale * 0.15);
    const hamstringTo = semiBox
      ? new Vector3((semiBox.min.x + semiBox.max.x) * 0.5, semiBox.min.y + (semiBox.max.y - semiBox.min.y) * 0.86, semiBox.min.z + (semiBox.max.z - semiBox.min.z) * 0.28)
      : new Vector3(-scale * 0.50, scale * 0.95, -scale * 0.58);

    const patellarFrom = patBox
      ? new Vector3((patBox.min.x + patBox.max.x) * 0.5, patBox.min.y + (patBox.max.y - patBox.min.y) * 0.12, patBox.max.z * 0.92)
      : new Vector3(scale * 0.28, -scale * 1.0, scale * 0.82);
    const patellarTo = patBox
      ? new Vector3((patBox.min.x + patBox.max.x) * 0.5, patBox.max.y - (patBox.max.y - patBox.min.y) * 0.12, patBox.max.z * 0.96)
      : new Vector3(scale * 0.28, scale * 0.38, scale * 0.92);

    return new Implants(
      root,
      { femur, tibia },
      plan,
      { aclCenter, medialTarget, lateralTarget, hamstringFrom, hamstringTo, patellarFrom, patellarTo, scale },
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

    // Precompute segment geometry vectors once at construction (zero per-frame allocations).
    this.femTunnelVec = segmentVectors(plan.tunnel.femur);
    this.tibTunnelVec = segmentVectors(plan.tunnel.tibia);
    this.femScrewVec = segmentVectors(plan.screw.femur, plan.screwOffset.femur);
    this.tibScrewVec = segmentVectors(plan.screw.tibia, plan.screwOffset.tibia);
    this.femSocketLen = vec(plan.femoralSocket.from).distanceTo(vec(plan.femoralSocket.to));
    this.femChannelLen = Math.max(1e-4, vec(plan.femoralChannel.from).distanceTo(vec(plan.femoralChannel.to)));
    this.buttonPos = vec(plan.button.at);
    this.buttonAxis = vec(plan.button.axis).normalize();

    this.mats = createHardwareMaterials();
    const trackMat = <T extends Material>(m: T): T => {
      this.extraMaterials.push(m);
      return m;
    };

    // Clone per-component opacity-bearing materials so tibial & femoral tunnels/screws fade independently.
    this.tibCavityMat = trackMat(this.mats.cavity.clone());
    this.tibVeilMat = trackMat(this.mats.veil.clone());
    this.tibCollarMat = trackMat(this.mats.collar.clone());
    this.femCavityMat = trackMat(this.mats.cavity.clone());
    this.femVeilMat = trackMat(this.mats.veil.clone());
    this.femCollarMat = trackMat(this.mats.collar.clone());
    this.femScrewMat = trackMat(this.mats.titaniumScrew.clone());
    this.tibScrewPeekMat = trackMat(this.mats.peekScrew.clone());
    this.tibScrewTiMat = trackMat(this.mats.titaniumScrew.clone());
    this.buttonSteelMat = trackMat(this.mats.steel.clone());
    this.buttonDarkMat = trackMat(this.mats.dark.clone());
    this.buttonLoopMat = trackMat(this.mats.sutureWhite.clone());

    // 1. Stepped Femoral Tunnel (blind socket + narrow 4.5 mm cortical channel) & Tibial Tunnel.
    this.femTunnel = buildSteppedTunnel(
      plan.femoralSocket.radius,
      plan.femoralChannel.radius,
      this.femCavityMat,
      this.femVeilMat,
      this.femCollarMat,
    );
    this.femTunnel.group.visible = false;
    inFemur.add(this.femTunnel.group);
    this.geometries.push(...this.femTunnel.geometries);

    this.tibTunnel = buildSteppedTunnel(
      plan.tunnel.tibia.radius,
      null,
      this.tibCavityMat,
      this.tibVeilMat,
      this.tibCollarMat,
    );
    this.tibTunnel.group.visible = false;
    inTibia.add(this.tibTunnel.group);
    this.geometries.push(...this.tibTunnel.geometries);

    // 2. Grafts: 4-strand braided hamstring autograft AND BTB patellar tendon + cancellous bone blocks.
    const graftCurve = new CatmullRomCurve3(plan.graft.line.map(vec));
    this.hamstringData = buildQuadrupledGraftGeometry(graftCurve, plan.graft.radius, 60);
    this.btbData = buildBTBGraftGeometry(graftCurve, plan.graft.radius, 56);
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
    this.hamstringMesh.renderOrder = ORDER_HARDWARE;
    this.hamstringMesh.visible = false;

    this.btbMesh = new Mesh(this.btbData.geometry, this.mats.graft);
    this.btbMesh.name = "graft-btb";
    this.btbMesh.renderOrder = ORDER_HARDWARE;
    this.btbMesh.visible = false;
    across.add(this.hamstringMesh, this.btbMesh);

    // 3. Helically threaded cannulated interference screws (shared unit geometry scaled per bone, eccentrically offset).
    const screwGeo = buildInterferenceScrewGeometry(1, 1);
    this.geometries.push(screwGeo);

    this.femScrewMesh = new Mesh(screwGeo, this.femScrewMat);
    this.femScrewMesh.name = "screw-femur";
    this.femScrewMesh.scale.set(plan.screw.femur.radius * 0.72, this.femScrewVec.length, plan.screw.femur.radius * 0.72);
    this.femScrewMesh.renderOrder = ORDER_HARDWARE;
    this.femScrewMesh.visible = false;
    inFemur.add(this.femScrewMesh);

    this.tibScrewMesh = new Mesh(screwGeo, this.tibScrewPeekMat);
    this.tibScrewMesh.name = "screw-tibia";
    this.tibScrewMesh.scale.set(plan.screw.tibia.radius * 0.74, this.tibScrewVec.length, plan.screw.tibia.radius * 0.74);
    this.tibScrewMesh.renderOrder = ORDER_HARDWARE;
    this.tibScrewMesh.visible = false;
    inTibia.add(this.tibScrewMesh);

    // 4. Oblong chamfered titanium cortical suspension button + white adjustable suture loop.
    this.buttonLength = plan.button.radius * 1.48;
    const buttonWidth = plan.femoralChannel.radius * 1.24;
    this.buttonThickness = plan.femoralChannel.radius * 0.56;
    this.buttonRig = buildCorticalButton(
      buttonWidth,
      this.buttonLength,
      this.buttonThickness,
      this.buttonSteelMat,
      this.buttonDarkMat,
      this.buttonLoopMat,
    );
    this.buttonRig.group.visible = false;
    inFemur.add(this.buttonRig.group);
    this.geometries.push(...this.buttonRig.geometries);

    // 5. Procedural Surgical Instruments: K-wires, fluted reamers, Nitinol guidewires, passing suture, arthroscope, shaver, stripper.
    const pinR = plan.tunnel.tibia.radius * 0.16;
    this.tibPin = buildGuidePin(pinR, this.tibTunnelVec.length * 1.7, this.mats.steel);
    this.tibPin.group.visible = false;
    inTibia.add(this.tibPin.group);
    this.geometries.push(...this.tibPin.geometries);

    this.tibReamer = buildFlutedReamer(
      plan.tunnel.tibia.radius * 0.94,
      this.tibTunnelVec.length * 1.6,
      this.mats.steel,
      this.mats.dark,
      this.mats.titaniumScrew,
    );
    this.tibReamer.group.visible = false;
    inTibia.add(this.tibReamer.group);
    this.geometries.push(...this.tibReamer.geometries);

    this.femPin = buildGuidePin(pinR, this.femTunnelVec.length * 1.75, this.mats.steel);
    this.femPin.group.visible = false;
    inFemur.add(this.femPin.group);
    this.geometries.push(...this.femPin.geometries);

    this.femReamer = buildFlutedReamer(
      plan.femoralSocket.radius * 0.94,
      this.femTunnelVec.length * 1.55,
      this.mats.steel,
      this.mats.dark,
      this.mats.titaniumScrew,
    );
    this.femReamer.group.visible = false;
    inFemur.add(this.femReamer.group);
    this.geometries.push(...this.femReamer.geometries);

    this.femGuidewire = buildGuidePin(pinR * 0.8, this.femTunnelVec.length * 1.5, this.mats.steel);
    this.femGuidewire.group.visible = false;
    inFemur.add(this.femGuidewire.group);
    this.geometries.push(...this.femGuidewire.geometries);

    this.tibGuidewire = buildGuidePin(pinR * 0.8, this.tibTunnelVec.length * 1.5, this.mats.steel);
    this.tibGuidewire.group.visible = false;
    inTibia.add(this.tibGuidewire.group);
    this.geometries.push(...this.tibGuidewire.geometries);

    // Royal-blue passing suture threading from outside tibial cortex -> graft path -> out lateral femoral cortex.
    const suturePts = [
      this.tibTunnelVec.to.clone().addScaledVector(this.tibTunnelVec.dir, this.tibTunnelVec.length * 0.22),
      ...plan.graft.line.map(vec),
      this.buttonPos.clone(),
      this.buttonPos.clone().addScaledVector(this.buttonAxis, this.femTunnelVec.length * 0.36),
    ];
    const sutureGeo = new TubeGeometry(new CatmullRomCurve3(suturePts), 32, plan.graft.radius * 0.15, 6, false);
    this.passingSutureIndices = 32 * 6 * 6;
    this.geometries.push(sutureGeo);
    this.passingSutureMesh = new Mesh(sutureGeo, this.mats.sutureBlue);
    this.passingSutureMesh.renderOrder = ORDER_HARDWARE;
    this.passingSutureMesh.visible = false;
    across.add(this.passingSutureMesh);

    this.scopeRig = buildArthroscope(landmarks.scale, this.mats.steel, this.mats.dark, this.mats.lightCone);
    this.scopeRig.group.visible = false;
    across.add(this.scopeRig.group);
    this.geometries.push(...this.scopeRig.geometries);

    this.shaverRig = buildShaver(landmarks.scale, this.mats.steel, this.mats.dark);
    this.shaverRig.group.visible = false;
    across.add(this.shaverRig.group);
    this.geometries.push(...this.shaverRig.geometries);

    this.stripperRig = buildTendonStripper(landmarks.scale, this.mats.steel, this.mats.dark);
    this.stripperRig.group.visible = false;
    across.add(this.stripperRig.group);
    this.geometries.push(...this.stripperRig.geometries);

    // Register the 6 legacy implant keys for full backwards compatibility with set()/hold()/grown().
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

  /** Bends the active graft along with the shin bone during interactive Lachman / drawer dragging. */
  moveShin(matrix: Matrix4): void {
    this.lastShin = matrix;
    this.shinBent = true;
    this.movingHamstring.move(matrix);
    this.movingBTB.move(matrix);
  }

  /** Switches between quadrupled braided hamstring (+ PEEK screw + cortical button) and BTB (+ dual titanium screws). */
  setVariant(variant: GraftVariant): void {
    this.variant = variant;
    this.variantExplicit = true;
  }

  /** Drives all hardware and procedural instruments from a named knee.json surgery step, or null for legacy set()/hold(). */
  setSurgery(playback: KneeSurgeryPlayback | null): void {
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

  /** Applies subtle taut highlight on the graft and anchor glow on hardware when the reconstructed shin hits its stop. */
  setTension(amount: number): void {
    this.tension = clamp01(amount);
  }

  /** Applies biological ligamentization remodeling sweep (0 ivory tendon -> 1 living vascularized ligament). */
  setHealed(amount: number): void {
    this.healed = clamp01(amount);
  }

  /** Opacity multiplier (0..1) for the torn ACL remnant mesh in StageScene, synced with arthroscopic shaver clearance. */
  remnantOpacity(): number {
    return this.lastRemnant;
  }

  /** What to show from now on in legacy mode; whatever is not asked for fades out. */
  set(asks: readonly ImplantAsk[]): void {
    const wanted = new Set(asks.map((a) => this.keyOf(a)));
    for (const [key, item] of this.items) item.want = wanted.has(key) ? 1 : 0;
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
      if (kind === "tunnel") return bone === "femur" ? f.femoralTunnel : f.tibialTunnel;
      return bone === "femur" ? f.femoralScrewIn : f.tibialScrewIn;
    }
    return this.items.get(kind === "graft" ? "graft" : `${kind}:${bone}`)?.grow ?? 0;
  }

  /**
   * Advances one frame. Note: `on.hush` is intentionally NOT applied to the graft so the bent braided/BTB graft
   * remains crisply visible whenever the shin moves!
   */
  advance(dt: number, on: { reduced: boolean; level: number; hush: number; timeSec?: number }): void {
    const stageLevel = clamp01(on.level);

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
      this.applySurgeryFrame(frame, stageLevel, on.timeSec ?? 0);
      return;
    }

    this.lastRemnant = 1;
    // Update legacy item envelopes.
    for (const item of this.items.values()) {
      item.level = on.reduced ? item.want : approach(item.level, item.want, dt / FADE);
      if (item.level === 0 && item.want === 0) item.grow = 0;
      else if (item.want === 1) item.grow = item.held ?? (on.reduced ? 1 : approach(item.grow, 1, dt / GROW[item.kind]));
      if (item.held !== null && item.want === 1) item.level = 1;
    }

    this.applyLegacyItems(stageLevel, on.reduced);
  }

  /** Drives every hardware element and instrument from an explicit KneeSurgeryFrame. */
  private applySurgeryFrame(f: KneeSurgeryFrame, stageLevel: number, timeSec: number): void {
    const isHamstring = this.variant === "hamstring";
    const vis = stageLevel > 0.004;

    // 1. Tunnels + outside-in tibial & inside-out femoral reaming tools.
    this.placeTibialTunnel(f.tibialTunnel, stageLevel * (f.tibialTunnel > 0.002 ? 1 : 0));
    this.placeFemoralTunnel(f.femoralTunnel, stageLevel * (f.femoralTunnel > 0.002 ? 1 : 0));
    this.placeTibialDrilling(f.tibialPinIn, f.tibialReamerIn, f.drillSpin, vis ? stageLevel : 0);
    this.placeFemoralDrilling(f.femoralPinIn, f.femoralReamerIn, f.drillSpin, vis ? stageLevel : 0);

    // 2. Passing suture + Braided/BTB Graft.
    this.placePassingSuture(f.suturePass, f.graftSlide, vis ? stageLevel : 0);
    const activeTension = Math.max(this.tension, f.stabilityPull * 0.75);
    const activeHealed = Math.max(this.healed, f.ligamentization);
    this.placeGraft(f.graftSlide, stageLevel * (f.graftSlide > 0.002 ? 1 : 0), activeHealed, activeTension);

    // 3. Cortical button (hamstring) + Eccentric interference screws + Nitinol guidewires.
    const btnAlpha = isHamstring && f.buttonProgress > 0.002 ? stageLevel : 0;
    this.placeCorticalButton(f.buttonProgress, f.buttonFlip, f.loopCinch, btnAlpha, activeTension);

    const tibScrewAlpha = f.tibialScrewIn > 0.002 ? stageLevel : 0;
    const femScrewAlpha = !isHamstring && f.femoralScrewIn > 0.002 ? stageLevel : 0;
    this.tibScrewMesh.material = isHamstring ? this.tibScrewPeekMat : this.tibScrewTiMat;
    this.placeScrew("tibia", f.tibialScrewIn, f.screwTurns * (isHamstring ? 4.5 : 9.0), tibScrewAlpha, activeTension);
    this.placeScrew("femur", f.femoralScrewIn, f.screwTurns * 9.0, femScrewAlpha, activeTension);

    // Guidewires sit inside whichever tunnel is actively receiving a screw.
    const femWireIn = !isHamstring && f.femoralScrewIn > 0 && f.femoralScrewIn < 1 ? f.guidewireIn : 0;
    const tibWireIn = (isHamstring || f.femoralScrewIn >= 0.98) ? f.guidewireIn : 0;
    this.placeGuidewire("femur", femWireIn, vis ? stageLevel : 0);
    this.placeGuidewire("tibia", tibWireIn, vis ? stageLevel : 0);

    // 4. Arthroscope, motorized shaver, and donor tendon stripper.
    this.placeArthroscope(f.scopeIn, f.scopeSweep, vis ? stageLevel : 0, timeSec);
    this.placeShaver(f.shaverIn, f.shaverSpin, vis ? stageLevel : 0);
    this.placeStripper(f.stripperIn, f.stripperSlide, isHamstring, vis ? stageLevel : 0);
  }

  /**
   * Drives rich multi-beat hardware + procedural tool choreography directly from legacy item `grow` (0..1),
   * so existing StageScene set()/hold() callers immediately get pins, spinning reamers, passing suture,
   * 90-degree cortical button flip, and eccentric screw insertion with clean tool retraction at grow = 1!
   */
  private applyLegacyItems(stageLevel: number, reduced: boolean): void {
    const tibT = this.items.get("tunnel:tibia")!;
    const femT = this.items.get("tunnel:femur")!;
    const gr = this.items.get("graft")!;
    const btn = this.items.get("button:femur")!;
    const tibS = this.items.get("screw:tibia")!;
    const femS = this.items.get("screw:femur")!;

    // Hide step-only instruments in legacy mode.
    this.scopeRig.group.visible = false;
    this.shaverRig.group.visible = false;
    this.stripperRig.group.visible = false;

    const isHamstring = this.variant === "hamstring";

    // Tibial tunnel: K-wire (0..0.24 in, 0.78..0.96 out) -> spinning reamer bores outside-in (0.18..0.72) -> clean retract by 1.
    const tG = tibT.grow;
    const tLevel = tibT.level * stageLevel;
    const tibBore = reduced ? tG : range(tG, 0.16, 0.72);
    const tibPinIn = reduced ? 0 : bell(tG, 0.0, 0.18, 0.76, 0.96);
    const tibReamIn = reduced ? 0 : bell(tG, 0.14, 0.68, 0.72, 0.96);
    this.placeTibialTunnel(tibBore, tLevel);
    this.placeTibialDrilling(tibPinIn, tibReamIn, linear(tG, 0.14, 0.94), tLevel);

    // Femoral stepped tunnel: K-wire -> spinning stepped reamer bores wide socket + 4.5 mm cortex channel -> retract by 1.
    const fG = femT.grow;
    const fLevel = femT.level * stageLevel;
    const femBore = reduced ? fG : range(fG, 0.16, 0.74);
    const femPinIn = reduced ? 0 : bell(fG, 0.0, 0.18, 0.78, 0.96);
    const femReamIn = reduced ? 0 : bell(fG, 0.14, 0.70, 0.74, 0.96);
    this.placeFemoralTunnel(femBore, fLevel);
    this.placeFemoralDrilling(femPinIn, femReamIn, linear(fG, 0.14, 0.94), fLevel);

    // Graft passage: royal-blue passing suture leads (0..0.22 in, 0.78..0.96 out) -> braided/BTB graft glides smoothly up.
    const gG = gr.grow;
    const gLevel = gr.level * stageLevel;
    const gSlide = reduced ? gG : range(gG, 0.12, 0.88);
    const sutureIn = reduced ? 0 : bell(gG, 0.0, 0.20, 0.78, 0.96);
    this.placePassingSuture(sutureIn, gSlide, gLevel);
    this.placeGraft(gSlide, gLevel, this.healed, this.tension);

    // Cortical button: emerges lengthwise (0..0.42) -> iconic 90-degree flip (0.42..0.74) -> loop cinches tight (0.74..1.0).
    const bG = btn.grow;
    const bLevel = btn.level * stageLevel;
    const bProg = reduced ? bG : range(bG, 0.0, 0.42);
    const bFlip = reduced ? bG : range(bG, 0.42, 0.74);
    const bCinch = reduced ? bG : range(bG, 0.74, 1.0);
    this.placeCorticalButton(bProg, bFlip, bCinch, bLevel, this.tension);

    // Tibial & Femoral interference screws: Nitinol guidewire (0..0.22 in, 0.82..1.0 out) + 4.5-turn eccentric screw (0.18..0.85).
    this.tibScrewMesh.material = isHamstring ? this.tibScrewPeekMat : this.tibScrewTiMat;
    const tsG = tibS.grow;
    const tsLevel = tibS.level * stageLevel;
    const tsIn = reduced ? tsG : range(tsG, 0.18, 0.85);
    const tsWire = reduced ? 0 : bell(tsG, 0.0, 0.22, 0.82, 0.99);
    this.placeScrew("tibia", tsIn, linear(tsG, 0.18, 0.85) * 4.5, tsLevel, this.tension);
    this.placeGuidewire("tibia", tsWire, tsLevel);

    const fsG = femS.grow;
    const fsLevel = femS.level * stageLevel;
    const fsIn = reduced ? fsG : range(fsG, 0.18, 0.85);
    const fsWire = reduced ? 0 : bell(fsG, 0.0, 0.22, 0.82, 0.99);
    this.placeScrew("femur", fsIn, linear(fsG, 0.18, 0.85) * 4.5, fsLevel, this.tension);
    this.placeGuidewire("femur", fsWire, fsLevel);
  }

  private placeTibialTunnel(progress: number, alpha: number): void {
    const show = alpha > 0.004 && progress > 0.004;
    this.tibTunnel.group.visible = show;
    if (!show) return;

    // Outside-in tibial tunnel grows from outer anteromedial cortex (`to`) inward toward tibial plateau (`from`).
    _v1.copy(this.tibTunnelVec.dir).negate();
    this.tibTunnel.group.position.copy(this.tibTunnelVec.to);
    this.tibTunnel.group.quaternion.setFromUnitVectors(UP, _v1);

    const curLen = Math.max(1e-4, this.tibTunnelVec.length * progress);
    this.tibTunnel.socketGroup.scale.set(1, curLen, 1);
    this.tibTunnel.entryRing.position.set(0, 0, 0);
    this.tibTunnel.entryRing.visible = true;
    this.tibTunnel.exitRing.position.set(0, this.tibTunnelVec.length, 0);
    this.tibTunnel.exitRing.visible = progress > 0.90;

    this.tibCavityMat.opacity = 0.78 * alpha;
    this.tibVeilMat.opacity = 0.14 * alpha;
    this.tibCollarMat.opacity = 0.92 * alpha;
  }

  private placeFemoralTunnel(progress: number, alpha: number): void {
    const show = alpha > 0.004 && progress > 0.004;
    this.femTunnel.group.visible = show;
    if (!show) return;

    this.femTunnel.group.position.copy(this.femTunnelVec.from);
    this.femTunnel.group.quaternion.setFromUnitVectors(UP, this.femTunnelVec.dir);

    const sockP = clamp01(progress / 0.72);
    const chanP = clamp01((progress - 0.68) / 0.32);

    this.femTunnel.socketGroup.scale.set(1, Math.max(1e-4, this.femSocketLen * sockP), 1);
    this.femTunnel.entryRing.position.set(0, 0, 0);
    this.femTunnel.entryRing.visible = true;

    if (this.femTunnel.stepRing) {
      this.femTunnel.stepRing.position.set(0, this.femSocketLen, 0);
      this.femTunnel.stepRing.visible = sockP > 0.92;
    }
    if (this.femTunnel.channelGroup) {
      this.femTunnel.channelGroup.visible = chanP > 0.005;
      this.femTunnel.channelGroup.position.set(0, this.femSocketLen, 0);
      this.femTunnel.channelGroup.scale.set(1, Math.max(1e-4, this.femChannelLen * chanP), 1);
    }
    this.femTunnel.exitRing.position.set(0, this.femTunnelVec.length, 0);
    this.femTunnel.exitRing.visible = chanP > 0.90;

    this.femCavityMat.opacity = 0.78 * alpha;
    this.femVeilMat.opacity = 0.14 * alpha;
    this.femCollarMat.opacity = 0.92 * alpha;
  }

  private placeTibialDrilling(pinIn: number, reamerIn: number, spin: number, alpha: number): void {
    // Outside-in direction: +Y points from outer anteromedial tibial cortex inward toward joint plateau.
    _v1.copy(this.tibTunnelVec.dir).negate();
    _q1.setFromUnitVectors(UP, _v1);

    const showPin = alpha > 0.004 && pinIn > 0.004;
    this.tibPin.group.visible = showPin;
    if (showPin) {
      const travel = -this.tibTunnelVec.length * 0.45 + (this.tibTunnelVec.length * 1.52) * pinIn;
      this.tibPin.group.position.copy(this.tibTunnelVec.to).addScaledVector(_v1, travel);
      this.tibPin.group.quaternion.copy(_q1);
    }

    const showReam = alpha > 0.004 && reamerIn > 0.004;
    this.tibReamer.group.visible = showReam;
    if (showReam) {
      const travel = -this.tibTunnelVec.length * 0.18 + (this.tibTunnelVec.length * 1.18) * reamerIn;
      this.tibReamer.group.position.copy(this.tibTunnelVec.to).addScaledVector(_v1, travel);
      this.tibReamer.group.quaternion.copy(_q1);
      this.tibReamer.spinGroup.rotation.y = spin * Math.PI * 18;
    }
  }

  private placeFemoralDrilling(pinIn: number, reamerIn: number, spin: number, alpha: number): void {
    _q1.setFromUnitVectors(UP, this.femTunnelVec.dir);

    const showPin = alpha > 0.004 && pinIn > 0.004;
    this.femPin.group.visible = showPin;
    if (showPin) {
      const travel = -this.femTunnelVec.length * 0.40 + (this.femTunnelVec.length * 1.52) * pinIn;
      this.femPin.group.position.copy(this.femTunnelVec.from).addScaledVector(this.femTunnelVec.dir, travel);
      this.femPin.group.quaternion.copy(_q1);
    }

    const showReam = alpha > 0.004 && reamerIn > 0.004;
    this.femReamer.group.visible = showReam;
    if (showReam) {
      const travel = -this.femSocketLen * 0.22 + (this.femSocketLen * 1.24) * reamerIn;
      this.femReamer.group.position.copy(this.femTunnelVec.from).addScaledVector(this.femTunnelVec.dir, travel);
      this.femReamer.group.quaternion.copy(_q1);
      this.femReamer.spinGroup.rotation.y = spin * Math.PI * 18;
    }
  }

  private placePassingSuture(sutureIn: number, graftSlide: number, alpha: number): void {
    const show = alpha > 0.004 && sutureIn > 0.004;
    this.passingSutureMesh.visible = show;
    if (!show) return;
    // Lead smoothly ahead of the sliding graft, then withdraw cleanly out the lateral femoral cortex.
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
          updateGraftSlide(this.hamstringData, slide);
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
          updateGraftSlide(this.btbData, slide);
          this.lastSlideBTB = slide;
          this.shinBent = false;
        }
      } else if (this.lastSlideBTB < 0.999) {
        updateGraftSlide(this.btbData, 1);
        this.lastSlideBTB = 1;
        if (this.lastShin && this.shinBent) this.movingBTB.move(this.lastShin);
      }
    }

    // Update ligamentization + tension vertex colors only when values change.
    if (Math.abs(healed - this.lastColorLig) > 1e-3 || Math.abs(tension - this.lastColorTen) > 1e-3) {
      updateGraftColors(this.hamstringData, healed, tension);
      updateGraftColors(this.btbData, healed, tension);
      this.lastColorLig = healed;
      this.lastColorTen = tension;
      // Subtle warm living emissive shift with healing/tension.
      this.mats.graft.emissiveIntensity = 0.16 + 0.12 * tension + 0.06 * healed;
    }
  }

  private placeCorticalButton(
    progress: number,
    flip: number,
    cinch: number,
    alpha: number,
    tension: number,
  ): void {
    const show = alpha > 0.004 && progress > 0.004;
    this.buttonRig.group.visible = show;
    if (!show) return;

    this.buttonRig.group.position.copy(this.buttonPos);
    this.buttonRig.group.quaternion.setFromUnitVectors(UP, this.buttonAxis);

    // Beat 1: plate travels lengthwise (+Y) up the 4.5 mm channel until it clears the lateral femoral cortex.
    // Beat 2: pivots 90 degrees (rotation.z: 0 -> Math.PI / 2) and seats flush at y = thickness * 0.5.
    const emergeY = -this.femChannelLen * (1 - progress) + (this.buttonLength * 0.44) * progress * (1 - flip);
    const seatedY = this.buttonThickness * 0.5;
    const plateY = emergeY + (seatedY - emergeY) * flip;

    this.buttonRig.platePivot.position.set(0, plateY, 0);
    this.buttonRig.platePivot.rotation.set(0, 0, flip * (Math.PI / 2));

    // Beat 3: white adjustable suture loop stretches from button eyelets down to femoral socket roof, cinching snug.
    const loopBottom = -this.femChannelLen * (1.16 - 0.16 * cinch);
    const loopLen = Math.max(1e-4, plateY - loopBottom);
    this.buttonRig.loopGroup.position.set(0, plateY, 0);
    this.buttonRig.loopGroup.scale.set(1, loopLen, 1);

    setSolidOpacity(this.buttonSteelMat, alpha);
    setSolidOpacity(this.buttonDarkMat, alpha);
    setSolidOpacity(this.buttonLoopMat, alpha);

    // Subtle anchor highlight when reconstructed shin pulls taut against its firm stop.
    _c1.copy(_btnBaseEmissive).lerp(_tensionEmissive, tension * 0.65);
    this.buttonSteelMat.emissive.copy(_c1);
    this.buttonSteelMat.emissiveIntensity = 0.22 + 0.22 * tension;
  }

  private placeScrew(
    bone: "femur" | "tibia",
    progress: number,
    turns: number,
    alpha: number,
    tension: number,
  ): void {
    const mesh = bone === "femur" ? this.femScrewMesh : this.tibScrewMesh;
    const seg = bone === "femur" ? this.femScrewVec : this.tibScrewVec;
    const show = alpha > 0.004 && progress > 0.004;
    mesh.visible = show;
    if (!show) return;

    // Eccentrically offset alongside the graft so threads visibly wedge graft against the tunnel wall.
    mesh.position
      .copy(seg.from)
      .add(seg.offset)
      .addScaledVector(seg.dir, -seg.length * (1 - progress));
    _q1.setFromUnitVectors(UP, seg.dir);
    _q2.setFromAxisAngle(UP, turns * Math.PI * 2);
    mesh.quaternion.copy(_q1).multiply(_q2);

    const mat = mesh.material as MeshStandardMaterial;
    setSolidOpacity(mat, alpha);
    const baseE = mat === this.tibScrewPeekMat ? _peekBaseEmissive : _btnBaseEmissive;
    _c1.copy(baseE).lerp(_tensionEmissive, tension * 0.55);
    mat.emissive.copy(_c1);
    mat.emissiveIntensity = (mat === this.tibScrewPeekMat ? 0.18 : 0.22) + 0.18 * tension;
  }

  private placeGuidewire(bone: "femur" | "tibia", wireIn: number, alpha: number): void {
    const rig = bone === "femur" ? this.femGuidewire : this.tibGuidewire;
    const seg = bone === "femur" ? this.femScrewVec : this.tibScrewVec;
    const show = alpha > 0.004 && wireIn > 0.004;
    rig.group.visible = show;
    if (!show) return;

    const travel = -seg.length * 0.45 + seg.length * 1.55 * wireIn;
    rig.group.position.copy(seg.from).add(seg.offset).addScaledVector(seg.dir, travel);
    rig.group.quaternion.setFromUnitVectors(UP, seg.dir);
  }

  private placeArthroscope(scopeIn: number, sweep: number, alpha: number, timeSec: number): void {
    const show = alpha > 0.004 && scopeIn > 0.004;
    this.scopeRig.group.visible = show;
    if (!show) return;

    const s = this.landmarks.scale;
    // Anterolateral keyhole portal (+X, +Z near joint line).
    _v1.copy(this.landmarks.aclCenter).add(_v4.set(s * 0.58, -s * 0.08, s * 0.78));
    // Target sweeps smoothly from medial meniscus -> intercondylar ACL notch -> lateral meniscus.
    if (sweep < 0.5) {
      _v2.copy(this.landmarks.medialTarget).lerp(this.landmarks.aclCenter, sweep * 2);
    } else {
      _v2.copy(this.landmarks.aclCenter).lerp(this.landmarks.lateralTarget, (sweep - 0.5) * 2);
    }
    // View direction from target toward portal (+Z axis of scope points back toward portal).
    _v3.copy(_v1).sub(_v2).normalize();
    const standOff = s * (0.30 + (1 - scopeIn) * 0.85);
    this.scopeRig.group.position.copy(_v2).addScaledVector(_v3, standOff);
    _m1.lookAt(this.scopeRig.group.position, _v2, UP);
    this.scopeRig.group.quaternion.setFromRotationMatrix(_m1);

    const pulse = 0.92 + 0.08 * Math.sin(timeSec * 3.2);
    this.mats.lightCone.opacity = 0.14 * alpha * scopeIn * pulse;
  }

  private placeShaver(shaverIn: number, spin: number, alpha: number): void {
    const show = alpha > 0.004 && shaverIn > 0.004;
    this.shaverRig.group.visible = show;
    if (!show) return;

    const s = this.landmarks.scale;
    // Anteromedial working portal (-X, +Z near joint line).
    _v1.copy(this.landmarks.aclCenter).add(_v4.set(-s * 0.54, -s * 0.12, s * 0.74));
    // Gentle debridement sweep across the ACL stump footprint while oscillating.
    const sweepY = Math.sin(spin * Math.PI * 6) * s * 0.14;
    const sweepX = Math.cos(spin * Math.PI * 4) * s * 0.05;
    _v2.copy(this.landmarks.aclCenter).add(_v4.set(sweepX, sweepY, 0));
    _v3.copy(_v1).sub(_v2).normalize();

    const standOff = s * (0.04 + (1 - shaverIn) * 0.82);
    this.shaverRig.group.position.copy(_v2).addScaledVector(_v3, standOff);
    _m1.lookAt(this.shaverRig.group.position, _v2, UP);
    this.shaverRig.group.quaternion.setFromRotationMatrix(_m1);

    // High-frequency oscillating inner cutting blade.
    this.shaverRig.blade.rotation.z = Math.sin(spin * Math.PI * 28) * 0.95;
  }

  private placeStripper(stripperIn: number, slide: number, isHamstring: boolean, alpha: number): void {
    const show = alpha > 0.004 && stripperIn > 0.004;
    this.stripperRig.group.visible = show;
    if (!show) return;

    const from = isHamstring ? this.landmarks.hamstringFrom : this.landmarks.patellarFrom;
    const to = isHamstring ? this.landmarks.hamstringTo : this.landmarks.patellarTo;
    _v1.copy(to).sub(from).normalize();
    _v2.copy(from).lerp(to, slide);
    // Enter cleanly from the skin surface outward along medial/anterior normal as stripperIn rises 0 -> 1.
    _v3.set(isHamstring ? -0.35 : 0, 0, isHamstring ? -0.12 : 0.35).multiplyScalar(this.landmarks.scale * (1 - stripperIn));

    this.stripperRig.group.position.copy(_v2).add(_v3);
    this.stripperRig.group.quaternion.setFromUnitVectors(UP, _v1);
  }

  /** World-space anchor point for floating 3D surgery callout labels (StageScene.project). */
  anchor(id: string): Vector3 | null {
    if (id === "implant:button" && this.buttonRig.group.visible && this.buttonSteelMat.opacity > 0.25) {
      return this.buttonRig.group.getWorldPosition(new Vector3());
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
