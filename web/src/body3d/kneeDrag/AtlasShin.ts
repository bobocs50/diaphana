// The live atlas already has the knee meshes and an orbit camera. Drive those meshes with the
// same calibrated motion and tear as the patient's replay (D-028); what crosses the joint goes along
// (softTissue.ts).
import {
  BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Raycaster, SphereGeometry, Vector2, Vector3, type Object3D, type PerspectiveCamera,
} from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { aclWeights, alongLine, recoilStumps, stumpPairs, weightedGeometry, type Thinning } from "./skin";
import {
  atRest, CALIBRATION, clampPose, injuryFrame, injuryMatrix, INJURY_SECONDS, lowerMatrix, pivotShiftMatrix,
  pivotShiftPose, PIVOT_SHIFT_SECONDS, respond, REST, showInput, SHOW_SECONDS, springBack, tension,
  type InjuryFrame, type InjuryTrigger, type KneeMode, type PivotShiftFrame, type Pose,
} from "./drag";
import { aroundLine, ensureAclVertexColors, paintAclVertexColors } from "../knee/problemVisuals";
import { motionFrame, motionSeconds } from "../motions";
import { dragInput } from "./kneeScene";
import type { SoftTissue } from "./softTissue";

const { femur, tibia } = CALIBRATION.acl;

/** What the shin is doing in the frame it last put on screen. */
export type ShinMotion = "rest" | "pose" | "show" | "injury" | "pivot-shift";

/**
 * The shin's last applied frame, the one source the knee problem's overlays are drawn from (D-028, D-032):
 * they cannot disagree with the knee, whether it plays or is scrubbed, forwards or backwards.
 */
export interface ShinShown {
  readonly mode: KneeMode;
  readonly motion: ShinMotion;
  /** true when the frame came from the shin playing by itself, false when it was set from outside (a slider, a drag). */
  readonly played: boolean;
  /** Where the lower leg stands: for the injury, its bend, twist and forward slide. */
  readonly pose: Readonly<Pose>;
  /** The lower leg's transform in the knee root's space. */
  readonly lower: Readonly<Matrix4>;
  readonly injury: Readonly<InjuryFrame> | null;
  /** How far through the injury, 0 to 1. */
  readonly injuryT: number;
  readonly trigger: InjuryTrigger | null;
  readonly pivot: Readonly<PivotShiftFrame> | null;
  /** How far through the pivot shift, 0 to 1. */
  readonly pivotT: number;
}

// The ligament's glow takes the colour it is painted, so torn ends burn and the parts on the bone stay calm.
function glowFollowsPaint(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n\t#ifdef USE_COLOR\n\ttotalEmissiveRadiance *= vColor.rgb;\n\t#endif",
  );
}

const ACL_EMISSIVE_CALM = new Color("#d8705a");
const ACL_EMISSIVE_HOT = new Color("#ff4a24");
const ACL_EMISSIVE_TORN = new Color("#ff3a26");
const WHITE = new Color(1, 1, 1);
const BRUISE_COLOR = "#ff4d2e";
const BRUISE_FEMUR: readonly [number, number, number] = [0.26, -0.06, -0.04];
const BRUISE_TIBIA: readonly [number, number, number] = [0.26, -0.18, -0.10];
/** Seconds a played movement still waits once the camera has arrived: a beat to see the knee still. */
const ARRIVED_BEAT = 0.18;

