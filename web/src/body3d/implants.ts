// Where the shapes of a reconstruction go in the open knee: two tunnels, the graft, and what holds it (D-029).
// The pack has no implants, so they are drawn as simple shapes placed from the anterior cruciate ligament's
// own mesh: the graft lies where the ligament lay, the tunnels carry on from its two ends. These are standard
// positions for an illustration, never a plan for one person's operation (docs/FRONTEND.md 3.2b, 3.2c).
// Kept apart from three.js so the placing can be tested.

export type Vec3 = [number, number, number];

/** What a treatment step asks the scene to draw: the `add_pin` and `add_tube` actions of docs/CONTRACTS.md "Treatment scripts". */
export type ImplantKind = "tunnel" | "graft" | "screw" | "button";
export interface ImplantAsk { id: string; kind: ImplantKind; bone?: "femur" | "tibia" }

/** A ligament as a line: its end on the thigh bone, its end on the shin bone, the points between, and how thick it is. */
export interface LigamentAxis { femoral: Vec3; tibial: Vec3; line: Vec3[]; radius: number; length: number }
export interface Segment { from: Vec3; to: Vec3; radius: number }
export interface ImplantPlan {
  /** Each tunnel from the joint outwards. */
  tunnel: { femur: Segment; tibia: Segment };
  /** From deep in the shin bone's tunnel, through the joint, into the thigh bone's tunnel: the way the graft is pulled. */
  graft: { line: Vec3[]; radius: number };
  /** Where a screw comes to rest in each tunnel; `from` is the end it is driven in from. */
  screw: { femur: Segment; tibia: Segment };
  /** A button lies flat on the far end of the thigh bone's tunnel. */
  button: { at: Vec3; axis: Vec3; radius: number };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Slices along a ligament; enough for a gentle curve, few enough that each holds many vertices. */
const SLICES = 7;
/** A graft is drawn about a fifth as thick as the ligament is long at most, and never as a thread. */
const THIN = 0.06, THICK = 0.095;

/**
 * The line through a ligament's mesh, from flat `x y z` vertex positions in a space where y is up. The long
 * direction is the one the vertices spread along most; the upper end is the thigh bone's. null for a mesh
 * too small to have a direction.
 */
export function ligamentAxis(positions: ArrayLike<number>): LigamentAxis | null {
  const n = Math.floor(positions.length / 3);
  if (n < 12) return null;
  const at = (i: number): Vec3 => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  let mean: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) mean = add(mean, at(i));
  mean = mul(mean, 1 / n);
  // Covariance, then its strongest direction by repeated multiplication: three numbers need no library.
  const c = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
  for (let i = 0; i < n; i++) {
    const d = sub(at(i), mean);
    c[0] += d[0] * d[0]; c[1] += d[0] * d[1]; c[2] += d[0] * d[2]; c[3] += d[1] * d[1]; c[4] += d[1] * d[2]; c[5] += d[2] * d[2];
  }
  let axis: Vec3 = unit([1, 1, 1]);
  for (let k = 0; k < 40; k++) axis = unit([c[0] * axis[0] + c[1] * axis[1] + c[2] * axis[2], c[1] * axis[0] + c[3] * axis[1] + c[4] * axis[2], c[2] * axis[0] + c[4] * axis[1] + c[5] * axis[2]]);
  if (axis[1] < 0) axis = mul(axis, -1);
  let lo = Infinity, hi = -Infinity;
  const along = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    along[i] = dot(sub(at(i), mean), axis);
    lo = Math.min(lo, along[i]);
    hi = Math.max(hi, along[i]);
  }
  const length = hi - lo;
  if (!(length > 0)) return null;
  const sums: Vec3[] = Array.from({ length: SLICES }, () => [0, 0, 0]);
  const counts = new Array<number>(SLICES).fill(0);
  for (let i = 0; i < n; i++) {
    const s = Math.min(SLICES - 1, Math.floor(((along[i] - lo) / length) * SLICES));
    sums[s] = add(sums[s], at(i));
    counts[s]++;
  }
  const line = sums.flatMap((s, i) => (counts[i] ? [mul(s, 1 / counts[i])] : []));
  if (line.length < 2) return null;
  // How far the middle of the ligament stands off its own line: the ends fan out on the bone and would overstate it.
  let off = 0, seen = 0;
  for (let i = 0; i < n; i++) {
    const share = (along[i] - lo) / length;
    if (share < 0.3 || share > 0.7) continue;
    const d = sub(at(i), mean);
    off += len(sub(d, mul(axis, dot(d, axis))));
    seen++;
  }
  const radius = Math.min(THICK * length, Math.max(THIN * length, seen ? off / seen : THIN * length));
  return { tibial: line[0], femoral: line[line.length - 1], line, radius, length };
}

/** A tunnel is a little wider than the graft it takes. */
const TUNNEL_WIDER = 1.25;
/** How far each tunnel runs on from the ligament's end, as a share of the ligament's length. */
const TUNNEL_FEMUR = 0.75, TUNNEL_TIBIA = 1.05;

/** Where every shape of a reconstruction goes, from the ligament it replaces. */
export function planImplants(a: LigamentAxis): ImplantPlan {
  const last = a.line.length - 1;
  const up = unit(sub(a.femoral, a.line[last - 1])), down = unit(sub(a.tibial, a.line[1]));
  const wide = a.radius * TUNNEL_WIDER;
  const femurEnd = add(a.femoral, mul(up, a.length * TUNNEL_FEMUR)), tibiaEnd = add(a.tibial, mul(down, a.length * TUNNEL_TIBIA));
  const inTibia = (share: number) => add(a.tibial, mul(down, a.length * TUNNEL_TIBIA * share));
  const inFemur = (share: number) => add(a.femoral, mul(up, a.length * TUNNEL_FEMUR * share));
  return {
    tunnel: { femur: { from: a.femoral, to: femurEnd, radius: wide }, tibia: { from: a.tibial, to: tibiaEnd, radius: wide } },
    graft: { line: [inTibia(0.8), inTibia(0.4), ...a.line, inFemur(0.45), inFemur(0.85)], radius: a.radius },
    // A screw is driven in from the open end of its tunnel: from below in the shin bone, from the joint in the thigh bone.
    screw: { tibia: { from: inTibia(0.95), to: inTibia(0.5), radius: wide * 0.9 }, femur: { from: inFemur(0.1), to: inFemur(0.6), radius: wide * 0.9 } },
    button: { at: femurEnd, axis: up, radius: wide * 1.9 },
  };
}
