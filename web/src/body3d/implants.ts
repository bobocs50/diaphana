// Where the shapes of a reconstruction go in the open knee: stepped tunnels, braided or BTB graft,
// eccentric interference screws, and lateral cortical button (D-029).
// Anchored to the real femur and tibia cortices via optional BoneRaycast so hardware sits inside bone
// and exits flush on the outer cortex rather than extrapolating noisy ligament end tangents.
// Standard illustration positions, never a plan for one person's operation (docs/FRONTEND.md 3.2b, 3.2c).
// Kept apart from three.js so placing and raycast anchoring can be tested in isolation.

export type Vec3 = [number, number, number];

/** What a treatment step asks the scene to draw: the `add_pin` and `add_tube` actions of docs/CONTRACTS.md "Treatment scripts". */
export type ImplantKind = "tunnel" | "graft" | "screw" | "button";
export interface ImplantAsk { id: string; kind: ImplantKind; bone?: "femur" | "tibia" }

/** A ligament as a line: its end on the thigh bone, its end on the shin bone, the points between, and how thick it is. */
export interface LigamentAxis { femoral: Vec3; tibial: Vec3; line: Vec3[]; radius: number; length: number }
export interface Segment { from: Vec3; to: Vec3; radius: number }

/** Surface-exit probe against the real knee bone meshes in knee-root space (+X lateral, +Y superior, +Z anterior). */
export interface BoneRaycast {
  /** Returns the farthest surface exit point along `dir` from `origin` (inside or near the bone), or null. */
  exit(bone: "femur" | "tibia", origin: Vec3, dir: Vec3): Vec3 | null;
}

export interface ImplantPlan {
  /** Each tunnel from the joint outwards to the outer bone cortex. */
  tunnel: { femur: Segment; tibia: Segment };
  /** Wider blind graft socket in the lateral femoral condyle (~68% of femoral tunnel length). */
  femoralSocket: Segment;
  /** Narrow 4.5 mm cortical passing channel from the socket top to the outer lateral femoral cortex. */
  femoralChannel: Segment;
  /** From deep in the shin bone's tunnel, through the joint, to the top of the femoral graft socket. */
  graft: { line: Vec3[]; radius: number };
  /** Where an interference screw comes to rest along each tunnel axis; `from` is the end it is driven in from. */
  screw: { femur: Segment; tibia: Segment };
  /** Perpendicular offset of each screw's axis from its tunnel's (SCREW_OFFSET_RATIO of the tunnel radius). */
  screwOffset: { femur: Vec3; tibia: Vec3 };
  /**
   * Cortical suspension button resting flush on the outer lateral femoral cortex, with its loop reaching
   * `socketEnd`. `normal` is the bone surface's own outward direction there: the tunnel leaves the bone at a
   * slant, so a plate square to the tunnel would stand on one end.
   */
  button: { at: Vec3; axis: Vec3; normal: Vec3; radius: number; socketEnd: Vec3 };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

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

/**
 * The centre line of a long mesh such as a tendon, from its lower end to its upper end, and how thick it is in its
 * middle. Unlike `ligamentAxis` the thickness is not held to a ligament's proportions, so a long thin tendon keeps
 * its own. null for a mesh too small to have a direction.
 */
export function centreLine(positions: ArrayLike<number>, slices = 12): { line: Vec3[]; radius: number } | null {
  const n = Math.floor(positions.length / 3);
  if (n < 12) return null;
  const axis = ligamentAxis(positions);
  if (!axis) return null;
  const dir = unit(sub(axis.femoral, axis.tibial));
  const at = (i: number): Vec3 => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  let lo = Infinity, hi = -Infinity;
  const along = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    along[i] = dot(at(i), dir);
    lo = Math.min(lo, along[i]);
    hi = Math.max(hi, along[i]);
  }
  const span = hi - lo;
  if (!(span > 0)) return null;
  const sums: Vec3[] = Array.from({ length: slices }, () => [0, 0, 0]);
  const counts = new Array<number>(slices).fill(0);
  const slice = (i: number) => Math.min(slices - 1, Math.floor(((along[i] - lo) / span) * slices));
  for (let i = 0; i < n; i++) {
    const s = slice(i);
    sums[s] = add(sums[s], at(i));
    counts[s]++;
  }
  const centres = sums.map((c, i) => (counts[i] ? mul(c, 1 / counts[i]) : null));
  const line = centres.filter((c): c is Vec3 => c !== null);
  if (line.length < 2) return null;
  // Thickness from the middle slices only: a tendon fans out where it joins bone or muscle.
  let off = 0, seen = 0;
  for (let i = 0; i < n; i++) {
    const s = slice(i), c = centres[s];
    if (!c || s < slices * 0.3 || s > slices * 0.7) continue;
    const d = sub(at(i), c);
    off += len(sub(d, mul(dir, dot(d, dir))));
    seen++;
  }
  return { line, radius: seen ? off / seen : axis.radius };
}

