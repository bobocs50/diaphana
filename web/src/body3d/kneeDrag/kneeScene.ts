// The one knee of the drag prototype (?knee=drag): the real knee pack, the thigh fixed, the lower leg as one
// THREE.Group that the doctor drags against it (docs/FRONTEND.md 3.2b). A click makes a part current and red;
// a drag on the lower leg moves it by the rules in drag.ts; letting go springs it back. What spans the joint
// is bent along by skin.ts. Illustration only, never measurement (D-028).
import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group,
  HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, PerspectiveCamera, type PointLight, Quaternion,
  Raycaster, Scene, SphereGeometry, Vector2, Vector3, WebGLRenderer, type Object3D,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import kneeParts from "../../../../frontend/public/anatomy/knee.manifest.json";
const groups = new Map(kneeParts.map(part => [part.id, part.group]));
import { jointSide } from "../motions";
import {
  CALIBRATION, INJURY_SECONDS, REST, SHOW_SECONDS, atRest, clampPose, injuryFrame, injuryMatrix, lowerMatrix, respond, showInput, spanWeight, springBack, tension,
  type DragInput, type InjuryTrigger, type KneeMode, type Pose,
} from "./drag";
import { aclWeights, alongLine, blend, recoilStumps, stumpPairs } from "./skin";

export const ACL = "anterior_cruciate_ligament";
/** The doctor's red for the part being talked about (tokens.css --mark-damaged). */
export const CURRENT_RED = "#e23d2d";

export type Role = "upper" | "lower" | "acl" | "span" | "hidden";

/**
 * What each structure does in the prototype. The thigh bone, the kneecap and their cartilage stay; the shin,
 * the calf bone, their cartilage and the menisci are the lower leg; the ACL has its own forms; the other
 * ligaments bend along; tendons, the iliotibial tract, muscles, vessels, nerves and fat are left out, so the
 * ACL stays in view.
 */
export function roleOf(id: string, group: string): Role {
  if (id === ACL) return "acl";
  if (["tendon", "muscle", "vessel", "nerve", "fat"].includes(group) || id === "iliotibial_tract") return "hidden";
  const side = jointSide(id, group);
  if (side === "lower") return "lower";
  if (side === "upper" || (/patell/.test(id) && (group === "bone" || group === "cartilage"))) return "upper";
  return "span";
}

/**
 * The drag on screen as the knee reads it: along the shin's front (as the camera sees it) is forward, and
 * upwards across that is bending. `front` is the shin's forward direction on screen, in pixels per pack unit.
 */
export function dragInput(delta: { x: number; y: number }, front: { x: number; y: number }, pxPerRadian: number): DragInput {
  const len = Math.hypot(front.x, front.y);
  if (len < 1e-6) return { forward: 0, bend: 0 };
  const u = { x: front.x / len, y: front.y / len };
  let perp = { x: -u.y, y: u.x };
  if (perp.y > 0) perp = { x: -perp.x, y: -perp.y };
  return { forward: (delta.x * u.x + delta.y * u.y) / len, bend: (delta.x * perp.x + delta.y * perp.y) / pxPerRadian };
}

interface Skinned { mesh: Mesh; rest: Float32Array; normals: Float32Array; weights: Float32Array; along?: Float32Array }
interface Part { id: string; meshes: Mesh[]; base: Color; opacity: number }

const FOV = 30;
const PX_PER_RADIAN = 260;
const TAP_PX = 5;
/** The thigh and kneecap are drawn see-through, so the ACL inside the notch is in view from the side. */
const UPPER_OPACITY = 0.2;
/** The ligaments on the outside of the joint are see-through too, for the same reason. */
const OUTER_LIGAMENT_OPACITY = 0.42;
const OUTER_LIGAMENTS = new Set(["tibial_collateral_ligament", "fibular_collateral_ligament", "patellar_ligament"]);
const STRESS_IVORY = new Color("#f5efe4");
const STRESS_AMBER = new Color("#f2b233");
const STRESS_CORAL = new Color("#ff3b22");
const BRUISE_COLOR = "#ff4d2e";
const BRUISE_FEMUR: readonly [number, number, number] = [0.26, -0.06, -0.04];
const BRUISE_TIBIA: readonly [number, number, number] = [0.26, -0.18, -0.10];

