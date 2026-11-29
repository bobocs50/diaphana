// Procedural three.js surgical hardware & arthroscopic instruments for ACL reconstruction (D-029).
// Materials follow bright-backdrop studio lighting rules (metalness <= 0.56 with soft cool emissive lift so steel
// reads crisp without an HDR environment map).
//
// Draw order: every piece of the stage (the x-ray body, the knee's glass bones) is a see-through material, and
// three draws all of those after anything opaque. Opaque hardware would therefore be painted first and then
// veiled by each white glass layer in front of it, which leaves pale steel and an ivory graft invisible. So the
// hardware is in the see-through queue too (transparent: true at full opacity) and drawn after the bones:
// the bore of a tunnel, then what is in it, then the tunnel's front sleeve and its rims. It still tests and
// writes depth, so the pieces hide one another as solid things do.
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";

// Above the stage's own pieces (0, and 2 for a body part drawn alone), below a damaged mark (6 in StageScene).
export const ORDER_CAVITY = 3;
export const ORDER_HARDWARE = 4;
export const ORDER_VEIL = 5;

export interface HardwareMaterials {
  steel: MeshStandardMaterial;
  dark: MeshStandardMaterial;
  peekScrew: MeshStandardMaterial;
  titaniumScrew: MeshStandardMaterial;
  titanium: MeshStandardMaterial;
  sutureWhite: MeshStandardMaterial;
  sutureBlue: MeshStandardMaterial;
  sutureStripe: MeshStandardMaterial;
  graft: MeshStandardMaterial;
  cavity: MeshStandardMaterial;
  veil: MeshStandardMaterial;
  collar: MeshStandardMaterial;
  lightCone: MeshBasicMaterial;
  lightSpot: MeshBasicMaterial;
}

// Steel is a mid-tone so it reads on white glass bone and on the lavender backdrop alike; without an environment
// map, metalness above about 0.6 turns it a muddy dark grey, so the shine comes from low roughness instead.
const solid = { transparent: true, depthTest: true, depthWrite: true } as const;

/** Creates the calibrated surgical material palette for StageScene's light pastel backdrop. */
export function createHardwareMaterials(): HardwareMaterials {
  return {
    steel: new MeshStandardMaterial({
      color: "#aab6c8",
      metalness: 0.5,
      roughness: 0.24,
      emissive: new Color("#2c3a52"),
      emissiveIntensity: 0.2,
      ...solid,
    }),
    dark: new MeshStandardMaterial({
      color: "#4e5a6e",
      metalness: 0.4,
      roughness: 0.34,
      emissive: new Color("#1a2232"),
      emissiveIntensity: 0.18,
      ...solid,
    }),
    // A polymer screw: matt, cool and lighter than steel, with its thread drawn by the vertex shading.
    peekScrew: new MeshStandardMaterial({
      color: "#a9b8ce",
      metalness: 0.1,
      roughness: 0.42,
      emissive: new Color("#33415a"),
      emissiveIntensity: 0.16,
      vertexColors: true,
      ...solid,
    }),
    titaniumScrew: new MeshStandardMaterial({
      color: "#aab6c8",
      metalness: 0.5,
      roughness: 0.26,
      emissive: new Color("#2c3a52"),
      emissiveIntensity: 0.2,
      vertexColors: true,
      ...solid,
    }),
    // The cortical button sits on white bone at the edge of the picture: a darker titanium so its outline holds.
    titanium: new MeshStandardMaterial({
      color: "#76839a",
      metalness: 0.44,
      roughness: 0.3,
      emissive: new Color("#1a2232"),
      emissiveIntensity: 0.18,
      ...solid,
    }),
    sutureWhite: new MeshStandardMaterial({
      color: "#f4f7fb",
      metalness: 0.05,
      roughness: 0.42,
      emissive: new Color("#a8bad4"),
      emissiveIntensity: 0.2,
      ...solid,
    }),
    sutureBlue: new MeshStandardMaterial({
      color: "#2563eb",
      metalness: 0.08,
      roughness: 0.36,
      emissive: new Color("#1d4ed8"),
      emissiveIntensity: 0.28,
      opacity: 1,
      ...solid,
    }),
    // Blue and white bands, so the button's loop reads on white bone where a plain white thread would vanish.
    sutureStripe: new MeshStandardMaterial({
      color: "#ffffff",
      vertexColors: true,
      metalness: 0.05,
      roughness: 0.4,
      emissive: new Color("#1e3a8a"),
      emissiveIntensity: 0.12,
      ...solid,
    }),
    graft: new MeshStandardMaterial({
      color: "#ffffff",
      vertexColors: true,
      metalness: 0.04,
      roughness: 0.6,
      emissive: new Color("#4a1e0c"),
      emissiveIntensity: 0.1,
      ...solid,
    }),
    // The bore of a tunnel: a cool shade a little darker than the glass around it, so it reads as a channel cut
    // into the bone rather than a black pipe, and whatever sits in it stays the strongest thing in the picture.
    cavity: new MeshStandardMaterial({
      color: "#6f7f9e",
      metalness: 0,
      roughness: 0.9,
      side: BackSide,
      transparent: true,
      opacity: 0.5,
      depthTest: true,
      depthWrite: false,
    }),
    veil: new MeshStandardMaterial({
      color: "#e8eef8",
      metalness: 0.05,
      roughness: 0.3,
      side: FrontSide,
      transparent: true,
      opacity: 0.12,
      depthTest: true,
      depthWrite: false,
    }),
    collar: new MeshStandardMaterial({
      color: "#7c8ba6",
      emissive: new Color("#28344a"),
      emissiveIntensity: 0.22,
      metalness: 0.3,
      roughness: 0.34,
      transparent: true,
      opacity: 0.95,
      depthTest: true,
      depthWrite: false,
    }),
    // Unlit and tinted, faded by vertex alpha: a pale white beam would vanish on the light backdrop.
    lightCone: new MeshBasicMaterial({
      color: "#0ea5e9",
      vertexColors: true,
      side: DoubleSide,
      transparent: true,
      opacity: 0.5,
      depthTest: true,
      depthWrite: false,
    }),
    lightSpot: new MeshBasicMaterial({
      color: "#7dd3fc",
      vertexColors: true,
      side: DoubleSide,
      transparent: true,
      opacity: 0.8,
      depthTest: true,
      depthWrite: false,
    }),
  };
}

/** Disposes every material in a HardwareMaterials bundle. */
export function disposeHardwareMaterials(mats: HardwareMaterials): void {
  for (const m of Object.values(mats)) m.dispose();
}

interface CurveFrames {
  points: Vector3[];
  tangents: Vector3[];
  normals: Vector3[];
  binormals: Vector3[];
}

/**
 * Rotation-minimizing parallel-transport frames along `curve` so braided strands and flat tendon ribbons
 * never suffer sudden Frenet flips at inflection points.
 */
