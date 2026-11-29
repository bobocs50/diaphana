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
  type InjuryFrame, type InjuryTrigger, type KneeMode, type Pose,
} from "./drag";
import { motionFrame, motionSeconds } from "../motions";
import { dragInput } from "./kneeScene";
import type { SoftTissue } from "./softTissue";

const { femur, tibia } = CALIBRATION.acl;

const STRESS_IVORY = new Color("#f5efe4");
const STRESS_AMBER = new Color("#f2b233");
const STRESS_CORAL = new Color("#ff3b22");
const BRUISE_COLOR = "#ff4d2e";
const BRUISE_FEMUR: readonly [number, number, number] = [0.26, -0.06, -0.04];
const BRUISE_TIBIA: readonly [number, number, number] = [0.26, -0.18, -0.10];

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
  private readonly ray = new Raycaster();
  private readonly transform = new Matrix4();
  private readonly thin: Thinning;
  private savedAclLook: { color: Color; emissive: Color; emissiveIntensity: number } | null = null;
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
  private stressPhase = 0;
  private stumpRecoil = 1;
  private remnantScale = 1;
  private bruise = 0;
  mode: KneeMode = "torn";
  /** Optional listener for real-time ligament/graft tension (0..1) so StageScene can forward to Implants.setTension. */
  onTension?: (t: number) => void;
  get moving() { return !atRest(this.pose); }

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

    // Override flat mark red right before draw while pre-rupture stress is active so StageScene's tint loop cannot hide it.
    this.origAclOnBeforeRender = this.acl.onBeforeRender;
    this.acl.onBeforeRender = (renderer, scene, cam, geometry, material, group) => {
      if (this.stress > 0.001 && this.mode === "healthy") this.paintAclStress(material as MeshStandardMaterial);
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

  show(reduced: boolean, bendOnly = false) {
    this.bendOnly = bendOnly;
    this.injury = null;
    this.pivotShift = null;
    this.settling = false;
    this.showTime = null;
    this.setStress(0);
    this.setBruise(0);
    this.release();
    if (reduced) this.apply(this.demonstration(bendOnly ? motionSeconds("knee-bend") / 4 : SHOW_SECONDS / 2));
    else this.showTime = 0;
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
    const s = Math.min(1, Math.max(0, t));
    this.applyInjuryFrame(injuryFrame(s * INJURY_SECONDS, CALIBRATION, trigger));
  }

  /** Plays the 4-beat clinical Pivot Shift test with anterior lateral subluxation and abrupt reduction clunk. */
  showPivotShift(reduced: boolean, done?: () => void) {
    this.release();
    this.injury = null;
    this.showTime = null;
    this.settling = false;
    this.setStress(0);
    this.setBruise(0);
    if (reduced) {
      this.setScrubPivotShift(0.45);
      done?.();
      return;
    }
    this.pivotShift = { t: 0, done };
  }

  /** Scrubs the 4-beat clinical Pivot Shift frame-for-frame (`t` in 0..1). */
  setScrubPivotShift(t: number) {
    this.release();
    this.injury = null;
    this.pivotShift = null;
    this.showTime = null;
    this.settling = false;
    this.setStress(0);
    this.setBruise(0);
    const s = Math.min(1, Math.max(0, t));
    const frame = pivotShiftPose(s * PIVOT_SHIFT_SECONDS, CALIBRATION);
    this.place(pivotShiftMatrix(frame, CALIBRATION, this.transform), frame.pose);
  }

  /** Smoothly shrinks the frayed torn stumps into their bone attachments during arthroscopic clear-remnant (0..1). */
  setRemnantScale(remain: number) {
    const clamped = Math.min(1, Math.max(0, remain));
    this.updateStumps(this.stumpRecoil, clamped);
    if (this.mode === "torn") this.torn.move(this.transform);
  }

  private applyInjuryFrame(frame: InjuryFrame) {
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
  }

  private advanceInjury(dt: number) {
    const play = this.injury!;
    play.t += dt;
    this.stressPhase += dt * 16;
    if (play.t < 0) return;
    if (play.t >= INJURY_SECONDS) {
      this.injury = null;
      this.setStress(0);
      this.setBruise(0);
      this.updateStumps(1, this.remnantScale);
      this.mode = "torn";
      this.acl.geometry = this.torn.geometry;
      this.apply(REST);
      play.done?.();
      return;
    }
    this.applyInjuryFrame(injuryFrame(play.t, CALIBRATION, play.trigger));
  }

  private advancePivotShift(dt: number) {
    const play = this.pivotShift!;
    play.t += dt;
    if (play.t >= PIVOT_SHIFT_SECONDS) {
      this.pivotShift = null;
      this.apply(REST);
      play.done?.();
      return;
    }
    const frame = pivotShiftPose(play.t, CALIBRATION);
    this.place(pivotShiftMatrix(frame, CALIBRATION, this.transform), frame.pose);
  }

  advance(dt: number) {
    if (this.injury) this.advanceInjury(dt);
    else if (this.pivotShift) this.advancePivotShift(dt);
    else if (this.showTime !== null) {
      this.showTime += dt;
      this.apply(this.demonstration(this.showTime));
      if (this.showTime >= (this.bendOnly ? motionSeconds("knee-bend") : SHOW_SECONDS)) { this.showTime = null; this.apply(REST); }
    } else if (this.settling) {
      const {pose, vel} = springBack(this.pose, this.velocity, dt);
      this.velocity = vel;
      this.settling = !atRest(pose);
      this.apply(this.settling ? pose : REST);
    }
  }

  apply(pose: Pose) {
    this.place(lowerMatrix(pose, CALIBRATION, this.transform), pose);
  }

  private updateStumps(recoil: number, remnantScale: number) {
    if (recoil === this.stumpRecoil && remnantScale === this.remnantScale) return;
    this.stumpRecoil = recoil;
    this.remnantScale = remnantScale;
    recoilStumps(this.stumpThighSplit, this.stumpThighRetracted, recoil, this.torn.rest.subarray(0, this.thighFloats), remnantScale, femur);
    recoilStumps(this.stumpShinSplit, this.stumpShinRetracted, recoil, this.torn.rest.subarray(this.thighFloats), remnantScale, tibia);
  }

  private paintAclStress(mat: MeshStandardMaterial) {
    const s = this.stress;
    if (s <= 0.5) mat.color.copy(STRESS_IVORY).lerp(STRESS_AMBER, s * 2);
    else mat.color.copy(STRESS_AMBER).lerp(STRESS_CORAL, (s - 0.5) * 2);
    mat.emissive.copy(STRESS_AMBER).lerp(STRESS_CORAL, s);
    mat.emissiveIntensity = (0.18 + 0.85 * s * s) * (0.9 + 0.1 * Math.sin(this.stressPhase));
  }

  private setStress(level: number) {
    const next = Math.min(1, Math.max(0, level));
    const mat = this.acl.material as MeshStandardMaterial | undefined;
    if (next > 0.001 && !this.savedAclLook && mat?.color && mat?.emissive) {
      this.savedAclLook = { color: mat.color.clone(), emissive: mat.emissive.clone(), emissiveIntensity: mat.emissiveIntensity };
    }
    this.stress = next;
    if (mat?.color && mat?.emissive) {
      if (next > 0.001 && this.mode === "healthy") {
        this.paintAclStress(mat);
      } else if (this.savedAclLook) {
        mat.color.copy(this.savedAclLook.color);
        mat.emissive.copy(this.savedAclLook.emissive);
        mat.emissiveIntensity = this.savedAclLook.emissiveIntensity;
        this.savedAclLook = null;
      }
    }
  }

  private setBruise(level: number) {
    this.bruise = Math.min(1, Math.max(0, level));
    const shown = this.bruise > 0.01;
    const opacity = Math.min(0.36, this.bruise * 0.34);
    this.bruiseFemur.visible = shown;
    this.bruiseTibia.visible = shown;
    this.bruiseMatFemur.opacity = opacity;
    this.bruiseMatTibia.opacity = opacity;
  }

  private place(transform: Matrix4, pose: Pose) {
    this.pose = pose;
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
