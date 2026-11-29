// What crosses the open knee (muscles, tendons, vessels, nerves, fat, the ligaments round the joint and the
// kneecap) goes with the lower leg as the bones do, bent across the joint, so a movement no longer turns the
// bones inside a leg that stands still. The pack is rigid meshes with no joints or skins, so each point gets a
// share of the lower leg's movement, fixed at load from where it sits along the leg. A share is taken as part
// of the same turn round the same axis (a screw), not as a point part-way along a straight line: a straight
// line cuts the corner of the turn, so what bends would thin and the kneecap would sink into the thigh bone.
// Illustration, not measurement (D-028).
import { Euler, Matrix4, Quaternion, Vector3, type Box3, type BufferAttribute, type Mesh, Sphere } from "three";
import { jointSide } from "../motions";
import { CALIBRATION, spanWeight, type Calibration, type Vec3 } from "./drag";

/**
 * How tall the stretch round the joint line is over which what crosses the knee goes from the thigh to the
 * lower leg, in pack units. Wide enough that the collateral ligaments' ends on the thigh bone and on the shin
 * (knee.glb) lie outside it, so each end stays on its bone and only the middle bends. Chosen by eye for the
 * stage's 60 degree bend.
 */
export const SOFT_BAND = 0.4;
/**
 * The share of the lower leg's movement the kneecap and its cartilage take, as one piece: pulled down by the
 * shin, riding on the thigh bone. Chosen so that at the full bend it stays on the end of the thigh bone and
 * sinks into it hardly more than at rest (checked against knee.glb); a larger share drops it off the end.
 */
export const KNEECAP_SHARE = 0.4;
/** Shares are rounded to this many steps: a fraction of a degree apart at the full bend, and one matrix each per frame. */
const STEPS = 256;
const KNEECAP = new Set(["patella", "patellar_cartilage"]);
/** They hang from the kneecap down to the shin, so their top goes with the kneecap and their foot with the shin. */
const BELOW_KNEECAP = new Set(["patellar_ligament", "infrapatellar_fat_body"]);
const ACL = "anterior_cruciate_ligament";