/** A tunnel is slightly wider than the graft it takes, tight enough that screw and compressed graft fill the bore. */
const TUNNEL_WIDER = 1.18;
/** Default tunnel lengths (as shares of ACL length) when no bone mesh raycast is supplied. */
const DEFAULT_FEMUR_SHARE = 0.85;
const DEFAULT_TIBIA_SHARE = 0.85;
/** Share of the femoral tunnel devoted to the wider blind graft socket; the remainder is the narrow cortical channel. */
const FEMORAL_SOCKET_SHARE = 0.68;
/** Cortical passing channel (~4.5 mm) relative to the wider graft tunnel (~9 mm). */
const CHANNEL_RATIO = 0.5;
/**
 * Interference screw, as shares of the tunnel radius: how thick it is and how far its axis stands off the tunnel's.
 * It sits beside the graft inside the same hole, so the two together must not reach past the tunnel's wall
 * (SCREW_FIT): 0.64 + 0.33 = 0.97 fills the bore cleanly alongside the compressed graft (knee/tools.ts GraftSqueeze).
 */
export const SCREW_RADIUS_RATIO = 0.64;
export const SCREW_OFFSET_RATIO = 0.33;
/** The share of the tunnel's radius the screw's thread may reach, a hair inside the wall. */
export const SCREW_FIT = 0.98;

/**
 * Candidate anatomical tunnel axes in knee-root space (+X lateral, +Y superior, +Z anterior).
 * Femoral tunnel aims superolaterally and slightly anteriorly into the lateral femoral condyle so it
 * exits cleanly through the outer lateral femoral cortex instead of breaking out posteriorly.
 * Tibial tunnel aims infero-anteromedially (~55 degrees) to exit flush on the proximal anteromedial tibial cortex.
 */
const FEMUR_CANDIDATES: readonly Vec3[] = [
  unit([0.72, 0.62, 0.31]),
  unit([0.75, 0.60, 0.22]),
  unit([0.70, 0.65, 0.14]),
  unit([0.66, 0.70, 0.26]),
];
const TIBIA_CANDIDATES: readonly Vec3[] = [
  unit([-0.42, -0.82, 0.39]),
  unit([-0.42, -0.84, 0.34]),
  unit([-0.45, -0.80, 0.32]),
  unit([-0.38, -0.86, 0.28]),
];

/**
 * Resolves a bone tunnel's direction and outer-cortex endpoint by probing anatomical candidate rays
 * against the real bone mesh when available, clamping fallback lengths safely to `[minLen, maxLen]`.
 */
function resolveTunnel(
  bone: "femur" | "tibia",
  origin: Vec3,
  candidates: readonly Vec3[],
  defaultLen: number,
  minLen: number,
  maxLen: number,
  raycast?: BoneRaycast,
): { dir: Vec3; end: Vec3; length: number } {
  if (raycast) {
    let bestFallback: { dir: Vec3; d: number } | null = null;
    for (const dir of candidates) {
      const hit = raycast.exit(bone, origin, dir);
      if (!hit) continue;
      const d = dot(sub(hit, origin), dir);
      if (!(d > 0)) continue;
      // Prefer the first anatomical ray whose actual cortex exit sits squarely in the physiological length band.
      if (d >= minLen && d <= maxLen) {
        return { dir, end: hit, length: d };
      }
      if (!bestFallback || d > bestFallback.d) {
        bestFallback = { dir, d };
      }
    }
    if (bestFallback) {
      const clamped = clamp(bestFallback.d, minLen, maxLen);
      return { dir: bestFallback.dir, end: add(origin, mul(bestFallback.dir, clamped)), length: clamped };
    }
  }
  const dir = candidates[0];
  return { dir, end: add(origin, mul(dir, defaultLen)), length: defaultLen };
}

/** Unit vector perpendicular to `dir`, biased anteriorly/laterally away from the posterior cortex. */
function eccentricOffset(dir: Vec3, radius: number, ref: Vec3): Vec3 {
  let perp = cross(dir, ref);
  if (len(perp) < 1e-4) perp = cross(dir, [1, 0, 0]);
  return mul(unit(perp), radius * SCREW_OFFSET_RATIO);
}

/** How far a plate may lean off square to its tunnel: past this the surface reading is taken for noise. */
const MAX_LEAN = (55 * Math.PI) / 180;

/**
 * The bone surface's outward direction where a tunnel along `dir` leaves it, from six exits taken `spread`
 * round the tunnel's own: the mean of the two planes through every other one. Square to the tunnel when no
 * bone is given or a probe misses.
 */