export interface KneeSceneEvents {
  /** A part was clicked: its id, or null for empty space. */
  onPick(id: string | null): void;
  /** The lower leg moved, or came to rest. Not called while a replay sets the pose. */
  onPose(pose: Pose): void;
  /** The pointer is over something that can be dragged or clicked, for the cursor. */
  onHover(kind: "drag" | "pick" | null): void;
}

type Driver =
  | { kind: "rest" }
  | { kind: "drag"; input: DragInput }
  | { kind: "spring"; vel: Pose }
  | { kind: "show"; t: number }
  // How it happened (D-032): `t` runs from before 0, while the camera turns to the front, to past the end, while it turns back.
  // `held` is the mode the knee was in before it, which an injury cut short goes back to.
  | { kind: "injury"; t: number; side: Vector3; held: KneeMode; done?: () => void; trigger: InjuryTrigger | null }
  | { kind: "outside" };

/** Seconds the camera takes to turn to the front before the injury movement, and back after it. */
const INJURY_TURN = 0.8;

export class KneeScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.01, 40);
  private readonly controls: OrbitControls;
  private readonly observer: ResizeObserver;
  private readonly model = new Group();
  private readonly lower = new Group();
  private readonly environment: ReturnType<PMREMGenerator["fromScene"]>;
  private readonly parts = new Map<string, Part>();
  private readonly skinned: Skinned[] = [];
  private aclHealthy: Skinned | null = null;
  private readonly aclStumps: Mesh[] = [];
  private readonly aclStumpData: { mesh: Mesh; split: Float32Array; retracted: Float32Array; pos: Float32Array; recoil: number }[] = [];
  private readonly bruiseHalos: { mesh: Mesh; material: MeshBasicMaterial }[] = [];
  private graft: Mesh | null = null;
  private aclMaterial: MeshStandardMaterial | null = null;
  private readonly pickables: Mesh[] = [];
  private readonly raycaster = new Raycaster();
  private mode: KneeMode = "healthy";
  private current: string | null = null;
  private pose: Pose = { ...REST };
  private driver: Driver = { kind: "rest" };
  private down: { x: number; y: number; onLower: boolean; moved: boolean; front: { x: number; y: number } } | null = null;
  private frame = 0;
  private last = 0;
  private dirty = true;
  private disposed = false;
  // Added by the frontend lane with Philipp's OK (captain, 2026-11-29; docs/LANES.md section 5): the live
  // visit's doctor panel drives this knee as it does the stage's, and the bones are glass as there.
  private shownIds: Set<string> | null = null;
  private boneOpacity: number | null = null;
  private readonly outward = new Map<string, Vector3>();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly host: HTMLElement, private readonly events: KneeSceneEvents, side: "left" | "right") {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    // The stage's own light (web/src/body3d/stageScene.ts): filmic tone, a soft room, a warm key and a cool rim.
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    const pmrem = new PMREMGenerator(this.renderer), room = new RoomEnvironment();
    room.position.y = 0;
    room.traverse((o) => { if ((o as PointLight).isPointLight) (o as PointLight).intensity = 5; });
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    room.dispose();
    pmrem.dispose();
    this.scene.add(new HemisphereLight(0xffffff, 0xa7acb2, 1.05));
    const key = new DirectionalLight(0xfffaf4, 2.3);
    key.position.set(-2, 4, 3);
    const rim = new DirectionalLight(0xe9f0ff, 1.8);
    rim.position.set(2, 2, -3);
    this.scene.add(key, rim);
    this.lower.matrixAutoUpdate = false;
    this.model.scale.x = side === "right" ? -1 : 1;
    this.scene.add(this.model);
    this.model.add(this.lower);

    // From the outer side of the leg, a little in front: the ACL, which starts on the outer thigh condyle, is
    // nearest the camera here, and the shin's slide and twist read as what they are.
    const view = new Vector3(this.model.scale.x, 0.15, 0.25).normalize().multiplyScalar(3.2);
    this.camera.position.set(view.x, view.y - 0.12, view.z);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, -0.12, 0);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 6;
    this.controls.addEventListener("change", () => (this.dirty = true));

    // Capture on the host runs before the controls' own listener on the canvas, so a press on the lower leg
    // can switch the orbit off before it starts turning the view.
    host.addEventListener("pointerdown", this.onDown, { capture: true });
    host.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    host.addEventListener("pointercancel", this.cancelDrag);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.loop(performance.now());
  }

  async load(modelUrl: string): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(modelUrl);
    if (this.disposed) { this.disposeMeshes(gltf.scene); return; }
    const meshes: Mesh[] = [];
    gltf.scene.traverse((o: Object3D) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
    for (const src of meshes) {
      const id = src.name;
      const group = groups.get(id);
      if (!group) continue;
      const role = roleOf(id, group);
      if (role === "hidden") continue;
      const color = new Color((src.material as MeshStandardMaterial).color ?? "#dddddd");
      const opacity = role === "upper" ? UPPER_OPACITY : OUTER_LIGAMENTS.has(id) ? OUTER_LIGAMENT_OPACITY : 1;
      const material = new MeshStandardMaterial({ color: color.clone(), metalness: 0.08, roughness: 0.53, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: DoubleSide });
      const geometry = src.geometry as BufferGeometry;
      const part: Part = { id, meshes: [], base: color, opacity };
      this.parts.set(id, part);
      if (role === "acl") {
        this.buildAcl(geometry, material, part);
        continue;
      }
      const mesh = new Mesh(role === "span" ? geometry.clone() : geometry, material);
      mesh.name = id;
      part.meshes.push(mesh);
      this.pickables.push(mesh);
      if (role === "lower") this.lower.add(mesh);
      else this.model.add(mesh);
      if (opacity < 1) mesh.renderOrder = 2;
      if (role === "span") {
        const rest = (mesh.geometry.getAttribute("position").array as Float32Array).slice();
        const weights = new Float32Array(rest.length / 3);
        for (let i = 0; i < weights.length; i++) weights[i] = spanWeight(rest[i * 3 + 1]);
        this.skinned.push({ mesh, rest, normals: (mesh.geometry.getAttribute("normal").array as Float32Array).slice(), weights });
      }
    }
    this.measureOutward();
    this.applyMode();
    this.applyCurrent();
    this.applyPose();
  }

  private disposeMeshes(root: Object3D) {
    const geos = new Set<BufferGeometry>(), materials = new Set<MeshStandardMaterial>();
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      geos.add(node.geometry);
      for (const mat of Array.isArray(node.material) ? node.material : [node.material]) materials.add(mat);
    });
    geos.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
  }

  private buildAcl(geometry: BufferGeometry, material: MeshStandardMaterial, part: Part): void {
    const { femur, tibia } = CALIBRATION.acl;
    this.aclMaterial = material;
    // Healthy: the real ACL, its thigh end fixed and its shin end carried by the lower leg.
    const healthy = new Mesh(geometry.clone(), material);
    healthy.name = ACL;
    const rest = (healthy.geometry.getAttribute("position").array as Float32Array).slice();
    const along = alongLine(rest, femur, tibia);
    this.aclHealthy = { mesh: healthy, rest, normals: (healthy.geometry.getAttribute("normal").array as Float32Array).slice(), weights: aclWeights(along), along };
    this.model.add(healthy);
    // Torn: the same ligament in two frayed ends, one with each bone, storing split and retracted poses for elastic recoil.
    const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const ends = stumpPairs(flat.getAttribute("position").array as Float32Array, femur, tibia);
    if (flat !== geometry) flat.dispose();
    for (const [key, split, retracted] of [
      ["thigh", ends.thighRest, ends.thigh],
      ["shin", ends.shinRest, ends.shin],
    ] as const) {
      const pos = new Float32Array(retracted);
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const mesh = new Mesh(g, material);
      mesh.name = ACL;
      (key === "shin" ? this.lower : this.model).add(mesh);
      this.aclStumps.push(mesh);
      this.aclStumpData.push({ mesh, split, retracted, pos, recoil: 1 });
    }
    // Lateral-compartment kissing bone-bruise halos (visible only during post-rupture edema peak).
    const bruiseGeo = new SphereGeometry(0.075, 20, 16);
    for (const [parent, at] of [[this.model, BRUISE_FEMUR], [this.lower, BRUISE_TIBIA]] as const) {
      const mat = new MeshBasicMaterial({ color: BRUISE_COLOR, transparent: true, opacity: 0, depthWrite: false });
      const halo = new Mesh(bruiseGeo, mat);
      halo.position.set(...at);
      halo.visible = false;
      halo.renderOrder = 4;
      parent.add(halo);
      this.bruiseHalos.push({ mesh: halo, material: mat });
    }
    // New ligament: a plain band between the same two points, redrawn every frame (docs/FRONTEND.md 3.2b).
    let spread = 0;
    for (let i = 0; i < along.length; i++) {
      const t = along[i];
      const ax = femur.map((f, a) => f + t * (tibia[a] - f));
      spread += Math.hypot(rest[i * 3] - ax[0], rest[i * 3 + 1] - ax[1], rest[i * 3 + 2] - ax[2]);
    }
    const radius = (spread / along.length) * 0.8;
    const band = new CylinderGeometry(radius, radius, 1, 20, 6, false);
    band.translate(0, 0.5, 0);
    this.graft = new Mesh(band, material);
    this.graft.name = ACL;
    this.model.add(this.graft);
    part.meshes.push(healthy, ...this.aclStumps, this.graft);
    this.pickables.push(healthy, ...this.aclStumps, this.graft);
  }

  setMode(mode: KneeMode): void {
    this.stopInjury();
    if (mode === this.mode) return;
    this.mode = mode;
    this.applyMode();
    this.applyPose();
    // A shin that was further forward than the new mode allows goes back to where the ligament holds it.
    if (this.driver.kind === "rest" && !atRest(this.pose)) this.driver = { kind: "spring", vel: { ...REST } };
    this.dirty = true;
  }

  setCurrent(id: string | null): void {
    this.current = id;
    this.applyCurrent();
  }

  /** Only these parts are drawn, or all with null: the doctor panel's switches. */
  setVisible(ids: Iterable<string> | null): void {
    this.shownIds = ids ? new Set(ids) : null;
    this.applyMode();
  }

  /**
   * Pulls the knee apart round the joint, 0 together to 1 apart: each part moves out from the middle of the
   * joint along its own direction, a moderate way, so the knee stays a knee (captain, 2026-11-29).
   */
  setApart(t: number): void {
    const k = Math.max(0, Math.min(1, t));
    for (const part of this.parts.values()) {
      const out = this.outward.get(part.id);
      for (const mesh of part.meshes) {
        if (out) mesh.position.copy(out).multiplyScalar(k);
        else mesh.position.set(0, 0, 0);
      }
    }
    this.dirty = true;
  }

  /** The bones and their cartilage see-through at this opacity, or as the prototype draws them with null. */
  setBoneOpacity(opacity: number | null): void {
    this.boneOpacity = opacity;
    this.applyCurrent();
  }

  private opacityOf(part: Part): number {
    const group = groups.get(part.id);
    return this.boneOpacity !== null && (group === "bone" || group === "cartilage") ? this.boneOpacity : part.opacity;
  }

  private shows(id: string): boolean {
    return !this.shownIds || this.shownIds.has(id);
  }

  /** Where each part goes when the knee is pulled apart fully: away from the joint's middle, by its distance. */
  private measureOutward(): void {
    const centres = new Map<string, Vector3>();
    for (const part of this.parts.values()) {
      const mesh = part.meshes[0];
      if (!mesh) continue;
      mesh.geometry.computeBoundingBox();
      centres.set(part.id, mesh.geometry.boundingBox!.getCenter(new Vector3()));
    }
    if (centres.size === 0) return;
    const middle = new Vector3();
    centres.forEach((c) => middle.add(c));
    middle.divideScalar(centres.size);
    let reach = 0;
    centres.forEach((c) => { reach = Math.max(reach, c.distanceTo(middle)); });
    for (const [id, c] of centres) {
      const dir = c.clone().sub(middle);
      // A part at the very middle (the cruciate ligaments) stays; the rest go out by half the knee's reach.
      this.outward.set(id, dir.lengthSq() < 1e-12 ? new Vector3() : dir.normalize().multiplyScalar(reach * 0.5));
    }
  }

  /** Plays "Show movement": the knee bends a little, the shin is pulled forward, held and let go. */
  showMovement(): void {
    this.stopInjury();
    this.driver = { kind: "show", t: 0 };
  }

  /**
   * Plays how it happened (D-032): the whole knee buckles inward and twists, seen from the front, the ACL tears
   * and the knee is left torn. `done` is called when it is back at rest, seen from the side again. Whoever
   * holds the mode outside sets it to torn then, or the next change of mode would mend it.
   */
  showInjury(done?: () => void, trigger?: InjuryTrigger | null): void {
    this.cancelDrag();
    const held = this.driver.kind === "injury" ? this.driver.held : this.mode;
    this.mode = "healthy";
    this.pose = { ...REST };
    this.applyMode();
    this.applyPose();
    this.driver = {
      kind: "injury",
      t: -INJURY_TURN,
      side: this.driver.kind === "injury" ? this.driver.side : this.camera.position.clone(),
      held,
      done,
      trigger: trigger ?? null,
    };
  }

  /**
   * An injury cut short by the next step, a pull or the slider leaves the knee in the mode it was asked for and
   * seen from the side, not halfway through the tear: the mode is set from outside only when it changes.
   */
  private stopInjury(): void {
    const d = this.driver;
    if (d.kind !== "injury") return;
    this.driver = { kind: "rest" };
    this.camera.position.copy(d.side);
    if (this.mode !== d.held) {
      this.mode = d.held;
      this.applyMode();
    }
    this.pose = { ...REST };
    this.applyPose();
    this.dirty = true;
  }

  /** Sets the pose from outside (a replay); null hands the knee back to the doctor, springing to rest. */
  setOutsidePose(pose: Pose | null): void {
    if (pose) {
      this.stopInjury();
      this.driver = { kind: "outside" };
      this.pose = clampPose(pose);
      this.applyPose();
    } else if (this.driver.kind === "outside") {
      this.driver = { kind: "spring", vel: { ...REST } };
    }
  }

  /** The reduced-motion button leaves the illustrated position still and the shin available to drag. */
  showStill(pose: Pose): void {
    this.setOutsidePose(pose);
    this.driver = { kind: "rest" };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.host.removeEventListener("pointerdown", this.onDown, { capture: true });
    this.host.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    this.host.removeEventListener("pointercancel", this.cancelDrag);
    this.controls.dispose();
    this.disposeMeshes(this.model);
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** Where a structure is on screen now, in CSS pixels of the host, for a label. */
  screenPoint(id: string): { x: number; y: number } | null {
    const part = this.parts.get(id);
    const mesh = part?.meshes.find((m) => m.visible);
    if (!mesh) return null;
    mesh.geometry.computeBoundingSphere();
    const p = mesh.geometry.boundingSphere!.center.clone().applyMatrix4(mesh.matrixWorld).project(this.camera);
    const r = this.host.getBoundingClientRect();
    return { x: (p.x * 0.5 + 0.5) * r.width, y: (-p.y * 0.5 + 0.5) * r.height };
  }

  private applyMode(): void {
    const m = this.mode;
    for (const part of this.parts.values()) {
      if (part.id === ACL) continue;
      for (const mesh of part.meshes) mesh.visible = this.shows(part.id);
    }
    const acl = this.shows(ACL);
    if (this.aclHealthy) this.aclHealthy.mesh.visible = acl && m === "healthy";
    for (const s of this.aclStumps) s.visible = acl && m === "torn";
    if (this.graft) this.graft.visible = acl && m === "graft";
    this.dirty = true;
  }

  private applyCurrent(): void {
    for (const part of this.parts.values()) {
      const on = part.id === this.current;
      for (const mesh of part.meshes) {
        const mat = mesh.material as MeshStandardMaterial;
        mat.color.set(on ? CURRENT_RED : part.base);
        mat.emissive.set(on ? CURRENT_RED : "#000000");
        mat.emissiveIntensity = on ? 0.28 : 0;
        // A current part inside the see-through thigh is drawn solid, so its red is not washed out.
        mat.opacity = on ? 1 : this.opacityOf(part);
        mat.transparent = mat.opacity < 1;
        mat.depthWrite = !mat.transparent;
        mat.needsUpdate = true;
      }
    }
    this.dirty = true;
  }

  private readonly lowerM = new Matrix4();
  /** Puts the lower leg where the pose says; the injury movement gives its own transform, stress, recoil and bruise glow. */
  private applyPose(injury?: { matrix: Matrix4; tight: number; stress?: number; recoil?: number; bruise?: number }): void {
    if (injury) this.lowerM.copy(injury.matrix);
    else lowerMatrix(this.pose, CALIBRATION, this.lowerM);
    this.lower.matrix.copy(this.lowerM);
    this.lower.matrixWorldNeedsUpdate = true;
    for (const s of this.skinned) this.skin(s);
    const tight = injury ? injury.tight : tension(this.mode, this.pose);
    const stress = injury?.stress ?? 0;
    if (this.aclHealthy) {
      const { femur, tibia } = CALIBRATION.acl;
      const factor = stress > 0 ? 1 - 0.32 * stress : 1 - 0.22 * tight;
      this.skin(this.aclHealthy, { from: femur, to: tibia, along: this.aclHealthy.along!, factor });
    }
    this.setStumpRecoil(injury ? (injury.recoil ?? 1) : 1);
    const bruise = injury?.bruise ?? 0;
    for (const h of this.bruiseHalos) {
      h.mesh.visible = bruise > 0.01;
      h.material.opacity = Math.min(0.36, bruise * 0.34);
    }
    if (this.aclMaterial) {
      if (stress > 0 && this.mode === "healthy") {
        // Pre-rupture stress ramp (ivory -> strained amber -> glowing coral-red) overrides flat mark red even when ACL is current.
        if (stress <= 0.5) this.aclMaterial.color.copy(STRESS_IVORY).lerp(STRESS_AMBER, stress * 2);
        else this.aclMaterial.color.copy(STRESS_AMBER).lerp(STRESS_CORAL, (stress - 0.5) * 2);
        this.aclMaterial.emissive.copy(STRESS_AMBER).lerp(STRESS_CORAL, stress);
        this.aclMaterial.emissiveIntensity = 0.18 + 0.72 * stress * stress;
      } else if (this.current !== ACL) {
        // Pulled tight, the band brightens a little: the stop is the ligament holding.
        const base = this.parts.get(ACL)?.base ?? new Color("#f2b233");
        this.aclMaterial.color.copy(base).lerp(new Color("#fff4cf"), 0.5 * tight);
        this.aclMaterial.emissive.set("#000000");
        this.aclMaterial.emissiveIntensity = 0;
      } else {
        this.aclMaterial.color.set(CURRENT_RED);
        this.aclMaterial.emissive.set(CURRENT_RED);
        this.aclMaterial.emissiveIntensity = 0.28;
      }
    }
    if (this.graft && this.mode === "graft") {
      const a = new Vector3(...CALIBRATION.acl.femur), b = new Vector3(...CALIBRATION.acl.tibia).applyMatrix4(this.lowerM);
      const d = b.clone().sub(a);
      this.graft.position.copy(a);
      this.graft.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()));
      this.graft.scale.set(1 - 0.18 * tight, d.length(), 1 - 0.18 * tight);
    }
    this.dirty = true;
  }

  private setStumpRecoil(recoil: number): void {
    const clamped = Math.min(1, Math.max(0, recoil));
    for (const d of this.aclStumpData) {
      if (Math.abs(clamped - d.recoil) < 1e-4) continue;
      d.recoil = clamped;
      recoilStumps(d.split, d.retracted, clamped, d.pos);
      (d.mesh.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
      d.mesh.geometry.computeVertexNormals();
      d.mesh.geometry.computeBoundingSphere();
    }
  }

  private skin(s: Skinned, thin?: Parameters<typeof blend>[6]): void {
    const pos = s.mesh.geometry.getAttribute("position") as BufferAttribute, nor = s.mesh.geometry.getAttribute("normal") as BufferAttribute;
    blend(s.rest, s.normals, s.weights, this.lowerM, pos.array as Float32Array, nor.array as Float32Array, thin);
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    s.mesh.geometry.computeBoundingSphere();
  }

  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.advance(dt);
    if (this.controls.update()) this.dirty = true;
    if (this.dirty) {
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
    }
  };

  private readonly injuryM = new Matrix4();
  private advanceInjury(d: Extract<Driver, { kind: "injury" }>, dt: number): void {
    d.t += dt;
    // From the front, a little to the knee's own side, buckling inward is seen as what it is.
    const target = this.controls.target, reach = d.side.distanceTo(target);
    const front = new Vector3(this.model.scale.x * 0.22, 0.1, 1).normalize().multiplyScalar(reach).add(target);
    const turned = d.t < 0 ? 1 + d.t / INJURY_TURN : d.t > INJURY_SECONDS ? 1 - (d.t - INJURY_SECONDS) / INJURY_TURN : 1;
    const u = Math.min(1, Math.max(0, turned)), eased = u * u * (3 - 2 * u);
    this.camera.position.copy(d.side).lerp(front, eased).sub(target).setLength(reach).add(target);
    this.dirty = true;
    if (d.t >= INJURY_SECONDS + INJURY_TURN) {
      this.driver = { kind: "rest" };
      d.done?.();
      return;
    }
    const frame = injuryFrame(Math.max(0, d.t), CALIBRATION, d.trigger);
    if (frame.torn && this.mode !== "torn") {
      this.mode = "torn";
      this.applyMode();
    }
    this.applyPose({
      matrix: injuryMatrix(frame, CALIBRATION, this.injuryM),
      tight: this.mode === "healthy" ? frame.stress : 0,
      stress: frame.stress,
      recoil: frame.recoil,
      bruise: frame.bruise,
    });
  }

  private advance(dt: number): void {
    const d = this.driver;
    if (d.kind === "injury") return this.advanceInjury(d, dt);
    let next: Pose | null = null;
    if (d.kind === "drag") next = respond(this.mode, d.input);
    else if (d.kind === "show") {
      d.t += dt;
      next = respond(this.mode, showInput(d.t));
      if (d.t >= SHOW_SECONDS) this.driver = { kind: "spring", vel: { ...REST } };
    } else if (d.kind === "spring") {
      // The spring runs towards rest from wherever the shin was; a mode that allows less is respected on the way.
      const s = springBack(this.pose, d.vel, dt);
      d.vel = s.vel;
      next = clampPose(s.pose);
      if (atRest(next)) {
        next = { ...REST };
        this.driver = { kind: "rest" };
      }
    }
    if (!next) return;
    this.pose = next;
    this.applyPose();
    this.events.onPose(this.pose);
  }

  private resize(): void {
    const r = this.host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private hit(e: PointerEvent): Mesh | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables.filter((m) => m.visible), false);
    // Through the see-through thigh: the first solid thing behind it wins, else the thigh itself.
    const solid = hits.find((h) => ((h.object as Mesh).material as MeshStandardMaterial).opacity === 1);
    return ((solid ?? hits[0])?.object as Mesh) ?? null;
  }

  private isLower(mesh: Mesh | null): boolean {
    let o: Object3D | null = mesh;
    while (o) {
      if (o === this.lower) return true;
      o = o.parent;
    }
    return false;
  }

  /** The shin's forward direction on screen, in CSS pixels per pack unit, at the pivot. */
  private frontOnScreen(): { x: number; y: number } {
    const r = this.host.getBoundingClientRect();
    const toPx = (v: Vector3) => {
      const p = v.clone().applyMatrix4(this.lowerM).applyMatrix4(this.model.matrixWorld).project(this.camera);
      return { x: (p.x * 0.5 + 0.5) * r.width, y: (-p.y * 0.5 + 0.5) * r.height };
    };
    const pivot = new Vector3(...CALIBRATION.pivot), unit = 0.1;
    const a = toPx(pivot), b = toPx(pivot.clone().add(new Vector3(0, 0, unit)));
    return { x: (b.x - a.x) / unit, y: (b.y - a.y) / unit };
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.driver.kind === "outside" || this.driver.kind === "injury") return;
    const mesh = this.hit(e);
    const onLower = this.isLower(mesh);
    this.down = { x: e.clientX, y: e.clientY, onLower, moved: false, front: this.frontOnScreen() };
    // A press on the lower leg drags it; anywhere else turns the view as before.
    this.controls.enabled = !onLower;
    if (onLower) this.host.setPointerCapture?.(e.pointerId);
  };

  private onMove = (e: PointerEvent) => {
    const d = this.down;
    if (!d) {
      if (e.buttons === 0) {
        const mesh = this.hit(e);
        this.events.onHover(this.isLower(mesh) ? "drag" : mesh ? "pick" : null);
      }
      return;
    }
    const delta = { x: e.clientX - d.x, y: e.clientY - d.y };
    if (!d.moved && Math.hypot(delta.x, delta.y) < TAP_PX) return;
    d.moved = true;
    if (d.onLower) this.driver = { kind: "drag", input: dragInput(delta, d.front, PX_PER_RADIAN) };
  };

  private cancelDrag = () => {
    if (!this.down) return;
    this.down = null;
    this.controls.enabled = true;
    if (this.driver.kind === "drag") this.driver = { kind: "spring", vel: { ...REST } };
  };

  private onUp = (e: PointerEvent) => {
    const d = this.down;
    if (!d) return;
    this.down = null;
    this.controls.enabled = true;
    if (d.moved) {
      if (d.onLower) this.driver = { kind: "spring", vel: { ...REST } };
      return;
    }
    const mesh = this.hit(e);
    this.events.onPick(mesh?.name ?? null);
  };
}