export class AtlasShin {
  private readonly original: BufferGeometry;
  private readonly intact: ReturnType<typeof weightedGeometry>;
  private readonly aclAlong: Float32Array;
  private readonly torn: ReturnType<typeof weightedGeometry>;
  private readonly stumpThighSplit: Float32Array;
  private readonly stumpThighRetracted: Float32Array;
  private readonly stumpShinSplit: Float32Array;
  private readonly stumpShinRetracted: Float32Array;
  private readonly thighFloats: number;
  private readonly lower: { mesh: Mesh; rest: Matrix4; auto: boolean }[];
  private readonly bruiseGeo: SphereGeometry;
  private readonly bruiseMatFemur: MeshBasicMaterial;
  private readonly bruiseMatTibia: MeshBasicMaterial;
  private readonly bruiseFemur: Mesh;
  private readonly bruiseTibia: Mesh;
  private readonly bruiseTibiaRest: Matrix4;
  private readonly origAclOnBeforeRender: Mesh["onBeforeRender"];
  private readonly tornAlong: Float32Array;
  private readonly aclAround: Float32Array;
  /** The ACL material as the stage had it, put back exactly when the shin lets go of the ligament. */
  private readonly savedMaterial: { vertexColors: boolean; onBeforeCompile: MeshStandardMaterial["onBeforeCompile"]; color: Color; emissive: Color; emissiveIntensity: number; roughness: number; metalness: number } | null;
  private readonly view: { mode: KneeMode; motion: ShinMotion; played: boolean; pose: Pose; lower: Matrix4; injury: InjuryFrame | null; injuryT: number; trigger: InjuryTrigger | null; pivot: PivotShiftFrame | null; pivotT: number };
  private clock = 0;
  private ownBruise = true;
  private readonly ray = new Raycaster();
  private readonly transform = new Matrix4();
  private readonly thin: Thinning;
  private pointer: { id: number; x: number; y: number; front: Vector2 } | null = null;
  private pose: Pose = { ...REST };
  private velocity: Pose = { ...REST };
  private bendOnly = false;
  private showTime: number | null = null;
  private settling = false;
  /** How it happened being played (D-032): seconds into it, negative while the camera is still turning. */
  private injury: { t: number; done?: () => void; trigger: InjuryTrigger | null } | null = null;
  private pivotShift: { t: number; done?: () => void } | null = null;
  private stress = 0;
  private stumpRecoil = 1;
  private remnantScale = 1;
  private bruise = 0;
  mode: KneeMode = "torn";
  /** Optional listener for real-time ligament/graft tension (0..1) so StageScene can forward to Implants.setTension. */
  onTension?: (t: number) => void;
  get moving() { return !atRest(this.pose); }
  /** The frame the shin last put on screen (ShinShown). */
  get shown(): ShinShown { this.view.mode = this.mode; return this.view; }
  /** Whether the shin draws its own bruise; off while the knee problem's visuals draw a better one. */
  get bruiseOverlay(): boolean { return this.ownBruise; }
  set bruiseOverlay(on: boolean) { this.ownBruise = on; this.setBruise(this.bruise); }

