// Procedural lumbar disc herniation, microdiscectomy, and coupled flexion illustration (D-028, D-037).
// Grounded in Truumees et al. (2016) lumbar microdiscectomy, Nagel et al. (2014) in vivo lumbar kinematics,
// and Fardon et al. (2014) disc nomenclature 2.0: conus medullaris tapers at L1-L2 into the thecal sac and
// cauda equina; a posterolateral L3-L4 extrusion impinges the traversing L4 nerve root while sparing the
// exiting L3 root; microdiscectomy retracts the root medially and removes only the extruded fragment.
import {
  BufferAttribute,
  BufferGeometry,
  Box3,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";

export type LumbarMotion = "herniate" | "remove" | "bend-with-fragment" | "bend";
export interface LumbarPlayback { motion: LumbarMotion; key: string; progress: number | null }
export interface LumbarPoseOptions {
  /** Per-level (L1-L2 .. L5-S1) world flexion matrices computed by StageScene.poseLumbar. */
  levelMatrices?: readonly Matrix4[];
  /** Elapsed clock in seconds for subtle physiological radiculopathy pulse when compressed. */
  timeSec?: number;
}
export const LUMBAR_SECONDS = 3.8;
export const LUMBAR_FRAGMENT = "disc-fragment";
export const LUMBAR_NERVE = "schematic-nerve";
export const lumbarLevels = ["first", "second", "third", "fourth", "fifth"] as const;
/** Physiological caudal-weighted sagittal flexion share across L1-L2 .. L5-S1 (mean = 1.0, Pearcy 1984 / Nagel 2014). */
export const LUMBAR_FLEX_WEIGHTS = [0.78, 0.88, 0.96, 1.12, 1.26] as const;
export const lumbarVertebra = (level: number) => `${lumbarLevels[level]}_lumbar_vertebra`;
export const lumbarDisc = (level: number) => `intervertebral_disk_of_${lumbarVertebra(level)}`;
export const herniatedDisc = lumbarDisc(2);

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const range = (t: number, a: number, b: number) => smooth((t - a) / Math.max(1e-5, b - a));
const gauss = (u: number, center: number, width: number) => {
  const d = (u - center) / width;
  return Math.exp(-(d * d));
};
const bell = (t: number, a: number, peakA: number, peakB: number, b: number) => {
  if (t <= a || t >= b) return 0;
  if (t < peakA) return range(t, a, peakA);
  if (t <= peakB) return 1;
  return 1 - range(t, peakB, b);
};

export interface LumbarFrame {
  emergence: number;
  removal: number;
  fragmentOpacity: number;
  bend: number;
  /** 0..1 mechanical impingement of the traversing L4 nerve root by the L3-L4 fragment. */
  compression: number;
  /** 0..1 localized irritation/radiculopathy glow on the traversing L4 nerve root. */
  irritation: number;
  /** 0..1 gentle medial sweep of the L4 nerve root by the nerve root retractor. */
  retraction: number;
  /** 0..1 visibility of the minimally invasive tubular corridor & instruments. */
  corridor: number;
  /** 0..1 insertion depth of the nerve root retractor blade. */
  retractorIn: number;
  /** 0..1 insertion depth of the pituitary rongeur along the extraction corridor. */
  rongeurIn: number;
  /** 0..1 jaw opening of the pituitary rongeur (1 open, 0 clamped onto fragment). */
  jawOpen: number;
}

export function lumbarFrame(motion: LumbarMotion, progress: number): LumbarFrame {
  const t = clamp01(progress);
  const eased = smooth(t);
  if (motion === "herniate") {
    const compression = range(t, 0.25, 0.92);
    const irritation = range(t, 0.35, 1.0);
    return {
      emergence: eased,
      removal: 0,
      fragmentOpacity: eased,
      bend: 0,
      compression,
      irritation,
      retraction: 0,
      corridor: 0,
      retractorIn: 0,
      rongeurIn: 0,
      jawOpen: 0,
    };
  }
  if (motion === "remove") {
    // 4-beat microdiscectomy choreography (Truumees et al. 2016):
    // 0.00-0.25 corridor & retractor sweep L4 root medially -> 0.14-0.32 rongeur opens & grips fragment ->
    // 0.32-0.78 fragment extracted posterolaterally (-Z, +X) as nerve decompresses -> 0.78-1.00 clean resolution.
    const corridor = bell(t, 0.0, 0.14, 0.78, 0.95);
    const retractorIn = bell(t, 0.02, 0.20, 0.66, 0.86);
    const retraction = bell(t, 0.08, 0.25, 0.62, 0.80);
    const removal = range(t, 0.32, 0.82);
    const rongeurIn = t < 0.32 ? range(t, 0.12, 0.28) : 1 - removal;
    const jawOpen = t < 0.26 ? 1 : 1 - range(t, 0.26, 0.33);
    const fragmentOpacity = 1 - range(t, 0.72, 0.94);
    const compression = 1 - range(t, 0.22, 0.56);
    const irritation = 1 - range(t, 0.42, 0.88);
    return {
      emergence: 1,
      removal,
      fragmentOpacity,
      bend: 0,
      compression,
      irritation,
      retraction,
      corridor,
      retractorIn,
      rongeurIn,
      jawOpen,
    };
  }
  const hasFragment = motion === "bend-with-fragment";
  const bendPulse = t === 1 ? 0 : Math.sin(Math.PI * t) ** 2;
  const bend = 0.095 * bendPulse;
  return {
    emergence: 1,
    removal: hasFragment ? 0 : 1,
    fragmentOpacity: hasFragment ? 1 : 0,
    bend,
    // Pre-op flexion drives nuclear pressure posteriorly against the traversing L4 root; post-op stays clear.
    compression: hasFragment ? 1 + 0.28 * bendPulse : 0,
    irritation: hasFragment ? 0.85 + 0.15 * bendPulse : 0,
    retraction: 0,
    corridor: 0,
    retractorIn: 0,
    rongeurIn: 0,
    jawOpen: 0,
  };
}

export function lumbarRotation(pivot: Vector3, radians: number): Matrix4 {
  return new Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(new Matrix4().makeRotationX(radians))
    .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

/** Synthesizes anatomically scaled L1-L2..L5-S1 disc boxes around the L3-L4 box when called standalone (tests). */
function resolveDiscBoxes(l3Box: Box3, levelBoxes?: readonly (Box3 | null)[]): Box3[] {
  const s = l3Box.getSize(new Vector3());
  // Lordotic offsets from body.manifest.json relative to L3-L4 disc (in multiples of disc height / depth).
  const dy = Math.max(s.y * 1.85, 0.031);
  const dz = s.z;
  const offsets: readonly [number, number, number][] = [
    [0, 2.05 * dy, 0.15 * dz],
    [0, 1.05 * dy, 0.12 * dz],
    [0, 0, 0],
    [0, -1.0 * dy, -0.14 * dz],
    [0, -2.0 * dy, -0.44 * dz],
  ];
  return offsets.map(([ox, oy, oz], i) => {
    const given = levelBoxes?.[i];
    if (given && !given.isEmpty()) return given.clone();
    const min = l3Box.min.clone().add(new Vector3(ox, oy, oz));
    const max = l3Box.max.clone().add(new Vector3(ox, oy, oz));
    return new Box3(min, max);
  });
}

/** Smooth organic radius profile for a procedural tube built around a CatmullRomCurve3. */
interface DeformableTube {
  geometry: BufferGeometry;
  restPos: Float32Array;
  ringU: Float32Array;
  ringY: Float32Array;
  radialSegments: number;
  tubularSegments: number;
  colors?: Float32Array;
}

function buildDeformableTube(
  curve: CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusAt: (u: number) => number,
  withVertexColors = false,
): DeformableTube {
  const points = curve.getSpacedPoints(tubularSegments);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const vertCount = (tubularSegments + 1) * (radialSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const ringU = new Float32Array(tubularSegments + 1);
  const ringY = new Float32Array(tubularSegments + 1);
  const v = new Vector3();
  const n = new Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    ringU[i] = u;
    const p = points[i];
    ringY[i] = p.y;
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = radiusAt(u);
    for (let j = 0; j <= radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(theta), cos = -Math.cos(theta);
      n.set(
        cos * N.x + sin * B.x,
        cos * N.y + sin * B.y,
        cos * N.z + sin * B.z,
      ).normalize();
      v.copy(p).addScaledVector(n, r);
      const idx = (i * (radialSegments + 1) + j) * 3;
      positions[idx] = v.x;
      positions[idx + 1] = v.y;
      positions[idx + 2] = v.z;
      normals[idx] = n.x;
      normals[idx + 1] = n.y;
      normals[idx + 2] = n.z;
    }
  }

  const indices: number[] = [];
  for (let i = 1; i <= tubularSegments; i++) {
    for (let j = 1; j <= radialSegments; j++) {
      const a = (radialSegments + 1) * (i - 1) + (j - 1);
      const b = (radialSegments + 1) * i + (j - 1);
      const c = (radialSegments + 1) * i + j;
      const d = (radialSegments + 1) * (i - 1) + j;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));

  let colors: Float32Array | undefined;
  if (withVertexColors) {
    colors = new Float32Array(vertCount * 3);
    colors.fill(1);
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
  }

  return {
    geometry,
    restPos: new Float32Array(positions),
    ringU,
    ringY,
    radialSegments,
    tubularSegments,
    colors,
  };
}

/** Organic sculpted herniated nucleus pulposus lobule (narrower neck at tear, rounded extruded dome). */
function buildFragmentGeometry(): SphereGeometry {
  const g = new SphereGeometry(1, 28, 18);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // z < 0 is posterior dome protruding into canal; z > 0 tapers into annular tear neck.
    const neck = z > 0.1 ? 1 - 0.34 * ((z - 0.1) / 0.9) ** 1.4 : 1 + 0.12 * Math.max(0, -z);
    const organic = 1 + 0.08 * Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.7);
    const lobeY = y * (0.86 + 0.14 * Math.cos(x * 2.2)) + 0.07 * z;
    pos.setXYZ(i, x * neck * organic + 0.08 * (1 - z * z), lobeY * neck * organic, z * organic);
  }
  g.computeVertexNormals();
  return g;
}