/** Whether a structure is carried here: everything that crosses the joint, except the ACL, which has its own forms (AtlasShin.ts). */
export function carried(id: string, group: string): boolean {
  return id !== ACL && jointSide(id, group) === "across";
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Each point's share of the lower leg's movement: 0 stays with the thigh, 1 goes with the lower leg. The
 * kneecap is one piece with one share; what hangs from it runs from that share at its top to the shin at its
 * foot; everything else follows the leg by height round the joint line. `positions` are in pack units.
 */
export function shares(id: string, positions: ArrayLike<number>, cal: Calibration = CALIBRATION): Float32Array {
  const out = new Float32Array(positions.length / 3);
  if (KNEECAP.has(id)) return out.fill(KNEECAP_SHARE);
  if (BELOW_KNEECAP.has(id)) {
    let top = -Infinity, foot = Infinity;
    for (let i = 1; i < positions.length; i += 3) {
      top = Math.max(top, positions[i]);
      foot = Math.min(foot, positions[i]);
    }
    const tall = top - foot || 1;
    for (let i = 0; i < out.length; i++) out[i] = KNEECAP_SHARE + (1 - KNEECAP_SHARE) * smooth((top - positions[i * 3 + 1]) / tall);
    return out;
  }
  for (let i = 0; i < out.length; i++) out[i] = spanWeight(positions[i * 3 + 1], cal, SOFT_BAND);
  return out;
}

const _t = new Vector3(), _q = new Quaternion(), _s = new Vector3(), _turn = new Quaternion(), _c = new Vector3();
const _euler = new Euler(0, 0, 0, "XZY"), _kM = new Matrix4(), _kRot = new Matrix4(), _kBack = new Matrix4();

/**
 * A rigid movement taken apart as a screw: a turn round one axis and a slide along it. `at(share)` is that
 * share of it, so 0 is no movement, 1 the whole of it, and two halves one after the other make the whole.
 */
export class Screw {
  private readonly axis = new Vector3();
  /** A point on the axis. */
  private readonly centre = new Vector3();
  /** The slide along the axis; for a movement with no turn, the whole shift. */
  private readonly along = new Vector3();
  private angle = 0;

  set(m: Matrix4): this {
    m.decompose(_t, _q, _s);
    if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
    const sin = Math.hypot(_q.x, _q.y, _q.z), half = Math.atan2(sin, _q.w);
    // Below this the axis cannot be placed with any accuracy, and a share of a pure shift is as good
    // (matches TINY_TURN in bodyLeg.ts to prevent 1/tan(half) float jitter on near-pure anterior slide).
    if (sin < 1e-4) {
      this.angle = 0;
      this.along.copy(_t);
      return this;
    }
    this.angle = 2 * half;
    this.axis.set(_q.x / sin, _q.y / sin, _q.z / sin);
    this.along.copy(this.axis).multiplyScalar(_t.dot(this.axis));
    const across = _t.sub(this.along);
    // The axis passes through the one point, square to it from the origin, that the turn carries by `across`.
    this.centre.crossVectors(this.axis, across).multiplyScalar(1 / Math.tan(half)).add(across).multiplyScalar(0.5);
    return this;
  }

  /** The screw itself, for a vertex shader that takes each point's share on the graphics card (bodyLeg.ts). Read only. */
  parts(): { axis: Vector3; centre: Vector3; along: Vector3; angle: number } {
    return { axis: this.axis, centre: this.centre, along: this.along, angle: this.angle };
  }

  at(share: number, out: Matrix4): Matrix4 {
    if (this.angle === 0) return out.makeTranslation(this.along.x * share, this.along.y * share, this.along.z * share);
    out.makeRotationFromQuaternion(_turn.setFromAxisAngle(this.axis, this.angle * share));
    _c.copy(this.centre).applyMatrix4(out);
    return out.setPosition(this.centre.x - _c.x + this.along.x * share, this.centre.y - _c.y + this.along.y * share, this.centre.z - _c.z + this.along.z * share);
  }
}

/** A mesh that bends: each point moved by its own share. */
interface Bend {
  mesh: Mesh;
  position: BufferAttribute;
  normal: BufferAttribute;
  rest: Float32Array;
  normals: Float32Array;
  /** Each point's share, rounded to a step; only the points that move are listed in `moving`. */
  step: Uint8Array;
  moving: Uint32Array;
  /** The mesh's own matrix and its inverse, when it has one: the movement is given in its parent's space. */
  own: { to: Matrix4; back: Matrix4; table: Float32Array } | null;
  /** The bounds as loaded, put back at rest; `work` is the sphere measured while it bends. */
  box: Box3 | null;
  sphere: Sphere | null;
  work: Sphere;
  /** Which placing of the lower leg its points show; REST while they are as loaded. */
  at: number;
}

/** A mesh that moves whole, by one share: the kneecap, and what lies wholly below or above the bend. */
interface Lump { mesh: Mesh; rest: Matrix4; auto: boolean; share: number; kneecap: boolean }

const REST = -1;
const _m = new Matrix4();

export function isIdentity(m: Matrix4, eps = 1e-9): boolean {
  const e = m.elements;
  for (let i = 0; i < 16; i++) if (Math.abs(e[i] - (i % 5 === 0 ? 1 : 0)) > eps) return false;
  return true;
}

/**
 * The soft parts of the open knee, carried by the lower leg. `set` is given where the lower leg is, as one
 * movement in the knee root's space; `sync`, once a frame after it is known what is shown, brings the shown
 * meshes there. At rest every mesh is as loaded, to the bit, so picking, the pull-apart, implants and marks
 * line up as before. Build it with the knee at rest.
 */
export class SoftTissue {
  private readonly bends: Bend[] = [];
  private readonly lumps: Lump[] = [];
  private readonly ids = new Set<string>();
  private readonly pivot: Vec3;
  private readonly target = new Matrix4();
  private readonly screw = new Screw();
  private readonly table = new Float32Array(STEPS * 16);
  private tableAt = REST;
  private version = 0;
  private resting = true;

  constructor(meshes: Iterable<{ id: string; group: string; mesh: Mesh }>, cal: Calibration = CALIBRATION) {
    this.pivot = cal.pivot;
    for (const { id, group, mesh } of meshes) {
      const position = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
      const normal = mesh.geometry.getAttribute("normal") as BufferAttribute | undefined;
      if (!carried(id, group) || !position || !normal) continue;
      this.ids.add(id);
      // The calibration is in pack units, the space the root holds its meshes in: a mesh with a matrix of its
      // own is weighed where it stands there. knee.glb's meshes have none.
      const own = isIdentity(mesh.matrix) ? null : { to: mesh.matrix.clone(), back: mesh.matrix.clone().invert(), table: new Float32Array(STEPS * 16) };
      let at: ArrayLike<number> = position.array;
      if (own) {
        const placed = new Float32Array(position.array.length), p = new Vector3();
        for (let i = 0; i < position.count; i++) p.fromArray(position.array, i * 3).applyMatrix4(own.to).toArray(placed, i * 3);
        at = placed;
      }
      const share = shares(id, at, cal);
      const step = new Uint8Array(share.length);
      let lo = STEPS - 1, hi = 0;
      for (let i = 0; i < share.length; i++) {
        step[i] = Math.round(share[i] * (STEPS - 1));
        lo = Math.min(lo, step[i]);
        hi = Math.max(hi, step[i]);
      }
      // All above the bend: it stays with the thigh as it is, and costs nothing.
      if (hi === 0) continue;
      if (lo === hi) {
        this.lumps.push({ mesh, rest: mesh.matrix.clone(), auto: mesh.matrixAutoUpdate, share: lo / (STEPS - 1), kneecap: KNEECAP.has(id) });
        continue;
      }
      const moving: number[] = [];
      for (let i = 0; i < step.length; i++) if (step[i] > 0) moving.push(i);
      this.bends.push({
        mesh, position, normal, rest: Float32Array.from(position.array), normals: Float32Array.from(normal.array), step, moving: Uint32Array.from(moving),
        own, box: mesh.geometry.boundingBox, sphere: mesh.geometry.boundingSphere, work: new Sphere(), at: REST,
      });
    }
  }

  /** Whether this structure is carried here, including those that stay put because they lie wholly above the bend. */
  covers(id: string): boolean {
    return this.ids.has(id);
  }

  /** How many points bend point by point, for the frame budget. */
  get bendingPoints(): number {
    return this.bends.reduce((n, b) => n + b.moving.length, 0);
  }

  /** Where the lower leg is, as a movement in the knee root's space. No movement is rest. */
  set(lower: Matrix4): void {
    if (isIdentity(lower)) return this.rest();
    if (this.resting || !this.target.equals(lower)) {
      this.target.copy(lower);
      this.version++;
    }
    this.resting = false;
    // Whole pieces are placed every time: the older movement (stageScene.ts advanceMotion) puts every piece
    // back to rest each frame before it gets here.
    this.screw.set(lower);
    // Extract pure sagittal flexion (X in XZY order matches lowerMatrix/injuryMatrix) so the kneecap rides in
    // the femoral trochlear groove during flexion without detaching anteriorly on tibial slide (Lachman/Pivot Shift).
    lower.decompose(_t, _q, _s);
    const flex = _euler.setFromQuaternion(_q, "XZY").x;
    const [px, py, pz] = this.pivot;
    for (const lump of this.lumps) {
      lump.mesh.matrixAutoUpdate = false;
      if (lump.kneecap) {
        if (Math.abs(flex) < 1e-4) {
          lump.mesh.matrix.copy(lump.rest);
        } else {
          _kM.makeTranslation(px, py, pz)
            .multiply(_kRot.makeRotationX(flex * lump.share))
            .multiply(_kBack.makeTranslation(-px, -py, -pz));
          lump.mesh.matrix.multiplyMatrices(_kM, lump.rest);
        }
      } else {
        lump.mesh.matrix.multiplyMatrices(this.screw.at(lump.share, _m), lump.rest);
      }
      lump.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  /** Everything back as loaded. */
  rest(): void {
    for (const lump of this.lumps) {
      lump.mesh.matrix.copy(lump.rest);
      lump.mesh.matrixAutoUpdate = lump.auto;
      lump.mesh.matrixWorldNeedsUpdate = true;
    }
    for (const b of this.bends) {
      if (b.at === REST) continue;
      (b.position.array as Float32Array).set(b.rest);
      (b.normal.array as Float32Array).set(b.normals);
      b.position.needsUpdate = b.normal.needsUpdate = true;
      b.mesh.geometry.boundingBox = b.box;
      b.mesh.geometry.boundingSphere = b.sphere;
      b.at = REST;
    }
    this.resting = true;
    this.target.identity();
  }

  /**
   * Bends the meshes that are shown to where the lower leg is. One that is hidden waits until it is shown;
   * one that is already there is left alone, so a knee held still costs nothing.
   */
  sync(): void {
    if (this.resting) return;
    for (const b of this.bends) {
      if (b.at === this.version || !b.mesh.visible) continue;
      if (this.tableAt !== this.version) this.fill();
      bend(b, b.own ? this.ownTable(b.own) : this.table);
      b.at = this.version;
    }
  }

  private fill(): void {
    this.screw.set(this.target);
    for (let k = 0; k < STEPS; k++) this.table.set(this.screw.at(k / (STEPS - 1), _m).elements, k * 16);
    this.tableAt = this.version;
  }

  private ownTable(own: NonNullable<Bend["own"]>): Float32Array {
    for (let k = 0; k < STEPS; k++) {
      _m.fromArray(this.table, k * 16).premultiply(own.back).multiply(own.to);
      own.table.set(_m.elements, k * 16);
    }
    return own.table;
  }
}

/** Moves each listed point and its normal by the matrix of its step; the movements are rigid, so normals need no rescaling. */
function bend(b: Bend, table: Float32Array): void {
  const pos = b.position.array as Float32Array, nor = b.normal.array as Float32Array, rest = b.rest, rn = b.normals, moving = b.moving, step = b.step;
  for (let k = 0; k < moving.length; k++) {
    const i = moving[k], j = i * 3, o = step[i] * 16;
    const x = rest[j], y = rest[j + 1], z = rest[j + 2];
    pos[j] = table[o] * x + table[o + 4] * y + table[o + 8] * z + table[o + 12];
    pos[j + 1] = table[o + 1] * x + table[o + 5] * y + table[o + 9] * z + table[o + 13];
    pos[j + 2] = table[o + 2] * x + table[o + 6] * y + table[o + 10] * z + table[o + 14];
    const nx = rn[j], ny = rn[j + 1], nz = rn[j + 2];
    nor[j] = table[o] * nx + table[o + 4] * ny + table[o + 8] * nz;
    nor[j + 1] = table[o + 1] * nx + table[o + 5] * ny + table[o + 9] * nz;
    nor[j + 2] = table[o + 2] * nx + table[o + 6] * ny + table[o + 10] * nz;
  }
  b.position.needsUpdate = b.normal.needsUpdate = true;
  const g = b.mesh.geometry;
  // Measured again only when asked for (a label, a camera move); the sphere is needed every frame to draw it.
  g.boundingBox = null;
  g.boundingSphere = b.work;
  g.computeBoundingSphere();
}