  constructor(private readonly canvas: HTMLCanvasElement, private readonly camera: PerspectiveCamera,
    private readonly orbit: OrbitControls, private readonly root: Object3D, private readonly acl: Mesh,
    lower: Mesh[], private readonly soft: SoftTissue | null, private readonly onPose: (pose: Pose, transform: Matrix4, tension?: number) => void) {
    this.lower = lower.map(mesh => ({ mesh, rest: mesh.matrix.clone(), auto: mesh.matrixAutoUpdate }));
    this.original = acl.geometry;
    const healthy = this.original.clone();
    this.aclAlong = alongLine(healthy.getAttribute("position").array, femur, tibia);
    this.intact = weightedGeometry(healthy, aclWeights(this.aclAlong));
    this.thin = { from: femur, to: tibia, along: this.aclAlong, factor: 1 };
    const flat = healthy.index ? healthy.toNonIndexed() : healthy;
    const ends = stumpPairs(flat.getAttribute("position").array as Float32Array, femur, tibia);
    if (flat !== healthy) flat.dispose();
    this.stumpThighSplit = ends.thighRest;
    this.stumpThighRetracted = ends.thigh;
    this.stumpShinSplit = ends.shinRest;
    this.stumpShinRetracted = ends.shin;
    this.thighFloats = ends.thigh.length;
    const cut = new BufferGeometry();
    const positions = new Float32Array(ends.thigh.length + ends.shin.length);
    positions.set(ends.thigh); positions.set(ends.shin, ends.thigh.length);
    cut.setAttribute("position", new BufferAttribute(positions, 3));
    cut.computeVertexNormals();
    this.torn = weightedGeometry(cut, new Float32Array(positions.length / 3).fill(1, ends.thigh.length / 3));
    const split = new Float32Array(positions.length);
    split.set(ends.thighRest); split.set(ends.shinRest, ends.thighRest.length);
    this.tornAlong = alongLine(split, femur, tibia);
    this.aclAround = aroundLine(healthy.getAttribute("position").array, femur, tibia);
    ensureAclVertexColors(this.intact.geometry);
    ensureAclVertexColors(this.torn.geometry);
    this.view = { mode: this.mode, motion: "rest", played: false, pose: { ...REST }, lower: this.transform, injury: null, injuryT: 0, trigger: null, pivot: null, pivotT: 0 };

    // Lit and painted while the shin holds the ligament: no flat sticker over the glass (D-040).
    const mat = acl.material as MeshStandardMaterial;
    this.savedMaterial = mat?.isMeshStandardMaterial ? { vertexColors: mat.vertexColors, onBeforeCompile: mat.onBeforeCompile, color: mat.color.clone(), emissive: mat.emissive.clone(), emissiveIntensity: mat.emissiveIntensity, roughness: mat.roughness, metalness: mat.metalness } : null;
    if (this.savedMaterial) {
      mat.vertexColors = true;
      mat.onBeforeCompile = glowFollowsPaint;
      mat.needsUpdate = true;
    }

    // Lateral-compartment kissing bone-bruise halos (femoral condyle + posterolateral tibial plateau).
    this.bruiseGeo = new SphereGeometry(0.075, 20, 16);
    this.bruiseMatFemur = new MeshBasicMaterial({ color: BRUISE_COLOR, transparent: true, opacity: 0, depthWrite: false });
    this.bruiseMatTibia = new MeshBasicMaterial({ color: BRUISE_COLOR, transparent: true, opacity: 0, depthWrite: false });
    this.bruiseFemur = new Mesh(this.bruiseGeo, this.bruiseMatFemur);
    this.bruiseFemur.position.set(...BRUISE_FEMUR);
    this.bruiseFemur.visible = false;
    this.bruiseFemur.renderOrder = 4;
    this.bruiseTibia = new Mesh(this.bruiseGeo, this.bruiseMatTibia);
    this.bruiseTibia.position.set(...BRUISE_TIBIA);
    this.bruiseTibia.updateMatrix();
    this.bruiseTibiaRest = this.bruiseTibia.matrix.clone();
    this.bruiseTibia.visible = false;
    this.bruiseTibia.renderOrder = 4;
    this.root.add(this.bruiseFemur, this.bruiseTibia);

    // The stage's tint loop writes the ligament's colour every frame; the shin's look is put on last, at draw time.
    this.origAclOnBeforeRender = this.acl.onBeforeRender;
    this.acl.onBeforeRender = (renderer, scene, cam, geometry, material, group) => {
      if (this.savedMaterial && material === this.acl.material) this.dressAcl(material as MeshStandardMaterial);
      this.origAclOnBeforeRender.call(this.acl, renderer, scene, cam, geometry, material, group);
    };

    canvas.addEventListener("pointerdown", this.down, true);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerup", this.up);
    canvas.addEventListener("lostpointercapture", this.up);
    canvas.addEventListener("pointercancel", this.up);
  }

  setMode(mode: KneeMode) {
    this.release();
    this.injury = null;
    this.pivotShift = null;
    this.showTime = null;
    this.settling = false;
    this.setStress(0);
    this.setBruise(0);
    this.updateStumps(1, 1);
    this.mode = mode;
    this.acl.geometry = (mode === "torn" ? this.torn : this.intact).geometry;
    this.apply(REST);
  }

  private demonstration(time: number): Pose {
    if (!this.bendOnly) return respond(this.mode, showInput(time));
    const frame = motionFrame("knee-bend", time / motionSeconds("knee-bend"), false);
    return clampPose({ ...REST, bend: frame.bend, twist: frame.twist });
  }

  /**
   * Plays the pull (or the bend) once and lets go. It waits `lead` seconds at rest first, as the injury does,
   * and longer while the camera is still flying (advance): the angle does not change during a movement (D-040).
   */
  show(reduced: boolean, bendOnly = false, lead = 0.6) {
    this.bendOnly = bendOnly;
    this.calm();
    if (reduced) this.applyAs(this.demonstration(bendOnly ? motionSeconds("knee-bend") / 4 : SHOW_SECONDS / 2), "show", false);
    else {
      this.showTime = -lead;
      this.applyAs(REST, "rest", true);
    }
  }

  /**
   * Holds the shin at a pose given from outside (a slider), with nothing of another shot left on it: no
   * strain, no bruise, the torn ends where they come to rest (D-040).
   */
  hold(pose: Pose) {
    this.calm();
    this.applyAs(pose, atRest(pose) ? "rest" : "pose", false);
  }

  /** Stops whatever plays and takes off what another shot left: strain, bruise, stumps mid-recoil, a shrunk remnant. */
  private calm() {
    this.release();
    this.injury = null;
    this.pivotShift = null;
    this.showTime = null;
    this.settling = false;
    this.setStress(0);
    this.setBruise(0);
    this.updateStumps(1, 1);
  }