/** Builds a brushed surgical-steel nerve root retractor (slender shaft + flat curved ribbon spatula). */
function buildRetractor(scale: number, material: MeshStandardMaterial): Group {
  const g = new Group();
  g.name = "nerve-retractor";
  // Local +Z points back along approach vector toward surgeon; blunt spatula sits at origin.
  const shaftLen = scale * 1.55;
  const shaft = new Mesh(new CylinderGeometry(scale * 0.026, scale * 0.036, shaftLen, 12), material);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, scale * 0.02, shaftLen * 0.5 + scale * 0.22);
  shaft.renderOrder = 10;

  // Angled neck tapering into a blunt ribbon blade that cradles the nerve root medially.
  const bladeCurve = new CatmullRomCurve3([
    new Vector3(0, scale * 0.02, scale * 0.24),
    new Vector3(-scale * 0.015, scale * 0.005, scale * 0.08),
    new Vector3(-scale * 0.065, 0, -scale * 0.04),
  ]);
  const blade = new Mesh(new TubeGeometry(bladeCurve, 14, scale * 0.032, 8, false), material);
  blade.scale.set(0.42, 1.45, 1);
  blade.renderOrder = 10;

  const tip = new Mesh(new SphereGeometry(scale * 0.032, 10, 8), material);
  tip.scale.set(0.45, 1.4, 0.85);
  tip.position.set(-scale * 0.065, 0, -scale * 0.04);
  tip.renderOrder = 10;

  g.add(shaft, blade, tip);
  return g;
}