function computeParallelFrames(curve: CatmullRomCurve3, segments: number): CurveFrames {
  const points = curve.getSpacedPoints(segments);
  const tangents: Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    tangents.push(curve.getTangentAt(i / segments).normalize());
  }
  const normals: Vector3[] = [];
  const binormals: Vector3[] = [];

  const t0 = tangents[0];
  const ref = Math.abs(t0.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
  const n0 = new Vector3().crossVectors(t0, ref).normalize();
  const b0 = new Vector3().crossVectors(t0, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const axis = new Vector3();
  for (let i = 1; i <= segments; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const prevN = normals[i - 1].clone();
    axis.crossVectors(prevT, currT);
    const sinA = axis.length();
    if (sinA > 1e-6) {
      axis.divideScalar(sinA);
      const angle = Math.acos(Math.min(1, Math.max(-1, prevT.dot(currT))));
      prevN.applyAxisAngle(axis, angle);
    }
    // Re-orthogonalize against currT to eliminate numerical drift.
    prevN.addScaledVector(currT, -prevN.dot(currT)).normalize();
    normals.push(prevN);
    binormals.push(new Vector3().crossVectors(currT, prevN).normalize());
  }
  return { points, tangents, normals, binormals };
}

export interface GraftMeshData {
  geometry: BufferGeometry;
  ringU: Float32Array;
  baseColors: Float32Array;
  restPositions: Float32Array;
  restNormals: Float32Array;
  /** Per-vertex local cross-section offsets in the curve's parallel-transport (N, B) basis for zero-alloc sliding. */
  localN: Float32Array;
  localB: Float32Array;
  /** Per-vertex rest normal projected onto (T, N, B) for clean normal rotation during graft passage. */
  normT: Float32Array;
  normN: Float32Array;
  normB: Float32Array;
  frames: CurveFrames;
  segments: number;
  /** Length of the graft along its curve. */
  arcLength: number;
  /** True for vertices belonging to whipstitch suture bands so ligamentization leaves sutures crisp. */
  isSuture: Uint8Array;
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / Math.max(1e-5, e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Where an interference screw presses on the graft: over `[from, to]` (shares along the graft) the bundle is
 * flattened along `toward` to `keep` of its width and pushed `push` radii away from the screw, fading out over
 * `fade` on either side. Real screws wedge the graft against the far tunnel wall; without this the screw and a
 * graft that fills its tunnel run through each other.
 */
export interface GraftSqueeze {
  toward: Vector3;
  from: number;
  to: number;
  fade: number;
  keep: number;
  push: number;
  /** Optional inner bore radius so the flattened bundle conforms to the curved circular tunnel wall. */
  maxRadius?: number;
}

const _sq = { ln: 0, lb: 0, nScale: 1, dn: 0, db: 0, w: 0 };

/** The squeeze acting on one ring at `u`, its direction in the ring's (N, B) basis and how strongly it holds. */
function squeezeAt(squeezes: readonly GraftSqueeze[], u: number, N: Vector3, B: Vector3): GraftSqueeze | null {
  for (const q of squeezes) {
    const w = smoothstep(q.from - q.fade, q.from, u) * (1 - smoothstep(q.to, q.to + q.fade, u));
    if (w <= 1e-4) continue;
    const dn = q.toward.dot(N), db = q.toward.dot(B), l = Math.hypot(dn, db);
    if (l < 1e-4) continue;
    _sq.dn = dn / l;
    _sq.db = db / l;
    _sq.w = w;
    return q;
  }
  return null;
}

/** Moves one local cross-section point (and scales its normal's share) by the ring's squeeze from `squeezeAt`. */
function applySqueeze(q: GraftSqueeze | null, ln: number, lb: number, radius: number): void {
  _sq.ln = ln;
  _sq.lb = lb;
  _sq.nScale = 1;
  if (!q) return;
  const along = ln * _sq.dn + lb * _sq.db;
  const target = along * q.keep - q.push * radius;
  const shift = (target - along) * _sq.w;
  _sq.ln = ln + shift * _sq.dn;
  _sq.lb = lb + shift * _sq.db;
  if (q.maxRadius !== undefined) {
    const r = Math.hypot(_sq.ln, _sq.lb);
    if (r > q.maxRadius) {
      const k = 1 + (q.maxRadius / r - 1) * _sq.w;
      _sq.ln *= k;
      _sq.lb *= k;
    }
  }
  _sq.nScale = 1 + (1 / Math.max(0.2, q.keep) - 1) * _sq.w;
}

/**
 * 4-strand helically braided hamstring autograft (2.5 full twists) merged into one ring-major BufferGeometry,
 * shaded as living tendon (warm, with dark valleys between the strands so the braid reads on white glass bone)
 * and banded with blue / white whipstitch near both ends.
 */
export function buildQuadrupledGraftGeometry(
  curve: CatmullRomCurve3,
  radius: number,
  segments = 60,
  squeezes: readonly GraftSqueeze[] = [],
): GraftMeshData {
  const strands = 4;
  const radialSides = 8;
  const vertsPerStrandRing = radialSides + 1;
  const vertsPerRing = strands * vertsPerStrandRing;
  const vertCount = (segments + 1) * vertsPerRing;

  const frames = computeParallelFrames(curve, segments);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const ringU = new Float32Array(vertCount);
  const localN = new Float32Array(vertCount);
  const localB = new Float32Array(vertCount);
  const normT = new Float32Array(vertCount);
  const normN = new Float32Array(vertCount);
  const normB = new Float32Array(vertCount);
  const isSuture = new Uint8Array(vertCount);

  // Each strand a slightly different warm tendon shade; the valleys between them fall to a deep brown-red. Seen
  // from outside and lit from the front, lighter tones read as pale rope, so these sit a step deeper.
  const strandTones = [new Color("#eb9f78"), new Color("#e0926a"), new Color("#efa980"), new Color("#db8a62")];
  const crevice = new Color("#86412e");
  const blueWhip = new Color("#1d4ed8");
  const whiteWhip = new Color("#f8fafc");
  const tmpColor = new Color();

  const orbitR = radius * 0.46;
  const strandR = radius * 0.56;
  const twists = 2.5;

  const v = new Vector3();
  const n = new Vector3();

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = frames.points[i];
    const T = frames.tangents[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Bluntly cut tibial tail (u = 0) and rounded folded femoral loop apex (u = 1) rather than pointy cones.
    const tibTip = smoothstep(0.0, 0.03, u);
    const femTip = 1 - smoothstep(0.96, 1.0, u);
    const rScale = (0.70 + 0.30 * tibTip) * (0.62 + 0.38 * femTip);
    const squeeze = squeezeAt(squeezes, u, N, B);

    for (let s = 0; s < strands; s++) {
      const phi = (s / strands) * Math.PI * 2 + u * twists * Math.PI * 2;
      const cx = Math.cos(phi) * orbitR * rScale;
      const cy = Math.sin(phi) * orbitR * rScale;

      for (let j = 0; j <= radialSides; j++) {
        const theta = (j / radialSides) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        applySqueeze(squeeze, cx + cosT * strandR * rScale, cy + sinT * strandR * rScale, radius);
        const ln = _sq.ln;
        const lb = _sq.lb;
        // A flattened bundle's surface turns towards the flattening; scale that share of the normal to match.
        const nAlong = (cosT * _sq.dn + sinT * _sq.db) * (_sq.nScale - 1);
        const nN = cosT + nAlong * _sq.dn;
        const nB = sinT + nAlong * _sq.db;

        v.copy(p).addScaledVector(N, ln).addScaledVector(B, lb);
        n.set(0, 0, 0).addScaledVector(N, nN).addScaledVector(B, nB).normalize();

        const vIdx = i * vertsPerRing + s * vertsPerStrandRing + j;
        const idx3 = vIdx * 3;
        positions[idx3] = v.x;
        positions[idx3 + 1] = v.y;
        positions[idx3 + 2] = v.z;
        normals[idx3] = n.x;
        normals[idx3 + 1] = n.y;
        normals[idx3 + 2] = n.z;

        ringU[vIdx] = u;
        localN[vIdx] = ln;
        localB[vIdx] = lb;
        normT[vIdx] = n.dot(T);
        normN[vIdx] = n.dot(N);
        normB[vIdx] = n.dot(B);

        // 1 on the outside of the bundle, 0 deep in the valley where two strands meet. The shade starts on the
        // strand's flank, the part of a valley that is seen from outside.
        const outward = 0.5 + 0.5 * (Math.cos(phi) * cosT + Math.sin(phi) * sinT);
        const valley = Math.pow(1 - outward, 1.1);
        // Fine fibres running along each strand.
        const fibre = 0.93 + 0.07 * Math.cos(theta * 3 + s * 1.7);

        // Krackow whipstitch bands near tibial (u in 0.04..0.21) and femoral (u in 0.80..0.95) ends.
        const inTibialWhip = u >= 0.04 && u <= 0.21;
        const inFemoralWhip = u >= 0.80 && u <= 0.95;
        const whipBand = Math.sin(u * 145 + phi * 1.5);
        if ((inTibialWhip || inFemoralWhip) && Math.abs(whipBand) > 0.62) {
          tmpColor.copy(whipBand > 0 ? blueWhip : whiteWhip).multiplyScalar(1 - 0.25 * valley);
          isSuture[vIdx] = 1;
        } else {
          tmpColor.copy(strandTones[s]).multiplyScalar(fibre).lerp(crevice, valley * 0.8);
        }
        colors[idx3] = tmpColor.r;
        colors[idx3 + 1] = tmpColor.g;
        colors[idx3 + 2] = tmpColor.b;
      }
    }
  }

  // Ring-major index layout: slice 0..segments-1, 4 strands per slice, radialSides quads per strand. The angle
  // turns from N towards B and the curve runs along T = N x B, so (a, d, b) winds outwards, as the normals point:
  // with the faces the other way round the near walls were culled and the braid was lit from inside.
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const rowA = i * vertsPerRing;
    const rowB = (i + 1) * vertsPerRing;
    for (let s = 0; s < strands; s++) {
      const sOff = s * vertsPerStrandRing;
      for (let j = 0; j < radialSides; j++) {
        const a = rowA + sOff + j;
        const b = rowB + sOff + j;
        const c = rowB + sOff + j + 1;
        const d = rowA + sOff + j + 1;
        indices.push(a, d, b, b, d, c);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));

  return {
    geometry,
    ringU,
    baseColors: new Float32Array(colors),
    restPositions: new Float32Array(positions),
    restNormals: new Float32Array(normals),
    localN,
    localB,
    normT,
    normN,
    normB,
    frames,
    segments,
    arcLength: arcOf(frames),
    isSuture,
  };
}

/**
 * Bone-Patellar Tendon-Bone (BTB) autograft: flat central patellar tendon ribbon (1.25x width, 0.52x thickness)
 * flanked by two chamfered cancellous bone blocks (u < 0.24 and u > 0.76) in one ring-major BufferGeometry.
 */
export function buildBTBGraftGeometry(
  curve: CatmullRomCurve3,
  radius: number,
  segments = 56,
  squeezes: readonly GraftSqueeze[] = [],
): GraftMeshData {
  const radialSides = 12;
  const vertsPerRing = radialSides + 1;
  const vertCount = (segments + 1) * vertsPerRing;

  const frames = computeParallelFrames(curve, segments);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const ringU = new Float32Array(vertCount);
  const localN = new Float32Array(vertCount);
  const localB = new Float32Array(vertCount);
  const normT = new Float32Array(vertCount);
  const normN = new Float32Array(vertCount);
  const normB = new Float32Array(vertCount);
  const isSuture = new Uint8Array(vertCount);

  // Bone blocks warmer and darker than the white glass bone around them, the tendon ribbon a living warm tone.
  const boneColor = new Color("#e6cb98");
  const poreColor = new Color("#9c7646");
  const tendonColor = new Color("#e9a27c");
  const tendonEdge = new Color("#b66a4a");
  const blueTraction = new Color("#1d4ed8");
  const tmpColor = new Color();

  const v = new Vector3();
  const n = new Vector3();

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = frames.points[i];
    const T = frames.tangents[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];

    // Smooth blend factor: 1 inside bone blocks (u < 0.24 or u > 0.76), 0 in central tendon ribbon.
    const tibBlock = 1 - smoothstep(0.21, 0.26, u);
    const femBlock = smoothstep(0.74, 0.79, u);
    const boneBlend = Math.max(tibBlock, femBlock);

    const tipTaper = smoothstep(0.0, 0.03, u) * (1 - smoothstep(0.97, 1.0, u));
    const squeeze = squeezeAt(squeezes, u, N, B);
    const endScale = 0.28 + 0.72 * tipTaper;

    const rx = radius * (1.25 * (1 - boneBlend) + 1.06 * boneBlend) * endScale;
    const ry = radius * (0.52 * (1 - boneBlend) + 0.90 * boneBlend) * endScale;
    // Superellipse exponent: 1.0 = oval ribbon, 0.68 = chamfered rectangular bone plug.
    const exp = 1.0 * (1 - boneBlend) + 0.68 * boneBlend;

    for (let j = 0; j <= radialSides; j++) {
      const theta = (j / radialSides) * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const sx = Math.sign(c) * Math.pow(Math.abs(c), exp);
      const sy = Math.sign(s) * Math.pow(Math.abs(s), exp);

      applySqueeze(squeeze, sx * rx, sy * ry, radius);
      const ln = _sq.ln;
      const lb = _sq.lb;

      v.copy(p).addScaledVector(N, ln).addScaledVector(B, lb);
      n.set(0, 0, 0).addScaledVector(N, sx / Math.max(1e-4, rx)).addScaledVector(B, sy / Math.max(1e-4, ry)).normalize();

      const vIdx = i * vertsPerRing + j;
      const idx3 = vIdx * 3;
      positions[idx3] = v.x;
      positions[idx3 + 1] = v.y;
      positions[idx3 + 2] = v.z;
      normals[idx3] = n.x;
      normals[idx3 + 1] = n.y;
      normals[idx3 + 2] = n.z;

      ringU[vIdx] = u;
      localN[vIdx] = ln;
      localB[vIdx] = lb;
      normT[vIdx] = n.dot(T);
      normN[vIdx] = n.dot(N);
      normB[vIdx] = n.dot(B);

      const inTractionSuture = (u >= 0.035 && u <= 0.075) || (u >= 0.925 && u <= 0.965);
      if (inTractionSuture) {
        tmpColor.copy(blueTraction);
        isSuture[vIdx] = 1;
      } else if (boneBlend > 0.5) {
        // Cancellous pores from a deterministic trigonometric hash, dark enough to read as bone at a glance.
        const hash = Math.sin(u * 90 + theta * 5) * Math.cos(u * 63 - theta * 7);
        tmpColor.copy(boneColor).lerp(poreColor, Math.max(0, hash) ** 2 * 0.8);
      } else {
        // Fibres along the ribbon, its thin edges in shade.
        const fiber = 0.92 + 0.08 * Math.cos(theta * 10);
        tmpColor.copy(tendonColor).multiplyScalar(fiber).lerp(tendonEdge, Math.abs(c) ** 6 * 0.6);
      }
      colors[idx3] = tmpColor.r;
      colors[idx3 + 1] = tmpColor.g;
      colors[idx3 + 2] = tmpColor.b;
    }
  }

  // Wound outwards as the hamstring graft is, so the normals computed from the faces point out of the graft.
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const rowA = i * vertsPerRing;
    const rowB = (i + 1) * vertsPerRing;
    for (let j = 0; j < radialSides; j++) {
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + j + 1;
      const d = rowA + j + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // Capture computed normals back into restNormals and local normal basis.
  const normAttr = geometry.getAttribute("normal") as BufferAttribute;
  const restNormals = new Float32Array(normAttr.array as Float32Array);
  for (let i = 0; i <= segments; i++) {
    const T = frames.tangents[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSides; j++) {
      const vIdx = i * vertsPerRing + j;
      n.set(restNormals[vIdx * 3], restNormals[vIdx * 3 + 1], restNormals[vIdx * 3 + 2]);
      normT[vIdx] = n.dot(T);
      normN[vIdx] = n.dot(N);
      normB[vIdx] = n.dot(B);
    }
  }

  return {
    geometry,
    ringU,
    baseColors: new Float32Array(colors),
    restPositions: new Float32Array(positions),
    restNormals,
    localN,
    localB,
    normT,
    normN,
    normB,
    frames,
    segments,
    arcLength: arcOf(frames),
    isSuture,
  };
}

// Pre-allocated scratch vectors for zero-allocation per-frame graft sliding & color blending.
const _slidePos = new Vector3();
const _slideNorm = new Vector3();
// Healing turns the fresh tendon towards the stage's ligament colour; under load it brightens a little.
const _liveColor = new Color("#e9b45c");
const _tautColor = new Color("#ffc896");

/** Length of a curve from its frame points. */
function arcOf(frames: CurveFrames): number {
  let sum = 0;
  for (let i = 1; i < frames.points.length; i++) sum += frames.points[i].distanceTo(frames.points[i - 1]);
  return Math.max(1e-5, sum);
}

/**
 * Slides a graft up from the tibial tunnel into the femoral socket. What has not yet entered trails straight back
 * along the tunnel for `tailRoom` (out to the cortex) and then tapers to nothing outside it, so the graft is seen
 * being drawn in through the tunnel's mouth. At `slide = 1`, restores exact rest positions for shin bending.
 */
export function updateGraftSlide(data: GraftMeshData, slide: number, tailRoom = 0): void {
  const posAttr = data.geometry.getAttribute("position") as BufferAttribute;
  const normAttr = data.geometry.getAttribute("normal") as BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;

  if (slide >= 0.999) {
    pos.set(data.restPositions);
    norm.set(data.restNormals);
    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    return;
  }

  const { points, tangents, normals, binormals } = data.frames;
  const segs = data.segments;
  const p0 = points[0];
  const t0 = tangents[0];
  const n0 = normals[0];
  const b0 = binormals[0];
  const taper = data.arcLength * 0.06;

  const count = data.ringU.length;
  for (let i = 0; i < count; i++) {
    const uNow = data.ringU[i] - (1 - slide);
    const ln = data.localN[i];
    const lb = data.localB[i];

    if (uNow <= 0) {
      const behind = -uNow * data.arcLength;
      const back = Math.min(behind, tailRoom + taper);
      const pinch = Math.min(1, Math.max(0, 1 - (behind - tailRoom) / taper));
      _slidePos.copy(p0).addScaledVector(t0, -back).addScaledVector(n0, ln * pinch).addScaledVector(b0, lb * pinch);
      _slideNorm
        .set(0, 0, 0)
        .addScaledVector(t0, data.normT[i])
        .addScaledVector(n0, data.normN[i])
        .addScaledVector(b0, data.normB[i])
        .normalize();
    } else {
      const f = Math.min(segs, uNow * segs);
      const k = Math.min(segs - 1, Math.floor(f));
      const a = f - k;
      const pA = points[k], pB = points[k + 1];
      const nA = normals[k], nB = normals[k + 1];
      const bA = binormals[k], bB = binormals[k + 1];
      const tA = tangents[k], tB = tangents[k + 1];

      const nx = nA.x + (nB.x - nA.x) * a;
      const ny = nA.y + (nB.y - nA.y) * a;
      const nz = nA.z + (nB.z - nA.z) * a;
      const bx = bA.x + (bB.x - bA.x) * a;
      const by = bA.y + (bB.y - bA.y) * a;
      const bz = bA.z + (bB.z - bA.z) * a;

      _slidePos.set(
        pA.x + (pB.x - pA.x) * a + nx * ln + bx * lb,
        pA.y + (pB.y - pA.y) * a + ny * ln + by * lb,
        pA.z + (pB.z - pA.z) * a + nz * ln + bz * lb,
      );
      const tx = tA.x + (tB.x - tA.x) * a;
      const ty = tA.y + (tB.y - tA.y) * a;
      const tz = tA.z + (tB.z - tA.z) * a;
      _slideNorm.set(
        tx * data.normT[i] + nx * data.normN[i] + bx * data.normB[i],
        ty * data.normT[i] + ny * data.normN[i] + by * data.normB[i],
        tz * data.normT[i] + nz * data.normN[i] + bz * data.normB[i],
      ).normalize();
    }

    const i3 = i * 3;
    pos[i3] = _slidePos.x;
    pos[i3 + 1] = _slidePos.y;
    pos[i3 + 2] = _slidePos.z;
    norm[i3] = _slideNorm.x;
    norm[i3 + 1] = _slideNorm.y;
    norm[i3 + 2] = _slideNorm.z;
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
}

/**
 * Updates vertex colors on a graft in place (zero allocations): healing sweeps from the bone tunnels inward towards
 * a ligament tone, and the graft brightens a little when pulled taut.
 */
export function updateGraftColors(data: GraftMeshData, ligamentization: number, tension: number): void {
  const colorAttr = data.geometry.getAttribute("color") as BufferAttribute;
  const out = colorAttr.array as Float32Array;
  const base = data.baseColors;
  const ringU = data.ringU;
  const isSuture = data.isSuture;

  const lig = Math.min(1, Math.max(0, ligamentization));
  const ten = Math.min(1, Math.max(0, tension));

  for (let i = 0; i < ringU.length; i++) {
    const i3 = i * 3;
    let r = base[i3];
    let g = base[i3 + 1];
    let b = base[i3 + 2];

    if (!isSuture[i]) {
      if (lig > 0.001) {
        // Vascular remodeling sweeps smoothly from both bone tunnel interfaces inward toward mid-substance.
        const distFromEnds = 1 - Math.abs(ringU[i] * 2 - 1); // 0 at tunnel ends, 1 at joint midpoint
        const localLig = smoothstep(0, 0.45, lig * 1.35 - distFromEnds * 0.45) * 0.5;
        r += (_liveColor.r - r) * localLig;
        g += (_liveColor.g - g) * localLig;
        b += (_liveColor.b - b) * localLig;
      }
      if (ten > 0.001) {
        const midWeight = 1 - Math.abs(ringU[i] * 2 - 1) * 0.5;
        const boost = ten * 0.35 * midWeight;
        r += (_tautColor.r - r) * boost;
        g += (_tautColor.g - g) * boost;
        b += (_tautColor.b - b) * boost;
      }
    }
    out[i3] = r;
    out[i3 + 1] = g;
    out[i3 + 2] = b;
  }
  colorAttr.needsUpdate = true;
}

/** The share of an interference screw's radius that is solid core; the rest is the height of its thread. */
export const SCREW_CORE_RATIO = 0.62;
/** How far a graft's bundle reaches from its centre line, in graft radii (the strands' orbit plus a strand). */
export const GRAFT_REACH = 1.02;

/**
 * Tapered cannulated interference screw along +Y (y = 0 hex-drive base -> y = length bullet nose)
 * with 7.5 blunt trapezoidal helical threads and vertex-color ambient occlusion in thread roots.
 */
export function buildInterferenceScrewGeometry(radius: number, length: number): BufferGeometry {
  const radialSegs = 28;
  const heightSegs = 44;
  const turns = 7.5;

  // Build open-ended body + hex recess base + cannulated nose tip in one indexed BufferGeometry.
  const rings = heightSegs + 1;
  const bodyVerts = rings * (radialSegs + 1);
  // Base hex recess: 1 rim ring + 1 inner hex ring + 1 bottom center vertex.
  const baseCenterIdx = bodyVerts;
  const baseHexStart = bodyVerts + 1;
  const noseCenterIdx = baseHexStart + (radialSegs + 1);
  const totalVerts = noseCenterIdx + 1;

  const positions = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  for (let iy = 0; iy < rings; iy++) {
    const v = iy / heightSegs;
    const y = v * length;
    // Slight conical nose taper over the distal 20% for atraumatic insertion alongside graft.
    const noseTaper = v > 0.80 ? 1 - 0.42 * smoothstep(0.80, 1.0, v) : 1;
    const threadEnv = smoothstep(0.05, 0.14, v) * (1 - smoothstep(0.84, 0.96, v));

    for (let ix = 0; ix <= radialSegs; ix++) {
      const theta = (ix / radialSegs) * Math.PI * 2;
      const phase = ((v * turns - theta / (Math.PI * 2)) % 1 + 1) % 1;

      // Blunt trapezoidal thread profile: flat root -> sloped flank -> flat crest -> sloped flank.
      let crest = 0;
      if (phase > 0.18 && phase < 0.34) crest = (phase - 0.18) / 0.16;
      else if (phase >= 0.34 && phase <= 0.56) crest = 1;
      else if (phase > 0.56 && phase < 0.72) crest = (0.72 - phase) / 0.16;

      const coreR = radius * SCREW_CORE_RATIO * noseTaper;
      const threadH = radius * (1 - SCREW_CORE_RATIO) * threadEnv * noseTaper;
      const r = coreR + threadH * crest;

      const idx = iy * (radialSegs + 1) + ix;
      positions[idx * 3] = Math.cos(theta) * r;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = Math.sin(theta) * r;

      // Deep thread roots fall to 0.38 of the crest's brightness, so the helix reads at a glance from afar.
      const ao = 0.38 + 0.62 * (threadEnv > 0.05 ? crest : 0.85);
      colors[idx * 3] = ao;
      colors[idx * 3 + 1] = ao;
      colors[idx * 3 + 2] = ao;
    }
  }

  // Dark recessed hexagonal drive socket at base (y = 0).
  positions[baseCenterIdx * 3] = 0;
  positions[baseCenterIdx * 3 + 1] = length * 0.11;
  positions[baseCenterIdx * 3 + 2] = 0;
  colors[baseCenterIdx * 3] = 0.28;
  colors[baseCenterIdx * 3 + 1] = 0.30;
  colors[baseCenterIdx * 3 + 2] = 0.34;

  for (let ix = 0; ix <= radialSegs; ix++) {
    const theta = (ix / radialSegs) * Math.PI * 2;
    // 6-sided hex socket modulation inside drive face.
    const hex = 1 / Math.cos(((theta % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3) - Math.PI / 6);
    const hr = radius * 0.29 * Math.min(1.16, hex);
    const idx = baseHexStart + ix;
    positions[idx * 3] = Math.cos(theta) * hr;
    positions[idx * 3 + 1] = length * 0.015;
    positions[idx * 3 + 2] = Math.sin(theta) * hr;
    colors[idx * 3] = 0.42;
    colors[idx * 3 + 1] = 0.45;
    colors[idx * 3 + 2] = 0.50;
  }

  // Cannulated bore recess at nose tip (y = length).
  positions[noseCenterIdx * 3] = 0;
  positions[noseCenterIdx * 3 + 1] = length * 0.96;
  positions[noseCenterIdx * 3 + 2] = 0;
  colors[noseCenterIdx * 3] = 0.35;
  colors[noseCenterIdx * 3 + 1] = 0.38;
  colors[noseCenterIdx * 3 + 2] = 0.42;

  // Every face wound outwards (the angle turns from +X towards +Z, so up the screw (a, b, d) faces away from the
  // axis), and the two recesses face into their holes, so the normals computed from them point out of the metal.
  const indices: number[] = [];
  for (let iy = 0; iy < heightSegs; iy++) {
    const rowA = iy * (radialSegs + 1);
    const rowB = (iy + 1) * (radialSegs + 1);
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = rowA + ix;
      const b = rowB + ix;
      const c = rowB + ix + 1;
      const d = rowA + ix + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  // Base bevel ring -> hex socket -> recessed center.
  for (let ix = 0; ix < radialSegs; ix++) {
    const outerA = ix;
    const outerB = ix + 1;
    const hexA = baseHexStart + ix;
    const hexB = baseHexStart + ix + 1;
    indices.push(outerA, outerB, hexA, outerB, hexB, hexA);
    indices.push(hexA, hexB, baseCenterIdx);
  }
  // Nose tip cannulated cap.
  const topRow = heightSegs * (radialSegs + 1);
  for (let ix = 0; ix < radialSegs; ix++) {
    indices.push(topRow + ix, noseCenterIdx, topRow + ix + 1);
  }

  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export interface CorticalButtonRig {
  group: Group;
  /** Pivot centered on the plate: rotation.z = 0 (lengthwise, passing) -> Math.PI / 2 (flipped flat on the cortex). */
  platePivot: Group;
  /** The two strands of the loop, each a unit length along +Y from its origin, set end to end each frame. */
  strands: Mesh[];
  /** Where the loop goes round the folded graft. */
  knot: Mesh;
  /** Distance of each of the loop's two holes from the plate's centre along its long axis. */
  eyelet: number;
  geometries: BufferGeometry[];
}

/**
 * Oblong chamfered titanium cortical suspension button with two dark eyelets and a blue / white striped loop.
 * In rest local space the long axis lies along +Y, the thickness along X and the width along Z, so the plate passes
 * the narrow channel lengthwise; turning `platePivot.rotation.z` to Math.PI / 2 flips it about its width onto the
 * cortex, thickness then along the tunnel. `eyelet` is how far each of the loop's holes stands from the plate's
 * centre: the loop hangs down the channel under the plate, so both holes must lie over the channel's mouth.
 */
export function buildCorticalButton(
  width: number,
  length: number,
  thickness: number,
  plateMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
  loopMat: MeshStandardMaterial,
  loopRadius: number,
  eyelet = length * 0.24,
): CorticalButtonRig {
  const group = new Group();
  group.name = "cortical-button";
  const platePivot = new Group();
  const geometries: BufferGeometry[] = [];

  const r = width * 0.5;
  const halfStraight = Math.max(1e-4, length * 0.5 - r);
  const shape = new Shape();
  shape.absarc(0, halfStraight, r, 0, Math.PI, false);
  shape.absarc(0, -halfStraight, r, Math.PI, Math.PI * 2, false);
  shape.closePath();

  const bevel = Math.min(thickness * 0.28, r * 0.3);
  const plateGeo = new ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  plateGeo.center();
  plateGeo.rotateY(Math.PI / 2);
  geometries.push(plateGeo);
  const plateMesh = new Mesh(plateGeo, plateMat);
  plateMesh.renderOrder = ORDER_HARDWARE;
  platePivot.add(plateMesh);

  const holeGeo = new CylinderGeometry(width * 0.2, width * 0.2, thickness * 1.08, 12);
  holeGeo.rotateZ(Math.PI / 2);
  geometries.push(holeGeo);
  for (const sign of [-1, 1] as const) {
    const hole = new Mesh(holeGeo, darkMat);
    hole.position.set(0, sign * eyelet, 0);
    hole.renderOrder = ORDER_HARDWARE;
    platePivot.add(hole);
  }

  const strandGeo = new CylinderGeometry(loopRadius, loopRadius, 1, 6, 24, true);
  strandGeo.translate(0, 0.5, 0);
  const sPos = strandGeo.getAttribute("position") as BufferAttribute;
  const sCol = new Float32Array(sPos.count * 3);
  const blue = new Color("#1d4ed8");
  const white = new Color("#f8fafc");
  const tmp = new Color();
  for (let i = 0; i < sPos.count; i++) {
    tmp.copy(Math.sin(sPos.getY(i) * Math.PI * 2 * 8) > 0 ? blue : white);
    tmp.toArray(sCol, i * 3);
  }
  strandGeo.setAttribute("color", new BufferAttribute(sCol, 3));
  geometries.push(strandGeo);
  const strands = [-1, 1].map(() => {
    const strand = new Mesh(strandGeo, loopMat);
    strand.renderOrder = ORDER_HARDWARE;
    group.add(strand);
    return strand;
  });

  const knotGeo = new TorusGeometry(loopRadius * 2.6, loopRadius, 6, 14);
  const kPos = knotGeo.getAttribute("position") as BufferAttribute;
  const kCol = new Float32Array(kPos.count * 3);
  for (let i = 0; i < kPos.count; i++) {
    tmp.copy(Math.sin(Math.atan2(kPos.getY(i), kPos.getX(i)) * 4) > 0 ? blue : white);
    tmp.toArray(kCol, i * 3);
  }
  knotGeo.setAttribute("color", new BufferAttribute(kCol, 3));
  geometries.push(knotGeo);
  const knot = new Mesh(knotGeo, loopMat);
  knot.renderOrder = ORDER_HARDWARE;

  group.add(knot, platePivot);
  return { group, platePivot, strands, knot, eyelet, geometries };
}

export interface SteppedTunnelRig {
  group: Group;
  socketGroup: Group;
  channelGroup: Group | null;
  entryRing: Mesh;
  exitRing: Mesh;
  stepRing: Mesh | null;
  geometries: BufferGeometry[];
}

/**
 * Bone tunnel with true 3D layered depth: dark BackSide bore cavity (renderOrder 1), subtle translucent front
 * glass sleeve (renderOrder 3), and gleaming chamfered cortical aperture TorusGeometry collars (renderOrder 3).
 * When `channelRadius` is provided, creates a stepped femoral socket + narrow 4.5 mm cortical passing channel.
 */
export function buildSteppedTunnel(
  radius: number,
  channelRadius: number | null,
  cavityMat: MeshStandardMaterial,
  veilMat: MeshStandardMaterial,
  collarMat: MeshStandardMaterial,
): SteppedTunnelRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];

  const makeTube = (r: number) => {
    const g = new CylinderGeometry(r, r, 1, 24, 1, true);
    g.translate(0, 0.5, 0);
    geometries.push(g);
    const holder = new Group();
    const cavity = new Mesh(g, cavityMat);
    cavity.renderOrder = ORDER_CAVITY;
    const veil = new Mesh(g, veilMat);
    veil.renderOrder = ORDER_VEIL;
    holder.add(cavity, veil);
    return holder;
  };

  const makeCollar = (r: number) => {
    const g = new TorusGeometry(r, Math.max(r * 0.14, 0.004), 6, 18);
    g.rotateX(Math.PI / 2);
    geometries.push(g);
    const m = new Mesh(g, collarMat);
    m.renderOrder = ORDER_VEIL;
    return m;
  };

  const socketGroup = makeTube(radius);
  const entryRing = makeCollar(radius);
  const exitRing = makeCollar(channelRadius ?? radius);
  group.add(socketGroup, entryRing, exitRing);

  let channelGroup: Group | null = null;
  let stepRing: Mesh | null = null;
  if (channelRadius !== null) {
    channelGroup = makeTube(channelRadius);
    stepRing = makeCollar((radius + channelRadius) * 0.5);
    group.add(channelGroup, stepRing);
  }

  return { group, socketGroup, channelGroup, entryRing, exitRing, stepRing, geometries };
}

export interface FlutedReamerRig {
  group: Group;
  spinGroup: Group;
  geometries: BufferGeometry[];
}

/**
 * A fluted cutting head along +Y from y = -len to y = 0, three helical flutes carved into it with dark shading in
 * the flutes; `nose` rounds the +Y end, `tail` the -Y end (each 0 for a flat face).
 */
function flutedHead(radius: number, len: number, nose: number, tail: number): BufferGeometry {
  const geo = new CylinderGeometry(radius, radius, len, 15, 10, false);
  geo.translate(0, -len * 0.5, 0);
  const pos = geo.getAttribute("position") as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r0 = Math.hypot(x, z);
    const v = Math.min(1, Math.max(0, (y + len) / len));
    let ao = 0.85;
    if (r0 > 1e-4) {
      const theta = Math.atan2(z, x);
      const fluteWave = 0.5 + 0.5 * Math.cos(3 * theta - v * 2.2 * Math.PI * 2);
      const round = (nose > 0 ? 1 - nose * smoothstep(0.8, 1.0, v) : 1) * (tail > 0 ? 1 - tail * (1 - smoothstep(0.0, 0.2, v)) : 1);
      const radialFactor = (0.66 + 0.34 * fluteWave) * round;
      pos.setXYZ(i, x * radialFactor, y, z * radialFactor);
      ao = 0.4 + 0.6 * fluteWave;
    }
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geo.setAttribute("color", new BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Cannulated reamer along +Y (y = 0 cutting tip -> y = -length graduated shaft) with three helical flutes and
 * depth bands on the shaft.
 */
export function buildFlutedReamer(
  radius: number,
  length: number,
  steelMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
  flutedMat: MeshStandardMaterial,
): FlutedReamerRig {
  const group = new Group();
  const spinGroup = new Group();
  const geometries: BufferGeometry[] = [];

  const headLen = Math.min(length * 0.36, radius * 5.2);
  const shaftLen = Math.max(length * 0.85, length - headLen * 0.5);

  const headGeo = flutedHead(radius, headLen, 0.55, 0);
  geometries.push(headGeo);
  const headMesh = new Mesh(headGeo, flutedMat);
  headMesh.renderOrder = ORDER_HARDWARE;
  spinGroup.add(headMesh);

  const shaftR = radius * 0.52;
  const shaftGeo = new CylinderGeometry(shaftR, shaftR, shaftLen, 12);
  shaftGeo.translate(0, -headLen - shaftLen * 0.5, 0);
  geometries.push(shaftGeo);
  const shaftMesh = new Mesh(shaftGeo, steelMat);
  shaftMesh.renderOrder = ORDER_HARDWARE;
  spinGroup.add(shaftMesh);

  const bandGeo = new CylinderGeometry(shaftR * 1.08, shaftR * 1.08, radius * 0.22, 12);
  geometries.push(bandGeo);
  for (let b = 0; b < 5; b++) {
    const band = new Mesh(bandGeo, darkMat);
    band.position.y = -headLen - (b + 1) * (shaftLen * 0.14);
    band.renderOrder = ORDER_HARDWARE;
    spinGroup.add(band);
  }

  group.add(spinGroup);
  return { group, spinGroup, geometries };
}

export interface RetroCutterRig {
  group: Group;
  /** The cutting head: scaled across from shut (pin-thin) to open (socket-wide), spun about Y. */
  head: Mesh;
  geometries: BufferGeometry[];
}

/**
 * The head of an outside-in femoral cutter, along +Y from y = -len to its cutting face at y = 0. It rides on the tip
 * of the pin, opens at the notch and cuts on the way back out, so its face points away from the joint.
 */
export function buildRetroCutter(radius: number, flutedMat: MeshStandardMaterial): RetroCutterRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  const headGeo = flutedHead(radius, radius * 1.25, 0.18, 0.5);
  geometries.push(headGeo);
  const head = new Mesh(headGeo, flutedMat);
  head.renderOrder = ORDER_HARDWARE;
  group.add(head);
  return { group, head, geometries };
}

export interface SimpleToolRig {
  group: Group;
  geometries: BufferGeometry[];
}

export interface GuidePinRig extends SimpleToolRig {
  /** The trocar point, from y = 0 down to y = -tipLength; scaling it in y shortens it towards the point. */
  tip: Mesh;
  /** The shaft below the point, as long as its scale.y. */
  shaft: Mesh;
  tipLength: number;
}

/**
 * Slender surgical K-wire / Nitinol guidewire along +Y (y = 0 trocar tip -> y = -length tail). The shaft's length
 * is its scale, so a wire that must stop at a boundary can be cut short there every frame.
 */
export function buildGuidePin(
  radius: number,
  length: number,
  steelMat: MeshStandardMaterial,
): GuidePinRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  const tipLength = radius * 4.5;

  const tipGeo = new ConeGeometry(radius, tipLength, 3);
  tipGeo.translate(0, -tipLength * 0.5, 0);
  geometries.push(tipGeo);
  const tip = new Mesh(tipGeo, steelMat);
  tip.renderOrder = ORDER_HARDWARE;

  const shaftGeo = new CylinderGeometry(radius, radius, 1, 10);
  shaftGeo.translate(0, -0.5, 0);
  geometries.push(shaftGeo);
  const shaft = new Mesh(shaftGeo, steelMat);
  shaft.position.y = -tipLength;
  shaft.scale.y = length;
  shaft.renderOrder = ORDER_HARDWARE;

  group.add(tip, shaft);
  return { group, geometries, tip, shaft, tipLength };
}

export interface ArthroscopeRig {
  group: Group;
  /** Beam from the lens along -Z, one unit long: scaled in z to reach what the scope looks at. */
  lightCone: Mesh;
  /** Soft round patch of light, facing the scope, placed where the beam lands. */
  spot: Mesh;
  geometries: BufferGeometry[];
}

/**
 * Rigid arthroscope pointing along -Z (lens at z = 0, shaft back along +Z) with a soft tinted beam and a lit spot
 * where it lands. Both fade by vertex alpha, so the light reads as a glow rather than a solid cone or a laser.
 */
export function buildArthroscope(
  scale: number,
  steelMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
  lightMat: MeshBasicMaterial,
  spotMat: MeshBasicMaterial,
): ArthroscopeRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];

  const tubeR = scale * 0.042;
  const shaftLen = scale * 1.45;

  const shaftGeo = new CylinderGeometry(tubeR, tubeR * 1.04, shaftLen, 12);
  shaftGeo.rotateX(Math.PI / 2);
  shaftGeo.translate(0, 0, shaftLen * 0.5);
  geometries.push(shaftGeo);
  const shaft = new Mesh(shaftGeo, steelMat);
  shaft.renderOrder = ORDER_HARDWARE;

  // The lens end is cut at a slant, the scope's angled view.
  const tipGeo = new CylinderGeometry(tubeR * 0.86, tubeR * 1.02, tubeR * 1.6, 12);
  tipGeo.rotateX(Math.PI / 2 + 0.35);
  geometries.push(tipGeo);
  const tip = new Mesh(tipGeo, darkMat);
  tip.renderOrder = ORDER_HARDWARE;

  const collarGeo = new CylinderGeometry(tubeR * 1.55, tubeR * 1.35, scale * 0.16, 10);
  collarGeo.rotateX(Math.PI / 2);
  collarGeo.translate(0, 0, shaftLen * 0.72);
  geometries.push(collarGeo);
  const collar = new Mesh(collarGeo, darkMat);
  collar.renderOrder = ORDER_HARDWARE;

  const postGeo = new CylinderGeometry(tubeR * 0.52, tubeR * 0.62, scale * 0.24, 8);
  postGeo.translate(0, scale * 0.12, shaftLen * 0.70);
  geometries.push(postGeo);
  const post = new Mesh(postGeo, darkMat);
  post.renderOrder = ORDER_HARDWARE;

  // A unit-long beam widening from the lens; alpha falls from the lens to nothing at the far end.
  const coneGeo = new ConeGeometry(1, 1, 20, 4, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, -0.5);
  const cPos = coneGeo.getAttribute("position") as BufferAttribute;
  const cCol = new Float32Array(cPos.count * 4);
  for (let i = 0; i < cPos.count; i++) {
    const near = 1 - Math.min(1, Math.max(0, -cPos.getZ(i)));
    // Narrow at the lens: the cone's own radius is 1 at the far end, so pull the near rings in.
    const pinch = 0.18 + 0.82 * (1 - near);
    cPos.setXYZ(i, cPos.getX(i) * pinch, cPos.getY(i) * pinch, cPos.getZ(i));
    cCol[i * 4] = 1;
    cCol[i * 4 + 1] = 1;
    cCol[i * 4 + 2] = 1;
    cCol[i * 4 + 3] = 0.22 + 0.6 * near * near;
  }
  coneGeo.setAttribute("color", new BufferAttribute(cCol, 4));
  geometries.push(coneGeo);
  const lightCone = new Mesh(coneGeo, lightMat);
  lightCone.renderOrder = ORDER_VEIL;
  lightCone.scale.set(scale * 0.16, scale * 0.16, scale * 0.6);

  const spotGeo = new CircleGeometry(1, 28, 0, Math.PI * 2);
  // Rings of the fan are only centre and rim; add the fade by alpha per vertex: bright centre, clear rim.
  const sPos = spotGeo.getAttribute("position") as BufferAttribute;
  const sCol = new Float32Array(sPos.count * 4);
  for (let i = 0; i < sPos.count; i++) {
    const rr = Math.hypot(sPos.getX(i), sPos.getY(i));
    sCol[i * 4] = 1;
    sCol[i * 4 + 1] = 1;
    sCol[i * 4 + 2] = 1;
    sCol[i * 4 + 3] = rr < 1e-4 ? 0.85 : 0;
  }
  spotGeo.setAttribute("color", new BufferAttribute(sCol, 4));
  geometries.push(spotGeo);
  const spot = new Mesh(spotGeo, spotMat);
  spot.renderOrder = ORDER_VEIL;
  spot.scale.setScalar(scale * 0.2);

  group.add(shaft, tip, collar, post, lightCone, spot);
  return { group, lightCone, spot, geometries };
}

export interface ShaverRig {
  group: Group;
  blade: Mesh;
  geometries: BufferGeometry[];
}

/**
 * Motorized arthroscopic shaver pointing along -Z (cutting tip at z = 0) with recessed dark side window
 * and oscillating inner cutting blade.
 */
export function buildShaver(
  scale: number,
  steelMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
): ShaverRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];

  const tubeR = scale * 0.044;
  const shaftLen = scale * 1.45;

  const shaftGeo = new CylinderGeometry(tubeR, tubeR * 1.06, shaftLen, 12);
  shaftGeo.rotateX(Math.PI / 2);
  shaftGeo.translate(0, 0, shaftLen * 0.5 + tubeR * 1.4);
  geometries.push(shaftGeo);
  const shaft = new Mesh(shaftGeo, steelMat);
  shaft.renderOrder = ORDER_HARDWARE;

  // Rounded distal cutting hood.
  const hoodGeo = new SphereGeometry(tubeR * 1.02, 10, 8);
  hoodGeo.scale(1, 1, 1.5);
  geometries.push(hoodGeo);
  const hood = new Mesh(hoodGeo, steelMat);
  hood.position.z = tubeR * 0.7;
  hood.renderOrder = ORDER_HARDWARE;

  // Dark side suction/cutting window.
  const winGeo = new CylinderGeometry(tubeR * 0.85, tubeR * 0.85, tubeR * 2.1, 10);
  winGeo.rotateX(Math.PI / 2);
  geometries.push(winGeo);
  const win = new Mesh(winGeo, darkMat);
  win.position.set(tubeR * 0.36, 0, tubeR * 1.3);
  win.renderOrder = ORDER_HARDWARE;

  // Oscillating serrated inner blade visible in the side window.
  const bladeGeo = new CylinderGeometry(tubeR * 0.72, tubeR * 0.72, tubeR * 2.3, 6);
  bladeGeo.rotateX(Math.PI / 2);
  geometries.push(bladeGeo);
  const blade = new Mesh(bladeGeo, steelMat);
  blade.position.set(tubeR * 0.25, 0, tubeR * 1.3);
  blade.renderOrder = ORDER_HARDWARE;

  group.add(shaft, hood, win, blade);
  return { group, blade, geometries };
}

/**
 * Closed tendon stripper: a ring at the origin round the tendon (axis +Y), its rod running from the ring's edge
 * along -Y back towards the incision, ending in a handle.
 */
export function buildTendonStripper(
  ringR: number,
  rodLen: number,
  steelMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
): SimpleToolRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];

  const ringTube = ringR * 0.24;
  const ringGeo = new TorusGeometry(ringR, ringTube, 8, 20);
  ringGeo.rotateX(Math.PI / 2);
  geometries.push(ringGeo);
  const ring = new Mesh(ringGeo, steelMat);
  ring.renderOrder = ORDER_HARDWARE;

  const rodR = ringR * 0.22;
  const rodGeo = new CylinderGeometry(rodR, rodR * 1.15, rodLen, 12);
  rodGeo.translate(ringR, -rodLen * 0.5, 0);
  geometries.push(rodGeo);
  const rod = new Mesh(rodGeo, steelMat);
  rod.renderOrder = ORDER_HARDWARE;

  const gripLen = rodLen * 0.26;
  const gripGeo = new CylinderGeometry(rodR * 2.4, rodR * 2.1, gripLen, 14);
  gripGeo.translate(ringR, -rodLen - gripLen * 0.5, 0);
  geometries.push(gripGeo);
  const grip = new Mesh(gripGeo, darkMat);
  grip.renderOrder = ORDER_HARDWARE;

  group.add(ring, rod, grip);
  return { group, geometries };
}