function cortexNormal(bone: "femur" | "tibia", origin: Vec3, dir: Vec3, spread: number, raycast?: BoneRaycast): Vec3 {
  if (!raycast) return dir;
  let u = cross(dir, [0, 1, 0]);
  if (len(u) < 1e-4) u = cross(dir, [1, 0, 0]);
  u = unit(u);
  const v = unit(cross(dir, u));
  const hits: Vec3[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const hit = raycast.exit(bone, add(origin, add(mul(u, Math.cos(a) * spread), mul(v, Math.sin(a) * spread))), dir);
    if (!hit) return dir;
    hits.push(hit);
  }
  let n: Vec3 = [0, 0, 0];
  for (const k of [0, 1]) {
    const plane = cross(sub(hits[k + 2], hits[k]), sub(hits[k + 4], hits[k]));
    if (len(plane) < 1e-12) return dir;
    n = add(n, dot(plane, dir) < 0 ? unit(mul(plane, -1)) : unit(plane));
  }
  const out = unit(n);
  const lean = Math.acos(clamp(dot(out, dir), -1, 1));
  if (lean <= MAX_LEAN) return out;
  // Turned back towards the tunnel until it leans no more than allowed.
  const side = unit(sub(out, mul(dir, dot(out, dir))));
  return unit(add(mul(dir, Math.cos(MAX_LEAN)), mul(side, Math.sin(MAX_LEAN))));
}

/** Where every shape of a reconstruction goes, anchored to the ACL and (when given) real bone cortices. */
export function planImplants(a: LigamentAxis, raycast?: BoneRaycast): ImplantPlan {
  const wide = a.radius * TUNNEL_WIDER;
  // Femoral tunnel stays inside `[0.62, 1.15] * a.length`; tibial tunnel allows `0.62 * a.length` so a flush
  // ~0.645 * a.length anteromedial cortex exit on knee.glb never pokes through the anterior shin cortex.
  const femur = resolveTunnel(
    "femur",
    a.femoral,
    FEMUR_CANDIDATES,
    a.length * DEFAULT_FEMUR_SHARE,
    a.length * 0.62,
    a.length * 1.15,
    raycast,
  );
  const tibia = resolveTunnel(
    "tibia",
    a.tibial,
    TIBIA_CANDIDATES,
    a.length * DEFAULT_TIBIA_SHARE,
    a.length * 0.62,
    a.length * 1.15,
    raycast,
  );

  const inFemur = (share: number): Vec3 => add(a.femoral, mul(femur.dir, femur.length * share));
  const inTibia = (share: number): Vec3 => add(a.tibial, mul(tibia.dir, tibia.length * share));

  const socketEnd = inFemur(FEMORAL_SOCKET_SHARE);

  return {
    tunnel: {
      femur: { from: a.femoral, to: femur.end, radius: wide },
      tibia: { from: a.tibial, to: tibia.end, radius: wide },
    },
    femoralSocket: { from: a.femoral, to: socketEnd, radius: wide },
    femoralChannel: { from: socketEnd, to: femur.end, radius: wide * CHANNEL_RATIO },
    // Straight across the joint from one tunnel mouth to the other, as a pulled graft runs: the ligament's own
    // slice centres wander, and following them drew the graft as an S.
    graft: {
      // Collinear lead-in points right across both tunnel mouths keep the braided graft dead-center through
      // each aperture collar instead of cutting the corner and poking through the tunnel wall.
      line: [
        inTibia(0.96),
        inTibia(0.52),
        inTibia(0.14),
        a.tibial,
        inTibia(-0.06),
        mid(a.tibial, a.femoral),
        inFemur(-0.08),
        a.femoral,
        inFemur(0.14),
        inFemur(0.42),
        socketEnd,
      ],
      radius: a.radius,
    },
    // Screws stay strictly collinear with their tunnel axes (inside bone); `screwOffset` shifts rendering eccentrically.
    screw: {
      tibia: { from: inTibia(0.93), to: inTibia(0.20), radius: wide * SCREW_RADIUS_RATIO },
      femur: { from: inFemur(0.08), to: inFemur(0.56), radius: wide * SCREW_RADIUS_RATIO },
    },
    screwOffset: {
      // Shift femoral screw anterolaterally (+X, +Z) away from both the intercondylar notch and posterior wall.
      femur: eccentricOffset(femur.dir, wide, [0, 0.45, 0.89]),
      // Shift tibial screw anterolaterally into the broad proximal tibial metaphysis.
      tibia: eccentricOffset(tibia.dir, wide, [0, 0, -1]),
    },
    button: {
      at: femur.end,
      axis: femur.dir,
      // Read close round the hole: the thigh bone curves away behind it, and a reading as wide as the plate
      // tipped the plate towards that curve, 41 degrees off its tunnel where the bone at the hole is 28.
      normal: cortexNormal("femur", a.femoral, femur.dir, wide * 0.6, raycast),
      radius: wide * 1.9,
      socketEnd,
    },
  };
}
