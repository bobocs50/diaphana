// Procedural three.js surgical hardware & arthroscopic instruments for ACL reconstruction (D-029).
// Materials follow bright-backdrop studio lighting rules (metalness <= 0.56 with soft cool emissive lift so steel
// reads crisp without an HDR environment map) and true 3D depth sorting (solid hardware depthWrite: true at renderOrder 2,
// tunnel BackSide cavities at renderOrder 1, glass veils & cortical aperture collars at renderOrder 3).
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";

// Shared render orders so hardware, tunnel cavities, and frosted bones (renderOrder 4 in StageScene) compose cleanly.
export const ORDER_CAVITY = 1;
export const ORDER_HARDWARE = 2;
export const ORDER_VEIL = 3;

export interface HardwareMaterials {
  steel: MeshStandardMaterial;
  dark: MeshStandardMaterial;
  peekScrew: MeshStandardMaterial;
  titaniumScrew: MeshStandardMaterial;
  sutureWhite: MeshStandardMaterial;
  sutureBlue: MeshStandardMaterial;
  graft: MeshStandardMaterial;
  cavity: MeshStandardMaterial;
  veil: MeshStandardMaterial;
  collar: MeshStandardMaterial;
  lightCone: MeshStandardMaterial;
}

/** Creates the calibrated surgical material palette for StageScene's light pastel backdrop. */
export function createHardwareMaterials(): HardwareMaterials {
  return {
    steel: new MeshStandardMaterial({
      color: "#d8e4f4",
      metalness: 0.50,
      roughness: 0.25,
      emissive: new Color("#52647c"),
      emissiveIntensity: 0.22,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    }),
    dark: new MeshStandardMaterial({
      color: "#9cb1cf",
      metalness: 0.56,
      roughness: 0.28,
      emissive: new Color("#3e506b"),
      emissiveIntensity: 0.20,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    }),
    peekScrew: new MeshStandardMaterial({
      color: "#dce6f4",
      metalness: 0.16,
      roughness: 0.34,
      emissive: new Color("#6980a1"),
      emissiveIntensity: 0.18,
      vertexColors: true,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    }),
    titaniumScrew: new MeshStandardMaterial({
      color: "#d8e4f4",
      metalness: 0.50,
      roughness: 0.25,
      emissive: new Color("#52647c"),
      emissiveIntensity: 0.22,
      vertexColors: true,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    }),
    sutureWhite: new MeshStandardMaterial({
      color: "#f4f7fb",
      metalness: 0.05,
      roughness: 0.42,
      emissive: new Color("#a8bad4"),
      emissiveIntensity: 0.20,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    }),
    sutureBlue: new MeshStandardMaterial({
      color: "#2563eb",
      metalness: 0.08,
      roughness: 0.36,
      emissive: new Color("#1d4ed8"),
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 1,
      depthTest: true,
      depthWrite: true,
    }),
    graft: new MeshStandardMaterial({
      color: "#ffffff",
      vertexColors: true,
      metalness: 0.04,
      roughness: 0.46,
      emissive: new Color("#7c6e58"),
      emissiveIntensity: 0.16,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    }),
    cavity: new MeshStandardMaterial({
      color: "#1a233a",
      metalness: 0,
      roughness: 0.88,
      side: BackSide,
      transparent: true,
      opacity: 0.78,
      depthTest: true,
      depthWrite: false,
    }),
    veil: new MeshStandardMaterial({
      color: "#5c7399",
      metalness: 0.08,
      roughness: 0.24,
      side: FrontSide,
      transparent: true,
      opacity: 0.14,
      depthTest: true,
      depthWrite: false,
    }),
    collar: new MeshStandardMaterial({
      color: "#c2d2e8",
      emissive: new Color("#556d90"),
      emissiveIntensity: 0.25,
      metalness: 0.35,
      roughness: 0.30,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
      depthWrite: false,
    }),
    lightCone: new MeshStandardMaterial({
      color: "#a8e8ff",
      emissive: new Color("#7dd3fc"),
      emissiveIntensity: 0.55,
      vertexColors: true,
      roughness: 0.5,
      metalness: 0,
      side: DoubleSide,
      transparent: true,
      opacity: 0.14,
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
  /** True for vertices belonging to whipstitch suture bands so ligamentization leaves sutures crisp. */
  isSuture: Uint8Array;
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / Math.max(1e-5, e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * 4-strand helically braided hamstring autograft (2.5 full twists) merged into one ring-major BufferGeometry
 * with fibrous ivory tendon shading and royal-blue / white Krackow whipstitch bands near both ends.
 */
export function buildQuadrupledGraftGeometry(
  curve: CatmullRomCurve3,
  radius: number,
  segments = 60,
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

  const ivory = new Color("#f2e6cf");
  const blueWhip = new Color("#2563eb");
  const whiteWhip = new Color("#f4f7fb");
  const tmpColor = new Color();

  const orbitR = radius * 0.46;
  const strandR = radius * 0.56;
  const twists = 2.5;
  const strandShade = [1.0, 0.94, 0.98, 0.91];

  const v = new Vector3();
  const n = new Vector3();

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = frames.points[i];
    const T = frames.tangents[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Gently close both tips so the graft reads as a rounded tendon bundle rather than an open pipe.
    const tipTaper = smoothstep(0.0, 0.035, u) * smoothstep(1.0, 0.965, u);
    const rScale = 0.22 + 0.78 * tipTaper;

    for (let s = 0; s < strands; s++) {
      const phi = (s / strands) * Math.PI * 2 + u * twists * Math.PI * 2;
      const cx = Math.cos(phi) * orbitR * rScale;
      const cy = Math.sin(phi) * orbitR * rScale;

      for (let j = 0; j <= radialSides; j++) {
        const theta = (j / radialSides) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const ln = cx + cosT * strandR * rScale;
        const lb = cy + sinT * strandR * rScale;

        v.copy(p).addScaledVector(N, ln).addScaledVector(B, lb);
        n.set(0, 0, 0).addScaledVector(N, cosT).addScaledVector(B, sinT).normalize();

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

        // Crevice AO: inner valleys between strands darken slightly so braiding reads crisply.
        const outward = (cx * cosT + cy * sinT) / Math.max(1e-5, orbitR * rScale);
        const ao = 0.80 + 0.20 * (0.5 + 0.5 * outward);

        // Krackow whipstitch bands near tibial (u in 0.04..0.21) and femoral (u in 0.80..0.95) ends.
        const inTibialWhip = u >= 0.04 && u <= 0.21;
        const inFemoralWhip = u >= 0.80 && u <= 0.95;
        const whipBand = Math.sin(u * 145 + phi * 1.5);
        if ((inTibialWhip || inFemoralWhip) && Math.abs(whipBand) > 0.62) {
          tmpColor.copy(whipBand > 0 ? blueWhip : whiteWhip).multiplyScalar(0.90 + 0.10 * ao);
          isSuture[vIdx] = 1;
        } else {
          tmpColor.copy(ivory).multiplyScalar(strandShade[s] * ao);
        }
        colors[idx3] = tmpColor.r;
        colors[idx3 + 1] = tmpColor.g;
        colors[idx3 + 2] = tmpColor.b;
      }
    }
  }

  // Ring-major index layout: slice 0..segments-1, 4 strands per slice, radialSides quads per strand.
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
        indices.push(a, b, d, b, c, d);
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

  const boneColor = new Color("#dfd2b8");
  const tendonColor = new Color("#f3ead8");
  const blueTraction = new Color("#2563eb");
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

    const tipTaper = smoothstep(0.0, 0.03, u) * smoothstep(1.0, 0.97, u);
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

      const ln = sx * rx;
      const lb = sy * ry;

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
        // Subtle deterministic cancellous bone porosity texture via trigonometric hash.
        const pore = 0.93 + 0.07 * Math.sin(u * 90 + theta * 5) * Math.cos(u * 63 - theta * 7);
        tmpColor.copy(boneColor).multiplyScalar(pore);
      } else {
        // Longitudinal patellar tendon fiber sheen.
        const fiber = 0.94 + 0.06 * Math.cos(theta * 10);
        tmpColor.copy(tendonColor).multiplyScalar(fiber);
      }
      colors[idx3] = tmpColor.r;
      colors[idx3 + 1] = tmpColor.g;
      colors[idx3 + 2] = tmpColor.b;
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const rowA = i * vertsPerRing;
    const rowB = (i + 1) * vertsPerRing;
    for (let j = 0; j < radialSides; j++) {
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + j + 1;
      const d = rowA + j + 1;
      indices.push(a, b, d, b, c, d);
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
    isSuture,
  };
}

// Pre-allocated scratch vectors for zero-allocation per-frame graft sliding & color blending.
const _slidePos = new Vector3();
const _slideNorm = new Vector3();
const _liveColor = new Color("#8ecdb9");
const _tautColor = new Color("#ffe4b0");

/**
 * Slides a graft smoothly upward from the tibial tunnel entrance into the femoral socket without
 * clipping an open hollow cross-section. At `slide = 1`, restores exact rest positions for shin bending.
 */
export function updateGraftSlide(data: GraftMeshData, slide: number): void {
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
  const totalLen = points[0].distanceTo(points[segs]);

  const count = data.ringU.length;
  for (let i = 0; i < count; i++) {
    const uNow = data.ringU[i] - (1 - slide);
    const ln = data.localN[i];
    const lb = data.localB[i];

    if (uNow <= 0) {
      // Collapse trailing tail neatly just inside the tibial tunnel entrance.
      const back = Math.max(-0.08, uNow) * totalLen * 0.25;
      const pinch = Math.max(0.08, 1 + uNow * 6);
      _slidePos.copy(p0).addScaledVector(t0, back).addScaledVector(n0, ln * pinch).addScaledVector(b0, lb * pinch);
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
 * Updates vertex colors on a graft in-place (zero allocations) for biological ligamentization
 * (sweeping ivory -> living vascularized teal-ivory from bone tunnels inward) and taut tension highlight.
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
        const localLig = smoothstep(0, 0.45, lig * 1.35 - distFromEnds * 0.45) * 0.58;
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

      const coreR = radius * 0.62 * noseTaper;
      const threadH = radius * 0.38 * threadEnv * noseTaper;
      const r = coreR + threadH * crest;

      const idx = iy * (radialSegs + 1) + ix;
      positions[idx * 3] = Math.cos(theta) * r;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = Math.sin(theta) * r;

      // Vertex-color AO: 0.58 in deep thread roots -> 1.0 on thread crests for crisp readability.
      const ao = 0.58 + 0.42 * (threadEnv > 0.05 ? crest : 0.85);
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

  const indices: number[] = [];
  for (let iy = 0; iy < heightSegs; iy++) {
    const rowA = iy * (radialSegs + 1);
    const rowB = (iy + 1) * (radialSegs + 1);
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = rowA + ix;
      const b = rowB + ix;
      const c = rowB + ix + 1;
      const d = rowA + ix + 1;
      indices.push(a, d, b, b, d, c);
    }
  }
  // Base bevel ring -> hex socket -> recessed center.
  for (let ix = 0; ix < radialSegs; ix++) {
    const outerA = ix;
    const outerB = ix + 1;
    const hexA = baseHexStart + ix;
    const hexB = baseHexStart + ix + 1;
    indices.push(outerA, hexA, outerB, outerB, hexA, hexB);
    indices.push(hexA, baseCenterIdx, hexB);
  }
  // Nose tip cannulated cap.
  const topRow = heightSegs * (radialSegs + 1);
  for (let ix = 0; ix < radialSegs; ix++) {
    indices.push(topRow + ix, topRow + ix + 1, noseCenterIdx);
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
  /** Pivot centered on the titanium plate: rotation.z = 0 (lengthwise passing) -> Math.PI / 2 (flipped flat on cortex). */
  platePivot: Group;
  /** Twin braided white adjustable suture strands extending in local -Y toward the femoral socket apex. */
  loopGroup: Group;
  geometries: BufferGeometry[];
}

/**
 * Oblong stadium-shaped chamfered titanium cortical suspension button + 2 dark suture eyelets + white adjustable suture loop.
 * In rest local space (`platePivot.rotation.z = 0`), the button's long axis lies along +Y so it passes lengthwise
 * through the 4.5 mm cortical channel; rotating `platePivot.rotation.z` to `Math.PI / 2` flips it 90 degrees flat onto the cortex.
 */
export function buildCorticalButton(
  width: number,
  length: number,
  thickness: number,
  steelMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
  sutureMat: MeshStandardMaterial,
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

  const bevel = Math.min(thickness * 0.24, r * 0.22);
  const plateGeo = new ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 8,
  });
  plateGeo.center();
  // Rotate so plate thickness lies along X and width along Z, while long axis remains along Y.
  plateGeo.rotateY(Math.PI / 2);
  geometries.push(plateGeo);

  const plateMesh = new Mesh(plateGeo, steelMat);
  plateMesh.renderOrder = ORDER_HARDWARE;
  platePivot.add(plateMesh);

  // Two dark recessed suture eyelet holes passing through the plate's thickness axis (X).
  const holeGeo = new CylinderGeometry(width * 0.16, width * 0.16, thickness * 1.12, 10);
  holeGeo.rotateZ(Math.PI / 2);
  geometries.push(holeGeo);
  for (const sign of [-1, 1] as const) {
    const hole = new Mesh(holeGeo, darkMat);
    hole.position.set(0, sign * length * 0.21, 0);
    hole.renderOrder = ORDER_HARDWARE;
    platePivot.add(hole);
  }

  // Twin adjustable white suture loop strands extending along -Y (scaled to reach socketEnd).
  const loopGroup = new Group();
  const strandGeo = new CylinderGeometry(width * 0.085, width * 0.085, 1, 8);
  strandGeo.translate(0, -0.5, 0);
  geometries.push(strandGeo);
  const spread = length * 0.16;
  for (const sign of [-1, 1] as const) {
    const strand = new Mesh(strandGeo, sutureMat);
    strand.position.set(sign * spread, 0, 0);
    strand.renderOrder = ORDER_HARDWARE;
    loopGroup.add(strand);
  }
  const knotGeo = new SphereGeometry(width * 0.18, 8, 6);
  geometries.push(knotGeo);
  const knot = new Mesh(knotGeo, sutureMat);
  knot.position.set(0, -0.94, 0);
  knot.scale.set(1.4, 0.7, 1.0);
  knot.renderOrder = ORDER_HARDWARE;
  loopGroup.add(knot);

  group.add(loopGroup, platePivot);
  return { group, platePivot, loopGroup, geometries };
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
 * Cannulated orthopedic drill reamer along +Y (y = 0 cutting tip -> y = -length graduated shaft)
 * with 3 carved helical drill flutes + vertex-color AO + 5 mm depth calibration bands.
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

  // Cutting head with 3 helical drill flutes (y = -headLen .. 0, bullet nose at y = 0).
  const radialSegs = 15;
  const heightSegs = 10;
  const headGeo = new CylinderGeometry(radius, radius * 0.96, headLen, radialSegs, heightSegs, false);
  headGeo.translate(0, -headLen * 0.5, 0);
  const pos = headGeo.getAttribute("position") as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r0 = Math.hypot(x, z);
    const v = Math.min(1, Math.max(0, (y + headLen) / headLen)); // 0 base -> 1 cutting tip
    if (r0 > 1e-4) {
      const theta = Math.atan2(z, x);
      const fluteWave = 0.5 + 0.5 * Math.cos(3 * theta - v * 2.2 * Math.PI * 2);
      const nose = v > 0.82 ? 1 - 0.55 * smoothstep(0.82, 1.0, v) : 1;
      const radialFactor = (0.64 + 0.36 * fluteWave) * nose;
      pos.setXYZ(i, x * radialFactor, y, z * radialFactor);
      const ao = 0.56 + 0.44 * fluteWave;
      colors[i * 3] = ao;
      colors[i * 3 + 1] = ao;
      colors[i * 3 + 2] = ao;
    } else {
      colors[i * 3] = 0.82;
      colors[i * 3 + 1] = 0.85;
      colors[i * 3 + 2] = 0.90;
    }
  }
  headGeo.setAttribute("color", new BufferAttribute(colors, 3));
  headGeo.computeVertexNormals();
  geometries.push(headGeo);

  const headMesh = new Mesh(headGeo, flutedMat);
  headMesh.renderOrder = ORDER_HARDWARE;
  spinGroup.add(headMesh);

  // Slender graduated drill shaft extending behind cutting head.
  const shaftR = radius * 0.52;
  const shaftGeo = new CylinderGeometry(shaftR, shaftR, shaftLen, 12);
  shaftGeo.translate(0, -headLen - shaftLen * 0.5, 0);
  geometries.push(shaftGeo);
  const shaftMesh = new Mesh(shaftGeo, steelMat);
  shaftMesh.renderOrder = ORDER_HARDWARE;
  spinGroup.add(shaftMesh);

  // 5 mm depth calibration bands along the shaft.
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

export interface SimpleToolRig {
  group: Group;
  geometries: BufferGeometry[];
}

/** Slender surgical K-wire / Nitinol guidewire along +Y (y = 0 trocar tip -> y = -length tail). */
export function buildGuidePin(
  radius: number,
  length: number,
  steelMat: MeshStandardMaterial,
): SimpleToolRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  const tipLen = radius * 4.5;

  const tipGeo = new ConeGeometry(radius, tipLen, 3);
  tipGeo.translate(0, -tipLen * 0.5, 0);
  geometries.push(tipGeo);
  const tip = new Mesh(tipGeo, steelMat);
  tip.renderOrder = ORDER_HARDWARE;

  const shaftGeo = new CylinderGeometry(radius, radius, length, 10);
  shaftGeo.translate(0, -tipLen - length * 0.5, 0);
  geometries.push(shaftGeo);
  const shaft = new Mesh(shaftGeo, steelMat);
  shaft.renderOrder = ORDER_HARDWARE;

  group.add(tip, shaft);
  return { group, geometries };
}

export interface ArthroscopeRig {
  group: Group;
  lightCone: Mesh;
  geometries: BufferGeometry[];
}

/**
 * Rigid 4 mm beveled 30-degree arthroscope pointing along -Z (distal lens at z = 0, shaft back along +Z)
 * with a soft vertex-faded volumetric cyan-white illumination cone extending toward -Z.
 */
export function buildArthroscope(
  scale: number,
  steelMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
  lightMat: MeshStandardMaterial,
): ArthroscopeRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];

  const tubeR = scale * 0.042;
  const shaftLen = scale * 1.45;

  // Main rigid telescope cannula.
  const shaftGeo = new CylinderGeometry(tubeR, tubeR * 1.04, shaftLen, 12);
  shaftGeo.rotateX(Math.PI / 2);
  shaftGeo.translate(0, 0, shaftLen * 0.5);
  geometries.push(shaftGeo);
  const shaft = new Mesh(shaftGeo, steelMat);
  shaft.renderOrder = ORDER_HARDWARE;

  // Beveled 30-degree optical lens ring at distal tip (z = 0).
  const tipGeo = new CylinderGeometry(tubeR * 0.86, tubeR * 1.02, tubeR * 1.6, 12);
  tipGeo.rotateX(Math.PI / 2 + 0.35);
  geometries.push(tipGeo);
  const tip = new Mesh(tipGeo, darkMat);
  tip.renderOrder = ORDER_HARDWARE;

  // Camera coupler & fiber-optic light post near proximal end.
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

  // Soft vertex-faded volumetric light cone radiating forward along -Z.
  const coneLen = scale * 0.82;
  const coneR = scale * 0.34;
  const coneGeo = new ConeGeometry(coneR, coneLen, 14, 2, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, -coneLen * 0.5);
  const cPos = coneGeo.getAttribute("position") as BufferAttribute;
  const cCol = new Float32Array(cPos.count * 3);
  for (let i = 0; i < cPos.count; i++) {
    const z = cPos.getZ(i);
    // 1.0 near lens (z = 0), fading smoothly to 0.08 at far rim (z = -coneLen).
    const near = 1 - Math.min(1, Math.max(0, -z / coneLen));
    const fade = 0.08 + 0.92 * near * near;
    cCol[i * 3] = fade;
    cCol[i * 3 + 1] = fade;
    cCol[i * 3 + 2] = fade;
  }
  coneGeo.setAttribute("color", new BufferAttribute(cCol, 3));
  geometries.push(coneGeo);
  const lightCone = new Mesh(coneGeo, lightMat);
  lightCone.renderOrder = ORDER_VEIL;

  group.add(shaft, tip, collar, post, lightCone);
  return { group, lightCone, geometries };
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
 * Closed-loop hamstring tendon stripper: slender rod along -Y + beveled circular cutting ring at origin
 * that encircles and glides smoothly proximally up the donor tendon.
 */
export function buildTendonStripper(
  scale: number,
  steelMat: MeshStandardMaterial,
  darkMat: MeshStandardMaterial,
): SimpleToolRig {
  const group = new Group();
  const geometries: BufferGeometry[] = [];

  const ringR = scale * 0.105;
  const ringTube = scale * 0.024;
  const ringGeo = new TorusGeometry(ringR, ringTube, 8, 18);
  ringGeo.rotateX(Math.PI / 2);
  geometries.push(ringGeo);
  const ring = new Mesh(ringGeo, steelMat);
  ring.renderOrder = ORDER_HARDWARE;

  // Slender offset rod extending distally (-Y) toward the pes anserinus skin incision.
  const rodLen = scale * 1.35;
  const rodGeo = new CylinderGeometry(scale * 0.024, scale * 0.032, rodLen, 12);
  rodGeo.translate(ringR, -rodLen * 0.5, 0);
  geometries.push(rodGeo);
  const rod = new Mesh(rodGeo, steelMat);
  rod.renderOrder = ORDER_HARDWARE;

  const collarGeo = new CylinderGeometry(scale * 0.048, scale * 0.042, scale * 0.14, 12);
  collarGeo.translate(ringR, -rodLen * 0.65, 0);
  geometries.push(collarGeo);
  const collar = new Mesh(collarGeo, darkMat);
  collar.renderOrder = ORDER_HARDWARE;

  group.add(ring, rod, collar);
  return { group, geometries };
}