  /**
   * Plays how it happened (D-032): the whole knee buckles inward and twists with building anterior shear,
   * pre-rupture ligament stress glow & thinning, ruptures into elastic stump recoil and lateral kissing
   * bone-bruise glow, and stays torn. `done` is called once back at rest.
   */
  showInjury(reduced: boolean, done?: () => void, lead = 0.7, trigger?: InjuryTrigger | null) {
    this.setMode("healthy");
    if (reduced) { this.setMode("torn"); done?.(); return; }
    this.injury = { t: -lead, done, trigger: trigger ?? null };
  }

  /** Scrubs the 4-beat clinical ACL tear frame-for-frame (`t` in 0..1). */
  setScrubInjury(t: number, trigger?: InjuryTrigger | null) {
    this.release();
    this.injury = null;
    this.pivotShift = null;
    this.showTime = null;
    this.settling = false;
    this.updateStumps(this.stumpRecoil, 1);
    const s = Math.min(1, Math.max(0, t));
    this.applyInjuryFrame(injuryFrame(s * INJURY_SECONDS, CALIBRATION, trigger), s, trigger ?? null, false);
  }

  /** Plays the 4-beat clinical Pivot Shift test with anterior lateral subluxation and abrupt reduction clunk. */
  showPivotShift(reduced: boolean, done?: () => void) {
    this.calm();
    if (reduced) {
      this.setScrubPivotShift(0.45);
      done?.();
      return;
    }
    this.pivotShift = { t: 0, done };
  }

  /** Scrubs the 4-beat clinical Pivot Shift frame-for-frame (`t` in 0..1). */
  setScrubPivotShift(t: number) {
    this.calm();
    const s = Math.min(1, Math.max(0, t));
    this.placePivot(pivotShiftPose(s * PIVOT_SHIFT_SECONDS, CALIBRATION), s, false);
  }

  /** Smoothly shrinks the frayed torn stumps into their bone attachments during arthroscopic clear-remnant (0..1). */
  setRemnantScale(remain: number) {
    const clamped = Math.min(1, Math.max(0, remain));
    this.updateStumps(this.stumpRecoil, clamped);
    if (this.mode === "torn") this.torn.move(this.transform);
  }

  private applyInjuryFrame(frame: InjuryFrame, s: number, trigger: InjuryTrigger | null, played: boolean) {
    if (frame.torn && this.mode !== "torn") {
      this.mode = "torn";
      this.acl.geometry = this.torn.geometry;
    } else if (!frame.torn && this.mode !== "healthy") {
      this.mode = "healthy";
      this.acl.geometry = this.intact.geometry;
    }
    this.setStress(frame.torn ? 0 : frame.stress);
    this.setBruise(frame.bruise);
    if (frame.torn) this.updateStumps(frame.recoil, this.remnantScale);
    // The recorded replay knows slide, twist and bend only, so this movement is kept out of it: it is replayed by name.
    this.place(injuryMatrix(frame, CALIBRATION, this.transform), REST);
    const v = this.view;
    v.motion = "injury"; v.played = played; v.injury = frame; v.injuryT = s; v.trigger = trigger; v.pivot = null;
    v.pose.slide = frame.slide; v.pose.twist = frame.twist; v.pose.bend = frame.bend;
  }

  private placePivot(frame: PivotShiftFrame, s: number, played: boolean) {
    this.place(pivotShiftMatrix(frame, CALIBRATION, this.transform), frame.pose);
    const v = this.view;
    v.motion = "pivot-shift"; v.played = played; v.pivot = frame; v.pivotT = s; v.injury = null;
  }

  private advanceInjury(dt: number) {
    const play = this.injury!;
    play.t += dt;
    if (play.t < 0) return;
    if (play.t >= INJURY_SECONDS) {
      this.injury = null;
      this.setStress(0);
      this.setBruise(0);
      this.updateStumps(1, this.remnantScale);
      this.mode = "torn";
      this.acl.geometry = this.torn.geometry;
      this.applyAs(REST, "rest", true);
      play.done?.();
      return;
    }
    this.applyInjuryFrame(injuryFrame(play.t, CALIBRATION, play.trigger), play.t / INJURY_SECONDS, play.trigger, true);
  }

  private advancePivotShift(dt: number) {
    const play = this.pivotShift!;
    play.t += dt;
    if (play.t >= PIVOT_SHIFT_SECONDS) {
      this.pivotShift = null;
      this.applyAs(REST, "rest", true);
      play.done?.();
      return;
    }
    this.placePivot(pivotShiftPose(play.t, CALIBRATION), play.t / PIVOT_SHIFT_SECONDS, true);
  }

