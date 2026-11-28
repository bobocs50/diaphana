// The live atlas already has the knee meshes and an orbit camera. Drive those meshes with the
// same calibrated motion and tear as the patient's replay (D-028); what crosses the joint goes along
// (softTissue.ts).
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Raycaster, Vector2, Vector3, type Object3D, type PerspectiveCamera } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { aclWeights, alongLine, stumps, weightedGeometry } from "./skin";
import { atRest, CALIBRATION, clampPose, injuryFrame, injuryMatrix, INJURY_SECONDS, lowerMatrix, respond, REST, showInput, SHOW_SECONDS, springBack, type KneeMode, type Pose } from "./drag";
import { motionFrame, motionSeconds } from "../motions";
import { dragInput } from "./kneeScene";
import type { SoftTissue } from "./softTissue";

const { femur, tibia } = CALIBRATION.acl;

export class AtlasShin {
  private readonly original: BufferGeometry;
  private readonly intact: ReturnType<typeof weightedGeometry>;
  private readonly torn: ReturnType<typeof weightedGeometry>;
  private readonly lower: { mesh: Mesh; rest: Matrix4; auto: boolean }[];
  private readonly ray = new Raycaster();
  private readonly transform = new Matrix4();
  private pointer: { id: number; x: number; y: number; front: Vector2 } | null = null;
  private pose: Pose = { ...REST };
  private velocity: Pose = { ...REST };
  private bendOnly = false;
  private showTime: number | null = null;
  private settling = false;
  /** How it happened being played (D-032): seconds into it, negative while the camera is still turning. */
  private injury: { t: number; done?: () => void } | null = null;
  mode: KneeMode = "torn";
  get moving() { return !atRest(this.pose); }

  constructor(private readonly canvas: HTMLCanvasElement, private readonly camera: PerspectiveCamera,
    private readonly orbit: OrbitControls, private readonly root: Object3D, private readonly acl: Mesh,
    lower: Mesh[], private readonly soft: SoftTissue | null, private readonly onPose: (pose: Pose, transform: Matrix4) => void) {
    this.lower = lower.map(mesh => ({ mesh, rest: mesh.matrix.clone(), auto: mesh.matrixAutoUpdate }));
    this.original = acl.geometry;
    const healthy = this.original.clone();
    this.intact = weightedGeometry(healthy, aclWeights(alongLine(healthy.getAttribute("position").array, femur, tibia)));
    const flat = healthy.index ? healthy.toNonIndexed() : healthy;
    const ends = stumps(flat.getAttribute("position").array as Float32Array, femur, tibia);
    if (flat !== healthy) flat.dispose();
    const cut = new BufferGeometry();
    const positions = new Float32Array(ends.thigh.length + ends.shin.length);
    positions.set(ends.thigh); positions.set(ends.shin, ends.thigh.length);
    cut.setAttribute("position", new BufferAttribute(positions, 3));
    cut.computeVertexNormals();
    this.torn = weightedGeometry(cut, new Float32Array(positions.length / 3).fill(1, ends.thigh.length / 3));
    canvas.addEventListener("pointerdown", this.down, true);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerup", this.up);
    canvas.addEventListener("lostpointercapture", this.up);
    canvas.addEventListener("pointercancel", this.up);
  }

  setMode(mode: KneeMode) {
    this.release();
    this.injury = null;
    this.showTime = null;
    this.settling = false;
    this.mode = mode;
    this.acl.geometry = (mode === "torn" ? this.torn : this.intact).geometry;
    this.apply(REST);
  }

  private demonstration(time: number): Pose {
    if (!this.bendOnly) return respond(this.mode, showInput(time));
    const frame = motionFrame("knee-bend", time / motionSeconds("knee-bend"), false);
    return clampPose({...REST, bend:frame.bend});
  }

  show(reduced: boolean, bendOnly = false) {
    this.bendOnly = bendOnly;
    this.settling = false;
    this.showTime = null;
    this.release();
    if (reduced) this.apply(this.demonstration(bendOnly ? motionSeconds("knee-bend") / 4 : SHOW_SECONDS / 2));
    else this.showTime = 0;
  }

  /**
   * Plays how it happened (D-032): the whole knee buckles inward and twists, the ACL tears, and the knee is left
   * torn, which is the mode the drag then starts from. `done` is called once it is. With reduced motion there is
   * no movement, only the torn ligament.
   */
  showInjury(reduced: boolean, done?: () => void, lead = 0.7) {
    this.setMode("healthy");
    if (reduced) { this.setMode("torn"); done?.(); return; }
    this.injury = { t: -lead, done };
  }

  private advanceInjury(dt: number) {
    const play = this.injury!;
    play.t += dt;
    if (play.t < 0) return;
    const frame = injuryFrame(play.t);
    if (frame.torn && this.mode !== "torn") {
      this.mode = "torn";
      this.acl.geometry = this.torn.geometry;
    }
    if (play.t >= INJURY_SECONDS) {
      this.injury = null;
      this.apply(REST);
      play.done?.();
      return;
    }
    // The recorded replay knows slide, twist and bend only, so this movement is kept out of it: it is replayed by name.
    this.place(injuryMatrix(frame, CALIBRATION, this.transform), REST);
  }

  advance(dt: number) {
    if (this.injury) this.advanceInjury(dt);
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

  private place(transform: Matrix4, pose: Pose) {
    this.pose = pose;
    for (const {mesh, rest} of this.lower) {
      mesh.matrixAutoUpdate = false;
      mesh.matrix.multiplyMatrices(transform, rest);
      mesh.matrixWorldNeedsUpdate = true;
    }
    if (this.mode !== "graft") (this.mode === "torn" ? this.torn : this.intact).move(transform);
    this.soft?.set(transform);
    this.onPose(pose, transform);
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || this.pointer || this.injury) return;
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
