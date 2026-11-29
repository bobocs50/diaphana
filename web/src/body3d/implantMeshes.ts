import { aclWeights, alongLine, weightedGeometry } from "./kneeDrag/skin";
// The shapes of a reconstruction as three.js meshes in the open knee (implants.ts says where they go).
// Each one fades in and grows into place: a tunnel lengthens, the graft is pulled through from the shin
// bone's side, a screw turns in, a button lands. They are drawn through the bone, because a tunnel inside a
// solid bone could not be seen at all.
import {
  CatmullRomCurve3, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, TubeGeometry, Vector3,
  type BufferGeometry, type Object3D,
} from "three";
import { ligamentAxis, planImplants, type ImplantAsk, type ImplantKind, type ImplantPlan, type Segment, type Vec3 } from "./implants";

/** Above the red of a damaged structure (stageScene.ts ON_TOP is 6): tunnels, then the graft in them, then the metal. */
const ORDER: Record<ImplantKind, number> = { tunnel: 7, graft: 8, screw: 9, button: 9 };
const LOOK: Record<ImplantKind, { color: string; opacity: number; metalness: number; roughness: number; emissive: number }> = {
  tunnel: { color: "#201a3a", opacity: 0.62, metalness: 0, roughness: 1, emissive: 0 },
  graft: { color: "#f4ead6", opacity: 1, metalness: 0, roughness: 0.55, emissive: 0.22 },
  screw: { color: "#aebfe0", opacity: 1, metalness: 0.75, roughness: 0.28, emissive: 0.12 },
  button: { color: "#aebfe0", opacity: 1, metalness: 0.75, roughness: 0.28, emissive: 0.12 },
};
/** Seconds each shape takes to come into place; with reduced motion it is simply there. */
const GROW: Record<ImplantKind, number> = { tunnel: 0.9, graft: 1.8, screw: 1.2, button: 0.6 };
const FADE = 0.4;
const GRAFT_SEGMENTS = 56, GRAFT_SIDES = 12;
const UP = new Vector3(0, 1, 0);
const v = (a: Vec3) => new Vector3(a[0], a[1], a[2]);

interface Item {
  kind: ImplantKind;
  mesh: Mesh;
  material: MeshStandardMaterial;
  want: number;
  level: number;
  grow: number;
  /** Held here by hand, 0 to 1, instead of growing in by the clock; null when it grows by itself. */
  held: number | null;
  /** Puts the mesh where it belongs when it has grown this far, 0 to 1. */
  place: (grow: number) => void;
}

/** A cylinder standing on the origin, one unit tall along y, so scaling y lengthens it from its foot. */
function rod(radius: number, sides: number): CylinderGeometry {
  const g = new CylinderGeometry(radius, radius, 1, sides, 1);
  g.translate(0, 0.5, 0);
  return g;
}

function approach(value: number, goal: number, step: number): number {
  return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
}

export class Implants {
  private readonly movingGraft: ReturnType<typeof weightedGeometry>;
  moveShin(matrix: Matrix4) { this.movingGraft.move(matrix); }

  private readonly items = new Map<string, Item>();
  private readonly holders: Object3D[] = [];
  private readonly geometries: BufferGeometry[] = [];

  /**
   * The shapes for the knee under `root`, placed from its anterior cruciate ligament. What sits in a bone is
   * hung on that bone's mesh, so it goes with the bone when the knee moves or is pulled apart; the graft
   * crosses the joint and hangs on the root. null when the pack has no such ligament. Call it with the knee
   * at rest: the bones' places at that moment are taken as where they belong.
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
    return axis ? new Implants(root, { femur: mesh("femur"), tibia: mesh("tibia") }, planImplants(axis)) : null;
  }

  private constructor(root: Object3D, bones: { femur?: Mesh; tibia?: Mesh }, plan: ImplantPlan) {
    const holder = (bone?: Mesh): Object3D => {
      const g = new Group();
      if (bone) {
        // Root space, seen from the bone: the shapes are planned in the root's space and must stay there while hanging on the bone.
        g.matrixAutoUpdate = false;
        g.matrix.copy(bone.matrixWorld).invert().multiply(root.matrixWorld);
        bone.add(g);
      } else root.add(g);
      this.holders.push(g);
      return g;
    };
    const across = holder(), inBone = { femur: holder(bones.femur), tibia: holder(bones.tibia) };
    for (const bone of ["femur", "tibia"] as const) {
      this.add(`tunnel:${bone}`, "tunnel", inBone[bone], rod(plan.tunnel[bone].radius, 24), this.lengthen(plan.tunnel[bone]));
      this.add(`screw:${bone}`, "screw", inBone[bone], rod(plan.screw[bone].radius, 7), this.driveIn(plan.screw[bone]), true);
    }
    const disc = rod(plan.button.radius, 28);
    this.add("button:femur", "button", inBone.femur, disc, (mesh) => (grow) => {
      mesh.position.copy(v(plan.button.at));
      mesh.quaternion.setFromUnitVectors(UP, v(plan.button.axis));
      mesh.scale.set(grow, plan.button.radius * 0.28, grow);
    });
    const tube = new TubeGeometry(new CatmullRomCurve3(plan.graft.line.map(v)), GRAFT_SEGMENTS, plan.graft.radius, GRAFT_SIDES, false);
    // Control points run from the tibial tunnel to the femoral tunnel (D-029).
    const weights = aclWeights(alongLine(tube.getAttribute("position").array, plan.tunnel.femur.from, plan.tunnel.tibia.from));
    this.movingGraft = weightedGeometry(tube, weights);
    // The tube's faces are stored along its length, so drawing the first part of them draws the graft part-way through.
    this.add("graft", "graft", across, tube, () => (grow) => tube.setDrawRange(0, Math.round(grow * GRAFT_SEGMENTS) * GRAFT_SIDES * 6));
  }

  /** A tunnel grows from its start to its end. */
  private lengthen(s: Segment) {
    return (mesh: Mesh) => (grow: number) => {
      const from = v(s.from), dir = v(s.to).sub(from);
      mesh.position.copy(from);
      mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
      mesh.scale.set(1, Math.max(1e-4, dir.length() * grow), 1);
    };
  }