  /**
   * One frame. While the camera is `flying` a played movement's lead does not run out, and once it has
   * arrived the movement starts after a short beat, so the angle does not change during it (D-040). `still`
   * (reduced motion) holds the ligament's own light still, as the stage holds everything else.
   */
  advance(dt: number, flying = false, still = false) {
    if (!still) this.clock += dt;
    if (this.injury) {
      if (flying && this.injury.t < 0) this.injury.t = Math.max(this.injury.t, -ARRIVED_BEAT);
      else this.advanceInjury(dt);
    } else if (this.pivotShift) this.advancePivotShift(dt);
    else if (this.showTime !== null) {
      if (flying && this.showTime < 0) {
        this.showTime = Math.max(this.showTime, -ARRIVED_BEAT);
        return;
      }
      this.showTime += dt;
      if (this.showTime < 0) return;
      this.applyAs(this.demonstration(this.showTime), "show", true);
      if (this.showTime >= (this.bendOnly ? motionSeconds("knee-bend") : SHOW_SECONDS)) { this.showTime = null; this.applyAs(REST, "rest", true); }
    } else if (this.settling) {
      const {pose, vel} = springBack(this.pose, this.velocity, dt);
      this.velocity = vel;
      this.settling = !atRest(pose);
      this.applyAs(this.settling ? pose : REST, this.settling ? "pose" : "rest", true);
    }
  }

  apply(pose: Pose) {
    this.applyAs(pose, atRest(pose) ? "rest" : "pose", false);
  }

  private applyAs(pose: Pose, motion: ShinMotion, played: boolean) {
    this.place(lowerMatrix(pose, CALIBRATION, this.transform), pose);
    const v = this.view;
    v.motion = motion; v.played = played; v.injury = null; v.pivot = null;
  }

  private updateStumps(recoil: number, remnantScale: number) {
    if (recoil === this.stumpRecoil && remnantScale === this.remnantScale) return;
    this.stumpRecoil = recoil;
    this.remnantScale = remnantScale;
    recoilStumps(this.stumpThighSplit, this.stumpThighRetracted, recoil, this.torn.rest.subarray(0, this.thighFloats), remnantScale, femur);
    recoilStumps(this.stumpShinSplit, this.stumpShinRetracted, recoil, this.torn.rest.subarray(this.thighFloats), remnantScale, tibia);
  }

  /**
   * Puts the shin's look on the ligament at draw time: painted along its length under the stage's light,
   * warm and alive when healthy, amber to coral in its middle as it is pulled, its torn ends inflamed.
   */
  private dressAcl(mat: MeshStandardMaterial) {
    const torn = this.acl.geometry === this.torn.geometry;
    const pulled = tension(this.mode, this.pose);
    const strain = this.stress > 0 ? this.stress : 0.5 * pulled;
    const shimmer = torn || this.stress > 0 ? 0 : 0.8 - 0.45 * pulled;
    if (torn) paintAclVertexColors(this.torn.geometry, this.tornAlong, { stress: 0, torn: true, bundleShimmer: 0 });
    else paintAclVertexColors(this.intact.geometry, this.aclAlong, { stress: strain, torn: false, bundleShimmer: shimmer, timeSec: this.clock }, this.aclAround);
    mat.color.copy(WHITE);
    mat.roughness = 0.4;
    mat.metalness = 0.02;
    if (torn) {
      // Just torn, the ends flare; then they keep a steady inflamed glow.
      mat.emissive.copy(ACL_EMISSIVE_TORN);
      mat.emissiveIntensity = 0.55 + 0.35 * (1 - this.stumpRecoil);
    } else {
      mat.emissive.copy(ACL_EMISSIVE_CALM).lerp(ACL_EMISSIVE_HOT, strain);
      mat.emissiveIntensity = 0.3 + 0.8 * strain * strain * (0.9 + 0.1 * Math.sin(this.clock * 16));
    }
  }

  private setStress(level: number) {
    this.stress = Math.min(1, Math.max(0, level));
  }

  private setBruise(level: number) {
    this.bruise = Math.min(1, Math.max(0, level));
    const shown = this.ownBruise && this.bruise > 0.01;
    const opacity = Math.min(0.36, this.bruise * 0.34);
    this.bruiseFemur.visible = shown;
    this.bruiseTibia.visible = shown;
    this.bruiseMatFemur.opacity = opacity;
    this.bruiseMatTibia.opacity = opacity;
  }

