// The pack's meshes are rigid (no joints, no skins), so what spans the knee is bent here by hand: each point
// follows the thigh, the lower leg, or a blend of both, by a weight fixed once at load. The ACL is weighted
// along its own length, so it stretches from its thigh end to its shin end; torn, it is cut in two frayed ends.
import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3 } from "three";
import type { Vec3 } from "./drag";

/** Where each point sits along the line from `from` to `to`: 0 at `from`, 1 at `to`, clamped. */
export function alongLine(positions: ArrayLike<number>, from: Vec3, to: Vec3): Float32Array {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
  const out = new Float32Array(positions.length / 3);
  for (let i = 0; i < out.length; i++) {
    const t = ((positions[i * 3] - from[0]) * d[0] + (positions[i * 3 + 1] - from[1]) * d[1] + (positions[i * 3 + 2] - from[2]) * d[2]) / len2;
    out[i] = Math.min(1, Math.max(0, t));
  }
  return out;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The ACL's weights: its thigh end stays with the thigh, its shin end goes with the lower leg. */
export function aclWeights(along: Float32Array): Float32Array {
  return along.map(smooth);
}

const v = new Vector3(), m = new Vector3(), n = new Vector3(), axisA = new Vector3(), axisB = new Vector3();
const normalMat = new Matrix3();

export interface Thinning {
  /** The ACL's two ends at rest. */
  from: Vec3;
  to: Vec3;
  along: Float32Array;
  /** 1 keeps its width; below 1 draws it thinner round its line, as a band pulled tight. */
  factor: number;
}

/**
 * Writes each point where its weight puts it: rest (weight 0) or moved with the lower leg by `lower` (weight 1),
 * normals turned the same way. With `thin`, points are also drawn in towards the ligament's own line.
 */
export function blend(rest: ArrayLike<number>, restNormals: ArrayLike<number>, weights: ArrayLike<number>, lower: Matrix4, out: Float32Array, outNormals: Float32Array, thin?: Thinning): void {
  normalMat.setFromMatrix4(lower);
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i];
    v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
    m.copy(v).applyMatrix4(lower);
    v.lerp(m, w);
    if (thin && thin.factor !== 1) {
      const t = thin.along[i];
      axisA.set(thin.from[0] + t * (thin.to[0] - thin.from[0]), thin.from[1] + t * (thin.to[1] - thin.from[1]), thin.from[2] + t * (thin.to[2] - thin.from[2]));
      axisB.copy(axisA).applyMatrix4(lower);
      axisA.lerp(axisB, w);
      v.sub(axisA).multiplyScalar(thin.factor).add(axisA);
    }
    out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
    n.set(restNormals[i * 3], restNormals[i * 3 + 1], restNormals[i * 3 + 2]);
    m.copy(n).applyMatrix3(normalMat);
    n.lerp(m, w).normalize();
    outNormals[i * 3] = n.x; outNormals[i * 3 + 1] = n.y; outNormals[i * 3 + 2] = n.z;
  }
}