/** Builds a pituitary rongeur micro-forceps with slender shaft and articulated cupped biting jaws. */
function buildRongeur(scale: number, material: MeshStandardMaterial, darkMaterial: MeshStandardMaterial) {
  const g = new Group();
  g.name = "pituitary-rongeur";
  const shaftLen = scale * 1.65;
  const shaft = new Mesh(new CylinderGeometry(scale * 0.032, scale * 0.044, shaftLen, 14), material);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, 0, shaftLen * 0.5 + scale * 0.26);
  shaft.renderOrder = 10;

  const collar = new Mesh(new CylinderGeometry(scale * 0.052, scale * 0.046, scale * 0.14, 14), darkMaterial);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0, scale * 0.34);
  collar.renderOrder = 10;

  const hinge = new Mesh(new CylinderGeometry(scale * 0.048, scale * 0.048, scale * 0.075, 10), darkMaterial);
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, 0, scale * 0.25);
  hinge.renderOrder = 10;

  const makeJaw = (sign: 1 | -1) => {
    const pivot = new Group();
    pivot.position.set(0, sign * scale * 0.018, scale * 0.25);
    const arm = new Mesh(new CylinderGeometry(scale * 0.022, scale * 0.030, scale * 0.22, 10), material);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(0, sign * scale * 0.012, -scale * 0.11);
    arm.renderOrder = 10;
    const cup = new Mesh(new SphereGeometry(scale * 0.062, 14, 10), darkMaterial);
    cup.scale.set(0.95, 0.55, 1.45);
    cup.position.set(0, sign * scale * 0.008, -scale * 0.22);
    cup.renderOrder = 10;
    pivot.add(arm, cup);
    return pivot;
  };

  const upperJaw = makeJaw(1);
  const lowerJaw = makeJaw(-1);
  g.add(shaft, collar, hinge, upperJaw, lowerJaw);
  return { group: g, upperJaw, lowerJaw };
}

const HEALTHY_NERVE = new Color("#f2d583");
const INFLAMED_NERVE = new Color("#ff3b22");
const PULSE_NERVE = new Color("#ff7644");
const TMP_COLOR = new Color();
const TMP_V = new Vector3();
const TMP_A = new Vector3();
const TMP_B = new Vector3();
const IDENT = new Matrix4();