  private place(transform: Matrix4, pose: Pose) {
    this.pose = pose;
    const seen = this.view.pose;
    seen.slide = pose.slide; seen.twist = pose.twist; seen.bend = pose.bend;
    for (const {mesh, rest} of this.lower) {
      mesh.matrixAutoUpdate = false;
      mesh.matrix.multiplyMatrices(transform, rest);
      mesh.matrixWorldNeedsUpdate = true;
    }
    if (this.bruiseTibia.visible) {
      this.bruiseTibia.matrixAutoUpdate = false;
      this.bruiseTibia.matrix.multiplyMatrices(transform, this.bruiseTibiaRest);
      this.bruiseTibia.matrixWorldNeedsUpdate = true;
    }
    const tight = this.stress > 0 ? this.stress : tension(this.mode, pose);
    if (this.mode === "healthy") {
      // Mid-substance thinning reaches 0.68 at peak pre-rupture stress, and softens to 0.78 on manual anterior pull.
      this.thin.factor = this.stress > 0 ? 1 - 0.32 * this.stress : 1 - 0.22 * tight;
      this.intact.move(transform, this.thin.factor < 1 ? this.thin : undefined);
    } else if (this.mode === "torn") {
      this.torn.move(transform);
    }
    this.soft?.set(transform);
    this.onTension?.(tight);
    this.onPose(pose, transform, tight);
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || this.pointer || this.injury || this.pivotShift) return;
    const box = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2((e.clientX-box.left)/box.width*2-1, 1-(e.clientY-box.top)/box.height*2), this.camera);
    if (!this.ray.intersectObjects(this.lower.map(p=>p.mesh).filter(m=>m.visible), false).length) return;
    const start = new Vector3(...CALIBRATION.pivot), end = start.clone().add(new Vector3(0,0,.1));
    this.root.localToWorld(start).project(this.camera);
    this.root.localToWorld(end).project(this.camera);
    const front = new Vector2((end.x-start.x)*box.width*5, (start.y-end.y)*box.height*5);
    this.pointer = {id:e.pointerId,x:e.clientX,y:e.clientY,front};
    this.orbit.enabled = false;
    this.canvas.setPointerCapture(e.pointerId);
    this.settling = false;
    this.showTime = null;
  };
  private move = (e: PointerEvent) => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    this.apply(respond(this.mode, dragInput({x:e.clientX-p.x, y:e.clientY-p.y}, p.front, 260)));
  };
  private up = (e: PointerEvent) => { if (this.pointer?.id === e.pointerId) this.release(); };
  private release() {
    const p = this.pointer;
    if (!p) return;
    this.pointer = null;
    if (this.canvas.hasPointerCapture(p.id)) this.canvas.releasePointerCapture(p.id);
    this.orbit.enabled = true;
    this.velocity = { ...REST };
    this.settling = this.moving;
  }
  dispose() {
    this.release();
    this.setStress(0);
    this.setBruise(0);
    this.acl.onBeforeRender = this.origAclOnBeforeRender;
    const mat = this.acl.material as MeshStandardMaterial;
    const saved = this.savedMaterial;
    if (saved) {
      // The stage's own geometry has no colours: left on, vertex colours would draw it black.
      mat.vertexColors = saved.vertexColors;
      mat.onBeforeCompile = saved.onBeforeCompile;
      mat.color.copy(saved.color);
      mat.emissive.copy(saved.emissive);
      mat.emissiveIntensity = saved.emissiveIntensity;
      mat.roughness = saved.roughness;
      mat.metalness = saved.metalness;
      mat.needsUpdate = true;
    }
    this.bruiseFemur.removeFromParent();
    this.bruiseTibia.removeFromParent();
    this.bruiseGeo.dispose();
    this.bruiseMatFemur.dispose();
    this.bruiseMatTibia.dispose();
    this.apply(REST);
    this.acl.geometry = this.original;
    for (const {mesh, auto} of this.lower) mesh.matrixAutoUpdate = auto;
    this.intact.geometry.dispose(); this.torn.geometry.dispose();
    this.canvas.removeEventListener("pointerdown", this.down, true);
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointerup", this.up);
    this.canvas.removeEventListener("lostpointercapture", this.up);
    this.canvas.removeEventListener("pointercancel", this.up);
  }
}