  /** A screw keeps its length; it travels in from where the tunnel opens, turning as it goes. */
  private driveIn(s: Segment) {
    return (mesh: Mesh) => (grow: number) => {
      const from = v(s.from), dir = v(s.to).sub(from), length = dir.length();
      const way = dir.clone().normalize();
      mesh.position.copy(from).addScaledVector(way, -length * (1 - grow));
      mesh.quaternion.setFromUnitVectors(UP, way).multiply(new Quaternion().setFromAxisAngle(UP, grow * Math.PI * 5));
      mesh.scale.set(1, length, 1);
    };
  }

  private add(key: string, kind: ImplantKind, parent: Object3D, geometry: BufferGeometry, placer: (mesh: Mesh) => (grow: number) => void, faceted = false): void {
    const look = LOOK[kind];
    const material = new MeshStandardMaterial({
      color: look.color, metalness: look.metalness, roughness: look.roughness, emissive: new Color(look.color), emissiveIntensity: look.emissive,
      transparent: true, opacity: 0, depthTest: false, depthWrite: false, flatShading: faceted,
    });
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = ORDER[kind];
    mesh.visible = false;
    parent.add(mesh);
    this.geometries.push(geometry);
    const item: Item = { kind, mesh, material, want: 0, level: 0, grow: 0, held: null, place: placer(mesh) };
    item.place(0);
    this.items.set(key, item);
  }

  /** What to show from now on; whatever is not asked for fades out. A thing asked for twice is one thing. */
  set(asks: readonly ImplantAsk[]): void {
    // The pack of shapes has one button, on the thigh bone; a button asked for on the shin bone is shown as a screw there (keyOf).
    const wanted = new Set(asks.map((a) => this.keyOf(a)));
    for (const [key, item] of this.items) item.want = wanted.has(key) ? 1 : 0;
  }

  /** The key a thing asked for is kept under: one graft, and one of each other kind in each bone. */
  private keyOf(a: ImplantAsk): string {
    const key = a.kind === "graft" ? "graft" : `${a.kind}:${a.bone ?? "femur"}`;
    return key === "button:tibia" ? "screw:tibia" : key;
  }

  /**
   * Holds the shapes asked for with `asks` part-way in, one after the other in that order as `t` goes from 0
   * to 1: a slider's hand on what a step puts into the knee (captain, 2026-11-29). An empty list lets every
   * shape grow in by itself again.
   */
  hold(asks: readonly ImplantAsk[], t: number): void {
    for (const item of this.items.values()) item.held = null;
    asks.forEach((a, i) => {
      const item = this.items.get(this.keyOf(a));
      if (item) item.held = Math.min(1, Math.max(0, t * asks.length - i));
    });
  }

  /**
   * One frame. `level` is how much of the open knee is on screen at all (0 while it is closed or pulled
   * apart); `hush` is how far what crosses the joint steps back during a movement, which the graft does too,
   * since a rigid tube cannot bend with the knee.
   */
  advance(dt: number, on: { reduced: boolean; level: number; hush: number }): void {
    for (const item of this.items.values()) {
      item.level = on.reduced ? item.want : approach(item.level, item.want, dt / FADE);
      // A shape that has gone starts again from nothing the next time it is asked for.
      if (item.level === 0 && item.want === 0) item.grow = 0;
      else if (item.want === 1) item.grow = item.held ?? (on.reduced ? 1 : approach(item.grow, 1, dt / GROW[item.kind]));
      // A shape held by hand is where the hand is: it has not grown in yet, but it is not fading in either.
      if (item.held !== null && item.want === 1) item.level = 1;
      const ease = item.grow * item.grow * (3 - 2 * item.grow);
      item.place(ease);
      item.material.opacity = LOOK[item.kind].opacity * item.level * on.level * (item.kind === "graft" ? 1 - on.hush : 1);
      item.mesh.visible = item.material.opacity > 0.004 && ease > 0;
    }
  }

  /** How far a shape has come into place, 0 to 1, by the id a caller would ask with; for tests and for a page that waits. */
  grown(kind: ImplantKind, bone: "femur" | "tibia" = "femur"): number {
    return this.items.get(kind === "graft" ? "graft" : `${kind}:${bone}`)?.grow ?? 0;
  }

  dispose(): void {
    for (const item of this.items.values()) item.material.dispose();
    for (const g of this.geometries) g.dispose();
    for (const h of this.holders) h.removeFromParent();
    this.items.clear();
  }
}
