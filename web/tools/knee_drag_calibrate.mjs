// Reads the real knee pack and writes the few points the drag prototype moves around (?knee=drag):
// the pivot the lower leg turns round, the two ends of the ACL, and how far each movement may go before
// bone meets bone. Run: node web/tools/knee_drag_calibrate.mjs  (free, offline, writes one JSON file).
// The numbers are pack units (the GLB's own), never shown on screen (D-028).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const GLB = here("../../frontend/public/anatomy/knee.glb");
const OUT = here("../src/kneedrag/calibration.json");

function readGlb(path) {
  const b = readFileSync(path);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const meshes = new Map();
  json.nodes.forEach((node) => {
    const acc = json.accessors[json.meshes[node.mesh].primitives[0].attributes.POSITION];
    const view = json.bufferViews[acc.bufferView];
    const off = binStart + (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const pts = new Float32Array(acc.count * 3);
    for (let i = 0; i < acc.count * 3; i++) pts[i] = b.readFloatLE(off + i * 4);
    meshes.set(node.name, pts);
  });
  return meshes;
}

const meshes = readGlb(GLB);
const pick = (name, keep = () => true, every = 1) => {
  const src = meshes.get(name), out = [];
  for (let i = 0; i < src.length; i += 3 * every) if (keep(src[i], src[i + 1], src[i + 2])) out.push([src[i], src[i + 1], src[i + 2]]);
  return out;
};

// Only the joint ends of the two long bones can meet; the shafts are far apart.
const femurEnd = pick("femur", (x, y) => y < 0.02, 2);
const tibiaEnd = [...pick("tibia", (x, y) => y > -0.3, 2), ...pick("fibula", (x, y) => y > -0.35, 2)];

/** The lower-leg transform the page uses: bend round x, inward twist round y, slide along the shin's front. */
function lowerPoint(p, pivot, { bend = 0, twist = 0, slide = 0 }) {
  let x = p[0] - pivot[0], y = p[1] - pivot[1], z = p[2] - pivot[2] + slide;
  const ct = Math.cos(twist), st = Math.sin(twist);
  [x, z] = [x * ct + z * st, -x * st + z * ct];
  const cb = Math.cos(bend), sb = Math.sin(bend);
  [y, z] = [y * cb - z * sb, y * sb + z * cb];
  return [x + pivot[0], y + pivot[1], z + pivot[2]];
}

function gap(pivot, pose) {
  let best = Infinity;
  const moved = tibiaEnd.map((p) => lowerPoint(p, pivot, pose));
  for (const a of femurEnd) for (const b of moved) {
    const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const restGap = gap([0, 0, 0], {});
// Never let the bones come closer than this share of the gap the cartilage keeps at rest.
const floor = restGap * 0.6;

// Pivot: inside the femoral condyles. Searched so that bending keeps the bones as far apart as at rest.
const condyles = pick("femur", (x, y) => y < -0.1);
const cx = condyles.reduce((s, p) => s + p[0], 0) / condyles.length;
const BEND_TRY = [0.35, 0.7, 1.05];
let pivot = null, pivotScore = Infinity;
for (let py = -0.2; py <= 0.1; py += 0.02) for (let pz = -0.26; pz <= 0.1; pz += 0.02) {
  const p = [cx, py, pz];
  const gaps = BEND_TRY.map((bend) => gap(p, { bend }));
  const worst = Math.min(...gaps), drift = Math.max(...gaps.map((g) => Math.abs(g - restGap)));
  const score = drift + (worst < floor ? 10 : 0);
  if (score < pivotScore) { pivotScore = score; pivot = p; }
}

/** The furthest a single movement may go, by halving, before the bones come closer than `floor`. */
function reach(make, max) {
  let lo = 0, hi = max;
  if (gap(pivot, make(hi)) >= floor) return hi;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (gap(pivot, make(mid)) >= floor) lo = mid; else hi = mid;
  }
  return lo;
}

// About 60 degrees at most, as the stage's own knee-bend (web/src/body3d/motions.ts).
const bendMax = reach((b) => ({ bend: b }), Math.PI / 3);
const forwardMax = reach((s) => ({ slide: s }), 0.2);
const backMax = reach((s) => ({ slide: -s }), forwardMax);
const twistMax = reach((t) => ({ twist: -t }), 0.5);
// Torn: the shin slides forward and twists inward a little (docs/FRONTEND.md 3.2b), half the twist the bones
// allow, both growing together. Their joint reach is taken at each bend, so a bent knee is clamped too.
const TWIST_SHARE = 0.5;
const BENDS = Array.from({ length: 6 }, (_, i) => (bendMax * i) / 5);
const tornAt = (bend) => reach((s) => ({ bend, slide: s * forwardMax, twist: -s * TWIST_SHARE * twistMax }), 1);
const torn = BENDS.map((bend) => ({ bend, share: tornAt(bend) }));

// The ACL's two ends: the mean of its points at each end of its long axis (largest spread, by power iteration).
const acl = pick("anterior_cruciate_ligament");
const mean = acl.reduce((s, p) => s.map((v, i) => v + p[i]), [0, 0, 0]).map((v) => v / acl.length);
let axis = [0, 1, 0];
for (let it = 0; it < 50; it++) {
  const next = [0, 0, 0];
  for (const p of acl) {
    const d = p.map((v, i) => v - mean[i]);
    const k = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
    for (let i = 0; i < 3; i++) next[i] += d[i] * k;
  }
  const n = Math.hypot(...next);
  axis = next.map((v) => v / n);
}
if (axis[1] < 0) axis = axis.map((v) => -v); // point up, towards the thigh
const along = acl.map((p) => p.reduce((s, v, i) => s + (v - mean[i]) * axis[i], 0));
const sorted = [...along].sort((a, b) => a - b);
const lowCut = sorted[Math.floor(sorted.length * 0.1)], highCut = sorted[Math.floor(sorted.length * 0.9)];
const endMean = (keep) => {
  const ps = acl.filter((_, i) => keep(along[i]));
  return ps.reduce((s, p) => s.map((v, i) => v + p[i]), [0, 0, 0]).map((v) => v / ps.length);
};
const aclFemur = endMean((t) => t >= highCut);
const aclTibia = endMean((t) => t <= lowCut);
const nearest = (p, cloud) => Math.sqrt(Math.min(...cloud.map((q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)));

// What spans the joint (ligaments, tendons) is drawn to follow the thigh above the joint line and the lower leg
// below it, blended across a band as tall as the gap between the thigh bone's end and the shin's top.
const menisci = [...pick("lateral_meniscus"), ...pick("medial_meniscus")];
const jointLine = menisci.reduce((s, p) => s + p[1], 0) / menisci.length;
const femurLow = Math.min(...pick("femur").map((p) => p[1]));
const tibiaHigh = Math.max(...pick("tibia").map((p) => p[1]));
const band = Math.max(0.06, Math.abs(tibiaHigh - femurLow) * 2);

const round = (v) => Math.round(v * 1e4) / 1e4;
const out = {
  source: "frontend/public/anatomy/knee.glb",
  note: "Pack units. Written by web/tools/knee_drag_calibrate.mjs; the drag rules are illustration, not measurement (D-028).",
  pivot: pivot.map(round),
  acl: { femur: aclFemur.map(round), tibia: aclTibia.map(round) },
  joint: { line: round(jointLine), band: round(band) },
  clamps: { bend: round(bendMax), forward: round(forwardMax), back: round(backMax), twist: round(twistMax * TWIST_SHARE) },
  // The share of forward and twist the torn shin may reach, by bend (radians); the page interpolates.
  tornReach: torn.map((t) => ({ bend: t.bend, share: round(t.share) })),
  check: {
    restGap: round(restGap),
    aclFemurToFemur: round(nearest(aclFemur, pick("femur"))),
    aclTibiaToTibia: round(nearest(aclTibia, pick("tibia"))),
    gapAtFullBend: round(gap(pivot, { bend: bendMax })),
    floor: round(floor),
    gapAtTornReach: torn.map((t) => round(gap(pivot, { bend: t.bend, slide: t.share * forwardMax, twist: -t.share * TWIST_SHARE * twistMax }))),
  },
};
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