export function lumbarIllustration(box: Box3, levelBoxes?: readonly (Box3 | null)[]) {
  const root = new Group();
  root.name = "lumbar-motion";
  root.matrixAutoUpdate = false;

  const discs = resolveDiscBoxes(box, levelBoxes);
  const l3Box = discs[2];
  const center = l3Box.getCenter(new Vector3());
  const size = l3Box.getSize(new Vector3());
  const refScale = Math.max(size.x, 0.042);

  // Posterior-left L3-L4 herniation origin (+X = patient's left, -Z = posterior, facing camera [0.8, 0.1, -0.6]).
  const posterior = new Vector3(center.x + size.x * 0.19, center.y, l3Box.min.z);
  const levelY = discs.map((b) => b.getCenter(new Vector3()).y);

  // Lordotic spinal canal centerline anchored to real posterior disc walls (z ≈ disc.min.z - 11 mm).
  const canalCenters = discs.map((b) => {
    const c = b.getCenter(new Vector3());
    const d = b.getSize(new Vector3());
    return new Vector3(c.x, c.y, b.min.z - Math.max(d.z * 0.30, 0.011));
  });
  const topCanal = canalCenters[0].clone().add(new Vector3(0, 0.036, 0.002));
  const botCanal = canalCenters[4].clone().add(new Vector3(0, -0.034, -0.011));
  const canalCurve = new CatmullRomCurve3([topCanal, ...canalCenters, botCanal]);

  // 1. Semi-translucent Dural / Thecal Sac (conus taper at L1-L2, sacral cul-de-sac below L5-S1).
  const sacRadius = refScale * 0.175;
  const sacTube = buildDeformableTube(canalCurve, 36, 14, (u) => {
    const conus = u < 0.14 ? 0.62 + 0.38 * smooth(u / 0.14) : 1;
    const sacral = u > 0.84 ? 1 - 0.58 * smooth((u - 0.84) / 0.16) : 1;
    return sacRadius * conus * sacral;
  });
  const sacMaterial = new MeshStandardMaterial({
    color: "#dce5f2",
    emissive: "#6f86a6",
    emissiveIntensity: 0.22,
    roughness: 0.34,
    metalness: 0.04,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const thecalSac = new Mesh(sacTube.geometry, sacMaterial);
  thecalSac.name = "thecal-sac";
  thecalSac.renderOrder = 6;
  root.add(thecalSac);

  // 2. Cauda Equina rootlet strands descending inside the translucent thecal sac (5 silky filaments).
  const caudaTubes: DeformableTube[] = [];
  const caudaMaterial = new MeshStandardMaterial({
    color: "#f2d892",
    emissive: "#c6993d",
    emissiveIntensity: 0.25,
    roughness: 0.44,
    transparent: true,
    depthWrite: false,
  });
  const caudaMeshes: Mesh[] = [];
  for (let s = 0; s < 5; s++) {
    const angle0 = (s / 5) * Math.PI * 2;
    const offsetR = sacRadius * (s === 0 ? 0.18 : 0.46);
    const pts = canalCurve.getSpacedPoints(12).map((p, idx) => {
      const f = idx / 12;
      const a = angle0 + f * 0.55;
      const taper = f > 0.85 ? 1 - 0.55 * ((f - 0.85) / 0.15) : 1;
      return new Vector3(p.x + Math.cos(a) * offsetR * taper, p.y, p.z + Math.sin(a) * offsetR * 0.7 * taper);
    });
    const tube = buildDeformableTube(new CatmullRomCurve3(pts), 22, 6, () => refScale * 0.018);
    const mesh = new Mesh(tube.geometry, caudaMaterial);
    mesh.renderOrder = 7;
    caudaTubes.push(tube);
    caudaMeshes.push(mesh);
    root.add(mesh);
  }

  // 3. Helper to build exiting/traversing nerve roots anchored to disc levels (with dorsal root ganglion swell).
  const makeRootCurve = (side: 1 | -1, startIdx: number, exitIdx: number, lateralBias = 0) => {
    const cStart = canalCenters[Math.max(0, startIdx)];
    const cMid = canalCenters[Math.min(4, exitIdx - 1 >= 0 ? exitIdx - 1 : exitIdx)];
    const cExit = canalCenters[Math.min(4, exitIdx)];
    return new CatmullRomCurve3([
      new Vector3(cStart.x + side * sacRadius * 0.45, cStart.y + 0.012, cStart.z + 0.001),
      new Vector3(cMid.x + side * (sacRadius * 0.85 + lateralBias), cMid.y + 0.002, cMid.z + 0.003),
      new Vector3(cExit.x + side * refScale * 0.34, cExit.y + 0.007, cExit.z + 0.004),
      new Vector3(cExit.x + side * refScale * 0.68, cExit.y - 0.014, cExit.z + 0.008),
    ]);
  };

  // Context bilateral nerve roots (exiting L3 left/right, traversing L4 right, L5 left/right).
  const contextNerveMaterial = new MeshStandardMaterial({
    color: "#edd186",
    emissive: "#b98a32",
    emissiveIntensity: 0.22,
    roughness: 0.42,
    transparent: true,
    depthWrite: false,
  });
  const contextRootCurves = [
    // Left & Right exiting L3 roots (exit above L3-L4 disc under L3 pedicle — spared by posterolateral L3-L4 herniation)
    makeRootCurve(1, 1, 2, -0.001),
    makeRootCurve(-1, 1, 2, -0.001),
    // Right traversing L4 root (symmetric healthy counterpart to the impinged left L4 root)
    makeRootCurve(-1, 1, 3, 0.002),
    // Left & Right L5 roots
    makeRootCurve(1, 2, 4, 0.001),
    makeRootCurve(-1, 2, 4, 0.001),
  ];
  const contextNerveTubes: DeformableTube[] = [];
  const contextNerveMeshes: Mesh[] = [];
  for (const curve of contextRootCurves) {
    const tube = buildDeformableTube(curve, 18, 7, (u) => {
      const drg = gauss(u, 0.68, 0.11);
      return refScale * (0.036 + 0.018 * drg) * (1 - 0.18 * u);
    });
    const mesh = new Mesh(tube.geometry, contextNerveMaterial);
    mesh.renderOrder = 7;
    contextNerveTubes.push(tube);
    contextNerveMeshes.push(mesh);
    root.add(mesh);
  }

  // 4. Hero Target: Left Traversing L4 Nerve Root (`LUMBAR_NERVE`), descending right behind L3-L4 posterolateral disc.
  const l4Canal = canalCenters[3];
  const l2Canal = canalCenters[1];
  const targetNerveCurve = new CatmullRomCurve3([
    new Vector3(l2Canal.x + sacRadius * 0.48, l2Canal.y - 0.002, l2Canal.z + 0.001),
    new Vector3(posterior.x + size.x * 0.06, center.y + size.y * 0.62, posterior.z - size.z * 0.24),
    new Vector3(posterior.x + size.x * 0.11, center.y - size.y * 0.05, posterior.z - size.z * 0.23), // impingement site
    new Vector3(l4Canal.x + refScale * 0.28, l4Canal.y + 0.010, l4Canal.z + 0.001),
    new Vector3(l4Canal.x + refScale * 0.64, l4Canal.y - 0.014, l4Canal.z + 0.007),
  ]);
  const targetNerveTube = buildDeformableTube(
    targetNerveCurve,
    32,
    12,
    (u) => {
      const drg = gauss(u, 0.78, 0.09);
      return refScale * (0.044 + 0.020 * drg) * (1 - 0.14 * u);
    },
    true,
  );
  const targetNerveMaterial = new MeshStandardMaterial({
    color: "#ffffff",
    vertexColors: true,
    emissive: "#d0842a",
    emissiveIntensity: 0.36,
    roughness: 0.38,
    metalness: 0.02,
    transparent: true,
    depthWrite: false,
  });
  const targetNerve = new Mesh(targetNerveTube.geometry, targetNerveMaterial);
  targetNerve.name = LUMBAR_NERVE;
  targetNerve.renderOrder = 8;
  root.add(targetNerve);

  // Anchor point on the traversing L4 nerve root (lower portion clear of fragment label).
  const nerveAnchorRest = targetNerveCurve.getPointAt(0.72);
  const nerveAnchorNow = nerveAnchorRest.clone();

  // 5. Mild diffuse posterior bulging halos for L4-L5 and L5-S1 (Fardon et al. 2014: broad >25% arc).
  const bulgeMaterial = new MeshStandardMaterial({
    color: "#e69a5c",
    emissive: "#b85c24",
    emissiveIntensity: 0.34,
    roughness: 0.45,
    transparent: true,
    depthWrite: false,
  });
  const bulgeMeshes: { mesh: Mesh; level: number; basePos: Vector3 }[] = [];
  for (const level of [3, 4] as const) {
    const b = discs[level];
    const bc = b.getCenter(new Vector3());
    const bs = b.getSize(new Vector3());
    // Partial torus hugging the posterior ~140° arc of the disc (-Z posterior in body.glb).
    const torus = new TorusGeometry(bs.z * 0.48, bs.y * 0.22, 10, 24, Math.PI * 0.78);
    torus.rotateZ(Math.PI * 0.11);
    torus.rotateX(-Math.PI / 2);
    const mesh = new Mesh(torus, bulgeMaterial);
    const basePos = new Vector3(bc.x, bc.y, bc.z);
    mesh.position.copy(basePos);
    mesh.scale.set(bs.x / Math.max(bs.z, 1e-4), 0.9, 1.04);
    mesh.renderOrder = 7;
    bulgeMeshes.push({ mesh, level, basePos });
    root.add(mesh);
  }

  // 6. L3-L4 Posterolateral Annular Fissure Patch (soft recessed seat flush on the disc wall, not a hollow donut).
  const tearMaterial = new MeshStandardMaterial({
    color: "#962826",
    emissive: "#6b1514",
    emissiveIntensity: 0.35,
    roughness: 0.55,
    transparent: true,
    depthWrite: false,
  });
  const tearRim = new Mesh(new SphereGeometry(refScale * 0.11, 16, 12), tearMaterial);
  tearRim.name = "annular-tear";
  tearRim.position.set(posterior.x, posterior.y, posterior.z + size.z * 0.04);
  tearRim.scale.set(1.05, 0.72, 0.32);
  tearRim.renderOrder = 7;
  root.add(tearRim);

  // 7. Sculpted Extruded Disc Fragment (`LUMBAR_FRAGMENT`) + Soft Impingement Contact Halo.
  const fragmentGeometry = buildFragmentGeometry();
  const fragmentMaterial = new MeshStandardMaterial({
    color: "#ee3f32",
    emissive: "#b51d13",
    emissiveIntensity: 0.62,
    roughness: 0.30,
    metalness: 0.04,
    transparent: true,
    depthWrite: false,
  });
  const fragment = new Mesh(fragmentGeometry, fragmentMaterial);
  fragment.name = LUMBAR_FRAGMENT;
  fragment.renderOrder = 9;
  root.add(fragment);

  const haloMaterial = new MeshStandardMaterial({
    color: "#ff5c38",
    emissive: "#ff3318",
    emissiveIntensity: 0.9,
    roughness: 0.5,
    transparent: true,
    depthWrite: false,
  });
  const contactHalo = new Mesh(new SphereGeometry(refScale * 0.16, 16, 12), haloMaterial);
  contactHalo.name = "impingement-halo";
  contactHalo.renderOrder = 8;
  root.add(contactHalo);

  // 8. Minimally Invasive Microdiscectomy Instruments (visible ONLY during `remove`).
  // Bright brushed surgical steel tuned for Lilac Air (matching implantMeshes.ts).
  const titaniumMaterial = new MeshStandardMaterial({
    color: "#d8e4f4",
    emissive: "#6a80a3",
    emissiveIntensity: 0.38,
    metalness: 0.56,
    roughness: 0.26,
    transparent: true,
    depthWrite: false,
  });
  const darkTitaniumMaterial = new MeshStandardMaterial({
    color: "#a7b9d4",
    emissive: "#495d7d",
    emissiveIntensity: 0.30,
    metalness: 0.64,
    roughness: 0.28,
    transparent: true,
    depthWrite: false,
  });
  const corridorMaterial = new MeshStandardMaterial({
    color: "#dce8f8",
    emissive: "#9ab6dc",
    emissiveIntensity: 0.28,
    roughness: 0.25,
    metalness: 0.08,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

  // Distinct posterior-left approach angles so retractor and rongeur read cleanly instead of parallel chopsticks.
  const rongeurDir = new Vector3(0.62, 0.06, -0.78).normalize();
  const retractorDir = new Vector3(0.36, -0.24, -0.90).normalize();
  const rongeurQuat = new Matrix4().lookAt(
    posterior.clone().addScaledVector(rongeurDir, 0.1),
    posterior,
    new Vector3(0, 1, 0),
  );
  const retractorQuat = new Matrix4().lookAt(
    posterior.clone().addScaledVector(retractorDir, 0.1),
    posterior,
    new Vector3(0, 1, 0),
  );

  const corridorTube = new Mesh(
    new CylinderGeometry(refScale * 0.27, refScale * 0.22, refScale * 1.15, 22, 1, true),
    corridorMaterial,
  );
  corridorTube.rotation.x = Math.PI / 2;
  corridorTube.position.set(0, 0, refScale * 0.85);
  corridorTube.renderOrder = 9;
  const corridorGroup = new Group();
  corridorGroup.name = "microdiscectomy-corridor";
  corridorGroup.position.copy(posterior);
  corridorGroup.quaternion.setFromRotationMatrix(rongeurQuat);
  corridorGroup.add(corridorTube);
  root.add(corridorGroup);

  const retractor = buildRetractor(refScale, titaniumMaterial);
  const retractorHolder = new Group();
  retractorHolder.quaternion.setFromRotationMatrix(retractorQuat);
  retractorHolder.add(retractor);
  root.add(retractorHolder);

  const rongeur = buildRongeur(refScale, titaniumMaterial, darkTitaniumMaterial);
  const rongeurHolder = new Group();
  rongeurHolder.quaternion.setFromRotationMatrix(rongeurQuat);
  rongeurHolder.add(rongeur.group);
  root.add(rongeurHolder);

  // Reusable per-frame level-blending helper: smoothly maps any rest-space vertex y across L1..L5 flexion matrices.
  const transformBySpine = (rest: Vector3, y: number, mats: readonly Matrix4[] | undefined, out: Vector3) => {
    if (!mats || mats.length < 5) {
      out.copy(rest);
      return;
    }
    if (y >= levelY[0]) {
      out.copy(rest).applyMatrix4(mats[0]);
      return;
    }
    if (y <= levelY[4]) {
      // Below L5-S1 disc blends into stationary sacrum.
      const s = clamp01((y - (levelY[4] - 0.03)) / 0.03);
      if (s <= 0) {
        out.copy(rest);
        return;
      }
      TMP_A.copy(rest).applyMatrix4(mats[4]);
      out.copy(rest).lerp(TMP_A, s);
      return;
    }
    for (let i = 0; i < 4; i++) {
      if (y <= levelY[i] && y >= levelY[i + 1]) {
        const span = Math.max(1e-5, levelY[i] - levelY[i + 1]);
        const alpha = (levelY[i] - y) / span; // 0 at upper level i, 1 at lower level i+1
        TMP_A.copy(rest).applyMatrix4(mats[i]);
        TMP_B.copy(rest).applyMatrix4(mats[i + 1]);
        out.copy(TMP_A).lerp(TMP_B, alpha);
        return;
      }
    }
    out.copy(rest);
  };

  /** Applies smooth lumbar flexion (plus optional localized offset per ring) to a deformable tube with zero allocations. */
  const updateTube = (
    tube: DeformableTube,
    mats: readonly Matrix4[] | undefined,
    ringOffset?: (u: number, out: Vector3) => void,
    ringColor?: (u: number, out: Color) => void,
  ) => {
    const posAttr = tube.geometry.getAttribute("position") as BufferAttribute;
    const colAttr = tube.colors ? (tube.geometry.getAttribute("color") as BufferAttribute) : null;
    const cols = tube.radialSegments + 1;
    const off = TMP_V;

    for (let i = 0; i <= tube.tubularSegments; i++) {
      const u = tube.ringU[i];
      const ry = tube.ringY[i];
      if (ringOffset) ringOffset(u, off);
      else off.set(0, 0, 0);

      if (ringColor && tube.colors) ringColor(u, TMP_COLOR);

      for (let j = 0; j <= tube.radialSegments; j++) {
        const vIdx = i * cols + j;
        const k = vIdx * 3;
        TMP_A.set(tube.restPos[k] + off.x, tube.restPos[k + 1] + off.y, tube.restPos[k + 2] + off.z);
        transformBySpine(TMP_A, ry, mats, TMP_B);
        posAttr.setXYZ(vIdx, TMP_B.x, TMP_B.y, TMP_B.z);
        if (tube.colors) {
          tube.colors[k] = TMP_COLOR.r;
          tube.colors[k + 1] = TMP_COLOR.g;
          tube.colors[k + 2] = TMP_COLOR.b;
        }
      }
    }
    posAttr.needsUpdate = true;
    if (colAttr) colAttr.needsUpdate = true;
  };

  let lastMotion: LumbarMotion = "herniate";
  const l3RestMat = new Matrix4();
  const fragRestPos = new Vector3();

  return {
    root,
    pose(frame: LumbarFrame, motion: LumbarMotion, opacity: number, options?: LumbarPoseOptions) {
      lastMotion = motion;
      const mats = options?.levelMatrices;
      const timeSec = options?.timeSec ?? 0;
      const l3Mat = mats?.[2] ?? IDENT;
      l3RestMat.copy(l3Mat);

      // 1. Update extruded fragment position & plump 3D lobule scale (strictly along rongeurDir during extraction).
      const bendPush = motion === "bend-with-fragment" ? frame.bend * 1.15 : 0;
      const extractDist = refScale * 1.05 * frame.removal;
      fragRestPos.set(
        posterior.x + size.x * 0.05 * frame.emergence + rongeurDir.x * extractDist,
        posterior.y + size.y * 0.04 * frame.emergence + rongeurDir.y * extractDist,
        posterior.z + size.z * (0.08 - (0.27 + bendPush * 0.65) * frame.emergence) + rongeurDir.z * extractDist,
      );
      if (mats && motion === "bend-with-fragment") {
        fragment.position.copy(fragRestPos).applyMatrix4(l3Mat);
      } else {
        fragment.position.copy(fragRestPos);
      }
      const grow = 0.34 + frame.emergence * 0.66;
      // Plump rounded nucleus extrusion (~8.5 x 7.2 x 9.8 mm) rather than a flat disc pancake.
      fragment.scale.set(refScale * 0.19, refScale * 0.16, refScale * 0.22).multiplyScalar(grow);
      fragmentMaterial.opacity = frame.fragmentOpacity * opacity;
      fragment.visible = fragmentMaterial.opacity > 0.01;

      // 2. Recessed annular fissure patch tracks L3-L4 disc margin and softens after decompression.
      TMP_A.set(posterior.x, posterior.y, posterior.z + size.z * 0.04);
      if (mats) TMP_A.applyMatrix4(l3Mat);
      tearRim.position.copy(TMP_A);
      const tearOpen = 0.72 + 0.32 * frame.emergence * (1 - 0.35 * frame.removal);
      tearRim.scale.set(1.05 * tearOpen, 0.72 * tearOpen, 0.32);
      const tearBase = motion === "bend" ? 0.14 : motion === "remove" ? 0.52 * (1 - 0.7 * frame.removal) : 0.45 * frame.emergence;
      tearMaterial.opacity = tearBase * opacity;
      tearRim.visible = tearMaterial.opacity > 0.01;

      // 3. Soft contact halo pulses at the L3-L4 impingement point while compressed.
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
      const haloStrength = clamp01(frame.compression) * frame.fragmentOpacity;
      TMP_A.set(posterior.x + size.x * 0.08, posterior.y, posterior.z - size.z * 0.21);
      if (mats) TMP_A.applyMatrix4(l3Mat);
      contactHalo.position.copy(TMP_A);
      const haloScale = (0.88 + 0.24 * pulse) * (0.65 + 0.35 * clamp01(frame.compression));
      contactHalo.scale.setScalar(haloScale);
      haloMaterial.opacity = 0.30 * haloStrength * opacity * (0.7 + 0.3 * pulse);
      contactHalo.visible = haloMaterial.opacity > 0.01;

      // 4. Deform translucent thecal sac (slight indentation at L3-L4 + smooth lumbar flexion).
      const sacIndent = clamp01(frame.compression) * size.z * 0.095;
      updateTube(sacTube, mats, (u, out) => {
        const hit = gauss(u, 0.50, 0.075);
        out.set(-sacIndent * 0.45 * hit, 0, -sacIndent * 0.75 * hit);
      });
      sacMaterial.opacity = 0.27 * opacity;
      thecalSac.visible = opacity > 0.01;

      // 5. Flex cauda equina strands & bilateral context roots smoothly along L1-S1.
      for (const ct of caudaTubes) updateTube(ct, mats);
      caudaMaterial.opacity = 0.56 * opacity;
      for (const cm of caudaMeshes) cm.visible = opacity > 0.01;

      for (const nt of contextNerveTubes) updateTube(nt, mats);
      contextNerveMaterial.opacity = 0.78 * opacity;
      for (const nm of contextNerveMeshes) nm.visible = opacity > 0.01;

      // 6. Mild diffuse bulging halos on L4-L5 & L5-S1 track their own flexed levels.
      for (const bm of bulgeMeshes) {
        const m = mats?.[bm.level];
        if (m) bm.mesh.position.copy(bm.basePos).applyMatrix4(m);
        else bm.mesh.position.copy(bm.basePos);
        bm.mesh.visible = opacity > 0.01;
      }
      bulgeMaterial.opacity = 0.24 * opacity;

      // 7. Hero Target: Left Traversing L4 Nerve Root — physical deflection + medial retraction + radiculopathy glow!
      const compMag = frame.compression * size.z * 0.16;
      const retractMag = frame.retraction * size.x * 0.21;
      const irr = clamp01(frame.irritation);
      const waveHead = (timeSec * 0.75) % 1;
      updateTube(
        targetNerveTube,
        mats,
        (u, out) => {
          // Gaussian deflection centered on the L3-L4 lateral recess impingement point (u ≈ 0.48).
          const pinch = gauss(u, 0.48, 0.13);
          // Smooth medial retraction centered slightly broader around the surgical window.
          const sweep = gauss(u, 0.46, 0.18);
          out.set(
            compMag * 0.72 * pinch - retractMag * sweep,
            0,
            -compMag * 1.25 * pinch - retractMag * 0.25 * sweep,
          );
        },
        (u, out) => {
          const localPinch = gauss(u, 0.48, 0.16);
          // Traveling distal radiculopathy pulse from the impingement zone (u >= 0.45) down the exiting L4 root.
          const distal = u >= 0.44 ? gauss(u, 0.44 + waveHead * 0.56, 0.085) * (1 - 0.35 * (u - 0.44)) : 0;
          const hot = clamp01(irr * (localPinch * 0.95 + distal * 0.55));
          out.copy(HEALTHY_NERVE).lerp(INFLAMED_NERVE, hot);
          if (irr > 0.05 && distal > 0.1) out.lerp(PULSE_NERVE, irr * distal * 0.35);
        },
      );
      targetNerveMaterial.emissive.copy(HEALTHY_NERVE).lerp(INFLAMED_NERVE, irr * 0.75);
      targetNerveMaterial.emissiveIntensity = 0.26 + 0.42 * irr * (0.8 + 0.2 * pulse);
      targetNerveMaterial.opacity = 0.94 * opacity;
      targetNerve.visible = opacity > 0.01;

      // Keep nerve anchor aligned with flexed L4 nerve root.
      transformBySpine(nerveAnchorRest, nerveAnchorRest.y, mats, nerveAnchorNow);

      // 8. Choreographed Microdiscectomy Instruments (only during `remove`).
      const showTools = motion === "remove" && opacity > 0.01;
      corridorMaterial.opacity = 0.20 * frame.corridor * opacity;
      corridorGroup.visible = showTools && corridorMaterial.opacity > 0.005;

      const toolOpacity = Math.max(frame.retractorIn, frame.rongeurIn) * opacity;
      titaniumMaterial.opacity = toolOpacity;
      darkTitaniumMaterial.opacity = toolOpacity;

      // Nerve root retractor enters slightly inferior-posterior and sweeps the traversing L4 root medially (-X).
      retractorHolder.visible = showTools && frame.retractorIn > 0.01;
      if (retractorHolder.visible) {
        const backoff = (1 - frame.retractorIn) * refScale * 0.95;
        retractorHolder.position.set(
          posterior.x + size.x * 0.12 - retractMag * 0.85,
          posterior.y - size.y * 0.08,
          posterior.z - size.z * 0.25,
        ).addScaledVector(retractorDir, backoff);
      }

      // Pituitary rongeur approaches the fragment with open jaws, closes on it, and pulls it straight out along rongeurDir.
      rongeurHolder.visible = showTools && frame.rongeurIn > 0.01;
      if (rongeurHolder.visible) {
        if (frame.removal > 0) {
          // Clamped onto fragment: jaws stay 100% locked onto the fragment center along extraction!
          rongeurHolder.position.copy(fragment.position).addScaledVector(rongeurDir, refScale * 0.02);
        } else {
          const backoff = (1 - frame.rongeurIn) * refScale * 1.05;
          rongeurHolder.position.copy(fragRestPos).addScaledVector(rongeurDir, refScale * 0.02 + backoff);
        }
        const angle = 0.36 * frame.jawOpen;
        rongeur.upperJaw.rotation.x = angle;
        rongeur.lowerJaw.rotation.x = -angle;
      }
    },

    anchor(id: string): Vector3 | null {
      if (!root.visible) return null;
      if (id === LUMBAR_FRAGMENT && fragment.visible && fragmentMaterial.opacity > 0.22) {
        return fragment.getWorldPosition(new Vector3());
      }
      // Keep the nerve pill off during the post-op bend so the clear decompressed canal reads without label clutter.
      if (id === LUMBAR_NERVE && lastMotion !== "bend" && targetNerve.visible && targetNerveMaterial.opacity > 0.22) {
        return root.localToWorld(nerveAnchorNow.clone());
      }
      return null;
    },

    dispose() {
      root.removeFromParent();
      const geos = new Set<BufferGeometry>();
      root.traverse((obj) => {
        if (obj instanceof Mesh) geos.add(obj.geometry);
      });
      for (const g of geos) g.dispose();
      for (const m of [
        sacMaterial,
        caudaMaterial,
        contextNerveMaterial,
        targetNerveMaterial,
        bulgeMaterial,
        tearMaterial,
        fragmentMaterial,
        haloMaterial,
        titaniumMaterial,
        darkTitaniumMaterial,
        corridorMaterial,
      ]) {
        m.dispose();
      }
    },
  };
}