/** A small fixed noise in -1..1, the same on every load, so the frayed ends never flicker. */
export function hash(i: number, salt: number): number {
  const s = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** How far each torn end draws back towards its own bone, as a share of its half. */
export const STUMP_SHRINK = 0.72;

/**
 * Splits the ACL into thigh and shin halves, returning both the just-split rest vertices (`recoil = 0`) and
 * the frayed retracted ends (`recoil = 1`) so recoil can be animated without per-frame allocations.
 */
export function stumpPairs(
  triangles: Float32Array,
  from: Vec3,
  to: Vec3,
): { thighRest: Float32Array; thigh: Float32Array; shinRest: Float32Array; shin: Float32Array } {
  const along = alongLine(triangles, from, to);
  const thighRest: number[] = [], thigh: number[] = [], shinRest: number[] = [], shin: number[] = [];
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  for (let tri = 0; tri < along.length / 3; tri++) {
    const mid = (along[tri * 3] + along[tri * 3 + 1] + along[tri * 3 + 2]) / 3;
    const upper = mid < 0.5;
    const targetRest = upper ? thighRest : shinRest;
    const target = upper ? thigh : shin;
    for (let k = 0; k < 3; k++) {
      const i = tri * 3 + k, t = along[i];
      // How near the cut the point is: 1 on it, 0 at the bone.
      const nearCut = upper ? Math.min(1, t / 0.5) : Math.min(1, (1 - t) / 0.5);
      const anchor = upper ? from : to;
      const shrink = 1 - (1 - STUMP_SHRINK) * nearCut;
      // Fibres of uneven length: the cut edge is ragged, more so the nearer the cut.
      const rag = nearCut ** 3 * 0.12 * hash(i, 1);
      for (let a = 0; a < 3; a++) {
        const p = triangles[i * 3 + a];
        targetRest.push(p);
        const pulled = anchor[a] + (p - anchor[a]) * shrink;
        target.push(pulled + (upper ? -1 : 1) * rag * d[a] * 0.5 + nearCut ** 2 * 0.006 * hash(i * 3 + a, 2));
      }
    }
  }
  return {
    thighRest: new Float32Array(thighRest),
    thigh: new Float32Array(thigh),
    shinRest: new Float32Array(shinRest),
    shin: new Float32Array(shin),
  };
}

/**
 * The torn ACL as two ends. `triangles` is a non-indexed position list; each triangle goes to the end its middle
 * is nearer, each end draws back towards its own attachment, and the points near the cut are roughed up.
 */
export function stumps(triangles: Float32Array, from: Vec3, to: Vec3): { thigh: Float32Array; shin: Float32Array } {
  const { thigh, shin } = stumpPairs(triangles, from, to);
  return { thigh, shin };
}

/**
 * Interpolates a torn stump buffer from just-split (`recoil = 0`) to retracted frayed ends (`recoil = 1`) in
 * place without allocations. Optional `scale < 1` around `anchor` shrinks the remnant during surgical clearing.
 */
export function recoilStumps(
  rest: ArrayLike<number>,
  retracted: ArrayLike<number>,
  recoil: number,
  out: Float32Array,
  scale = 1,
  anchor?: Vec3,
): void {
  const r = Math.min(1, Math.max(0, recoil));
  const s = Math.min(1, Math.max(0, scale));
  if (anchor && s !== 1) {
    for (let i = 0; i < out.length; i += 3) {
      for (let a = 0; a < 3; a++) {
        const p = rest[i + a] + (retracted[i + a] - rest[i + a]) * r;
        out[i + a] = anchor[a] + (p - anchor[a]) * s;
      }
    }
    return;
  }
  for (let i = 0; i < out.length; i++) {
    out[i] = rest[i] + (retracted[i] - rest[i]) * r;
  }
}

/** Pure helper returning the two torn ACL ends at a given recoil progress (`0` just split, `1` fully retracted). */
export function stumpsAt(triangles: Float32Array, from: Vec3, to: Vec3, recoil: number): { thigh: Float32Array; shin: Float32Array } {
  const pairs = stumpPairs(triangles, from, to);
  const thigh = new Float32Array(pairs.thigh.length);
  const shin = new Float32Array(pairs.shin.length);
  recoilStumps(pairs.thighRest, pairs.thigh, recoil, thigh);
  recoilStumps(pairs.shinRest, pairs.shin, recoil, shin);
  return { thigh, shin };
}

/** The source geometry stays intact for the visit, picking, and implant planning. */
export function weightedGeometry(geometry: BufferGeometry, weights: Float32Array) {
  const positions = geometry.getAttribute("position") as BufferAttribute;
  const normals = geometry.getAttribute("normal") as BufferAttribute;
  const rest = Float32Array.from(positions.array), restNormals = Float32Array.from(normals.array);
  return {
    geometry,
    rest,
    move(matrix: Matrix4, thin?: Thinning) {
      blend(rest, restNormals, weights, matrix, positions.array as Float32Array, normals.array as Float32Array, thin);
      positions.needsUpdate = normals.needsUpdate = true;
      geometry.computeBoundingSphere();
    },
  };
}
