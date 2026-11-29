// Procedural lumbar disc herniation, microdiscectomy, and coupled flexion illustration (D-028, D-037).
// Grounded in Fennell et al. (1996) & Alexander et al. (2007) posterior nuclear migration in flexion,
// Adams & Dolan (2012) annulus-driven posterolateral fissuring, Truumees et al. (2016) lumbar microdiscectomy,
// Nagel et al. (2014) in vivo lumbar kinematics, and Fardon et al. (2014) disc nomenclature 2.0.
// Conus medullaris tapers at L1-L2 into the thecal sac and cauda equina; a posterolateral L3-L4 extrusion
// impinges the traversing L4 nerve root while sparing the exiting L3 root; microdiscectomy retracts the
// root medially and removes only the extruded fragment, leaving the cushioning disc intact.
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
  /** True during the adjacent bulging-discs step so the canal stays continuous while L4-L5/L5-S1 stand out. */
  bulgeFocus?: boolean;
}
/** Matches SHOT_SECONDS (4 s) so wall-clock playback and timeline scrubbing share one natural tempo. */
export const LUMBAR_SECONDS = 4.0;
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
  /** 0..1 posterior-left migration of the inner L3-L4 nucleus pulposus gel under flexion load (Fennell 1996). */
  nuclearShift: number;
  /** 0..1 strain/fissuring of the posterolateral L3-L4 annulus wall before and during extrusion. */
  annularStrain: number;
  /** 0..1 reversible elastic posterior shift inside intact/adjacent discs during flexion (returns to 0 upright). */
  intactShift: number;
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

/** Calm settled herniation frame held across adjacent lumbar steps so the neural canal never vanishes. */
export function lumbarSettledFrame(): LumbarFrame {
  return {
    emergence: 1,
    removal: 0,
    fragmentOpacity: 1,
    bend: 0,
    nuclearShift: 0.58,
    annularStrain: 0.65,
    intactShift: 0,
    compression: 0.92,
    irritation: 0.72,
    retraction: 0,
    corridor: 0,
    retractorIn: 0,
    rongeurIn: 0,
    jawOpen: 0,
  };
}

export function lumbarFrame(motion: LumbarMotion, progress: number): LumbarFrame {
  const t = clamp01(progress);
  if (motion === "herniate") {
    // 4-beat biomechanical herniation story (Fennell 1996, Adams & Dolan 2012, Nagel 2014):
    // 0.00-0.34 forward flexion & anterior disc wedging drives the inner nucleus gel posteriorly (-Z)
    // 0.28-0.48 peak flexion strains & opens the posterolateral annular wall; gel turns pressurized coral-red
    // 0.40-0.74 focal lobule extrudes into the lateral recess, bowing & inflaming the traversing L4 nerve root
    // 0.72-0.98 spine returns upright to neutral while the extruded fragment stays trapped outside the disc!
    const flexFactor = bell(t, 0.02, 0.34, 0.58, 0.96);
    const bend = 0.108 * flexFactor;
    const shiftUp = range(t, 0.04, 0.42);
    const shiftRecoil = range(t, 0.72, 0.96);
    const nuclearShift = shiftUp * (1 - 0.42 * shiftRecoil);
    const annularStrain = range(t, 0.24, 0.50) * (1 - 0.32 * shiftRecoil);
    const emergence = range(t, 0.38, 0.74);
    const fragmentOpacity = range(t, 0.36, 0.54);
    const compression = range(t, 0.46, 0.76);
    const irritation = range(t, 0.50, 0.80);
    return {
      emergence,
      removal: 0,
      fragmentOpacity,
      bend,
      nuclearShift,
      annularStrain,
      intactShift: flexFactor,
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
    // 0.32-0.82 fragment extracted posterolaterally (-Z, +X) as nerve decompresses -> 0.82-1.00 clean resolution.
    const corridor = bell(t, 0.0, 0.14, 0.78, 0.95);
    const retractorIn = bell(t, 0.02, 0.20, 0.66, 0.86);
    const retraction = bell(t, 0.08, 0.25, 0.62, 0.80);
    const removal = range(t, 0.32, 0.82);
    const rongeurIn = t < 0.32 ? range(t, 0.12, 0.28) : 1 - removal;
    const jawOpen = t < 0.26 ? 1 : 1 - range(t, 0.26, 0.33);
    const fragmentOpacity = 1 - range(t, 0.72, 0.94);
    const compression = 1 - range(t, 0.22, 0.56);
    const irritation = 1 - range(t, 0.42, 0.88);
    // As the extruded fragment is removed, the remaining intradiscal gel relaxes calmly back to center.
    const nuclearShift = 0.58 * (1 - removal);
    const annularStrain = 0.65 * (1 - 0.8 * removal);
    return {
      emergence: 1,
      removal,
      fragmentOpacity,
      bend: 0,
      nuclearShift,
      annularStrain,
      intactShift: 0,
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
    // Pre-op flexion drives nuclear pressure further posteriorly against the trapped extrusion;
    // post-op flexion shows the remaining central gel shifting slightly posteriorly and returning cleanly!
    nuclearShift: hasFragment ? 0.58 + 0.38 * bendPulse : 0.42 * bendPulse,
    annularStrain: hasFragment ? 0.65 + 0.35 * bendPulse : 0.12 * bendPulse,
    intactShift: bendPulse,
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
  const shaftLen = scale * 1.55;
  const shaft = new Mesh(new CylinderGeometry(scale * 0.026, scale * 0.036, shaftLen, 12), material);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, scale * 0.02, shaftLen * 0.5 + scale * 0.22);
  shaft.renderOrder = 10;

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
const NUCLEUS_CALM = new Color("#4ea8de");
const NUCLEUS_EMISSIVE_CALM = new Color("#2874ad");
const NUCLEUS_STRESSED = new Color("#ee4334");
const NUCLEUS_EMISSIVE_STRESSED = new Color("#b82016");
const ANNULUS_CALM = new Color("#91a0b6");
const ANNULUS_STRAINED = new Color("#cf6252");
const BULGE_REST = new Color("#e29a58");
const BULGE_FOCUS = new Color("#f2a641");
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

  // 3. Bilateral context nerve roots (exiting L3 left/right spared, traversing L4 right, L5 left/right).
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
  const contextNerveMaterial = new MeshStandardMaterial({
    color: "#edd186",
    emissive: "#b98a32",
    emissiveIntensity: 0.22,
    roughness: 0.42,
    transparent: true,
    depthWrite: false,
  });
  const contextRootCurves = [
    makeRootCurve(1, 1, 2, -0.001),
    makeRootCurve(-1, 1, 2, -0.001),
    makeRootCurve(-1, 1, 3, 0.002),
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

  // 4. Hero Target: Left Traversing L4 Nerve Root (`LUMBAR_NERVE`), descending behind L3-L4 posterolateral disc.
  const l4Canal = canalCenters[3];
  const l2Canal = canalCenters[1];
  const targetNerveCurve = new CatmullRomCurve3([
    new Vector3(l2Canal.x + sacRadius * 0.48, l2Canal.y - 0.002, l2Canal.z + 0.001),
    new Vector3(posterior.x + size.x * 0.06, center.y + size.y * 0.62, posterior.z - size.z * 0.24),
    new Vector3(posterior.x + size.x * 0.11, center.y - size.y * 0.05, posterior.z - size.z * 0.23),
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

  const nerveAnchorRest = targetNerveCurve.getPointAt(0.72);
  const nerveAnchorNow = nerveAnchorRest.clone();

  // 5. Intradiscal L3-L4 Anatomy (visible through the frosted-glass L3-L4 disc shell in stageScene.ts):
  //    concentric annulus fibrosus lamellae + hydrated gel nucleus pulposus that visibly migrates posteriorly
  //    during forward flexion, turns coral-red at the tear, and feeds the extruded fragment!
  const l3DiscGroup = new Group();
  l3DiscGroup.name = "l3-intradiscal";
  l3DiscGroup.matrixAutoUpdate = false;
  root.add(l3DiscGroup);

  const annulusMaterial = new MeshStandardMaterial({
    color: ANNULUS_CALM.clone(),
    emissive: "#60708a",
    emissiveIntensity: 0.24,
    roughness: 0.50,
    transparent: true,
    depthWrite: false,
  });
  const annulusRings: Mesh[] = [];
  for (const factor of [0.34, 0.42, 0.49] as const) {
    const ringGeo = new TorusGeometry(size.z * factor, size.y * 0.075, 8, 32);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new Mesh(ringGeo, annulusMaterial);
    ring.position.copy(center);
    ring.scale.set(size.x / Math.max(size.z, 1e-4), 1, 0.96);
    ring.renderOrder = 5;
    annulusRings.push(ring);
    l3DiscGroup.add(ring);
  }

  const nucleusMaterial = new MeshStandardMaterial({
    color: NUCLEUS_CALM.clone(),
    emissive: NUCLEUS_EMISSIVE_CALM.clone(),
    emissiveIntensity: 0.42,
    roughness: 0.26,
    metalness: 0.05,
    transparent: true,
    depthWrite: false,
  });
  const nucleusGel = new Mesh(new SphereGeometry(1, 24, 16), nucleusMaterial);
  nucleusGel.name = "nucleus-pulposus";
  nucleusGel.renderOrder = 6;
  l3DiscGroup.add(nucleusGel);

  // Subtle internal bridge/channel connecting the migrating nucleus gel to the posterolateral tear during extrusion.
  const neckMaterial = new MeshStandardMaterial({
    color: "#e64838",
    emissive: "#a81d14",
    emissiveIntensity: 0.48,
    roughness: 0.34,
    transparent: true,
    depthWrite: false,
  });
  const extrusionNeck = new Mesh(new SphereGeometry(1, 16, 12), neckMaterial);
  extrusionNeck.name = "annular-channel";
  extrusionNeck.renderOrder = 7;
  l3DiscGroup.add(extrusionNeck);

  // 6. Mild diffuse posterior bulging collars on L4-L5 & L5-S1 (Fardon et al. 2014: broad >25% arc, intact wall).
  const bulgeMaterial = new MeshStandardMaterial({
    color: BULGE_REST.clone(),
    emissive: "#b85c24",
    emissiveIntensity: 0.34,
    roughness: 0.44,
    transparent: true,
    depthWrite: false,
  });
  const bulgeItems: { holder: Group; mesh: Mesh; level: number; aspectX: number }[] = [];
  for (const level of [3, 4] as const) {
    const b = discs[level];
    const bc = b.getCenter(new Vector3());
    const bs = b.getSize(new Vector3());
    const holder = new Group();
    holder.matrixAutoUpdate = false;
    const torus = new TorusGeometry(bs.z * 0.48, bs.y * 0.22, 10, 28, Math.PI * 0.84);
    torus.rotateZ(Math.PI * 0.08);
    torus.rotateX(-Math.PI / 2);
    const mesh = new Mesh(torus, bulgeMaterial);
    mesh.position.copy(bc);
    const aspectX = bs.x / Math.max(bs.z, 1e-4);
    mesh.scale.set(aspectX, 0.9, 1.04);
    mesh.renderOrder = 7;
    holder.add(mesh);
    root.add(holder);
    bulgeItems.push({ holder, mesh, level, aspectX });
  }

  // 7. L3-L4 Posterolateral Annular Fissure Patch (recessed seat flush on the posterolateral disc wall).
  const tearMaterial = new MeshStandardMaterial({
    color: "#8f2020",
    emissive: "#6b1514",
    emissiveIntensity: 0.42,
    roughness: 0.55,
    transparent: true,
    depthWrite: false,
  });
  const tearRim = new Mesh(new SphereGeometry(refScale * 0.11, 16, 12), tearMaterial);
  tearRim.name = "annular-tear";
  tearRim.position.set(posterior.x, posterior.y, posterior.z + size.z * 0.04);
  tearRim.scale.set(1.05, 0.72, 0.32);
  tearRim.renderOrder = 7;
  l3DiscGroup.add(tearRim);

  // 8. Sculpted Extruded Disc Fragment (`LUMBAR_FRAGMENT`, direct child of `root` for world-space extraction & tests)
  //    + Soft Impingement Contact Halo.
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
  contactHalo.position.set(posterior.x + size.x * 0.08, posterior.y, posterior.z - size.z * 0.21);
  contactHalo.renderOrder = 8;
  l3DiscGroup.add(contactHalo);

  // 9. Minimally Invasive Microdiscectomy Instruments (visible ONLY during `remove`).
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

  // Reusable per-frame level-blending helper: smoothly maps rest-space vertices across L1..L5 flexion matrices.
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
        const alpha = (levelY[i] - y) / span;
        TMP_A.copy(rest).applyMatrix4(mats[i]);
        TMP_B.copy(rest).applyMatrix4(mats[i + 1]);
        out.copy(TMP_A).lerp(TMP_B, alpha);
        return;
      }
    }
    out.copy(rest);
  };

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
  let lastBulgeFocus = false;
  const fragRestPos = new Vector3();

  return {
    root,
    pose(frame: LumbarFrame, motion: LumbarMotion, opacity: number, options?: LumbarPoseOptions) {
      lastMotion = motion;
      const bulgeFocus = options?.bulgeFocus === true;
      lastBulgeFocus = bulgeFocus;
      const mats = options?.levelMatrices;
      const timeSec = options?.timeSec ?? 0;
      const l3Mat = mats?.[2] ?? IDENT;
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);

      // Move all intradiscal L3-L4 anatomy cleanly with the flexed L3-L4 disc matrix!
      l3DiscGroup.matrix.copy(l3Mat);
      l3DiscGroup.matrixWorldNeedsUpdate = true;

      // 1. Intradiscal L3-L4 Concentric Annulus Rings + Migrating Nucleus Pulposus Gel Core.
      const strain = clamp01(frame.annularStrain);
      annulusMaterial.color.copy(ANNULUS_CALM).lerp(ANNULUS_STRAINED, strain * 0.65);
      annulusMaterial.opacity = (bulgeFocus ? 0.16 : 0.28) * opacity;
      for (const ring of annulusRings) ring.visible = opacity > 0.01;

      const shift = clamp01(frame.nuclearShift);
      // Forward flexion compresses anterior height and drives the inner gel posteriorly-laterally toward the tear!
      nucleusGel.position.set(
        center.x + size.x * 0.16 * shift,
        center.y,
        center.z - size.z * 0.26 * shift,
      );
      const massLoss = 1 - 0.18 * frame.emergence * frame.fragmentOpacity;
      const flexSquash = 1 - 0.16 * Math.min(1, frame.bend / 0.105);
      nucleusGel.scale.set(
        size.x * 0.25 * massLoss,
        size.y * 0.34 * flexSquash * massLoss,
        size.z * (0.24 + 0.07 * shift) * massLoss,
      );
      // Calm hydrated cyan-blue shifts toward pressurized coral-red as it breaches the posterolateral wall!
      const gelStress = clamp01(strain * 0.85 + frame.emergence * frame.fragmentOpacity * 0.25);
      nucleusMaterial.color.copy(NUCLEUS_CALM).lerp(NUCLEUS_STRESSED, gelStress);
      nucleusMaterial.emissive.copy(NUCLEUS_EMISSIVE_CALM).lerp(NUCLEUS_EMISSIVE_STRESSED, gelStress);
      nucleusMaterial.opacity = (bulgeFocus ? 0.36 : 0.66) * opacity;
      nucleusGel.visible = opacity > 0.01;

      // Translucent radial channel bridging the displaced inner gel to the posterolateral tear during extrusion.
      const bridgeStrength = clamp01(strain * 0.7 + frame.emergence * 0.5) * (1 - 0.85 * frame.removal);
      extrusionNeck.position.set(
        (nucleusGel.position.x + posterior.x) * 0.5,
        center.y,
        (nucleusGel.position.z + posterior.z) * 0.5,
      );
      extrusionNeck.scale.set(size.x * 0.10, size.y * 0.22, size.z * (0.14 + 0.10 * frame.emergence));
      neckMaterial.opacity = (bulgeFocus ? 0.22 : 0.52) * bridgeStrength * opacity;
      extrusionNeck.visible = neckMaterial.opacity > 0.01;

      // 2. Extruded Disc Fragment (`LUMBAR_FRAGMENT`) — follows l3Mat whenever spine flexes (`herniate` or `bend-with-fragment`).
      const bendPush = motion === "bend-with-fragment" ? frame.bend * 1.15 : 0;
      const extractDist = refScale * 1.05 * frame.removal;
      fragRestPos.set(
        posterior.x + size.x * 0.05 * frame.emergence + rongeurDir.x * extractDist,
        posterior.y + size.y * 0.04 * frame.emergence + rongeurDir.y * extractDist,
        posterior.z + size.z * (0.08 - (0.27 + bendPush * 0.65) * frame.emergence) + rongeurDir.z * extractDist,
      );
      if (mats && (motion === "herniate" || motion === "bend-with-fragment")) {
        fragment.position.copy(fragRestPos).applyMatrix4(l3Mat);
      } else {
        fragment.position.copy(fragRestPos);
      }
      const grow = 0.28 + frame.emergence * 0.72;
      fragment.scale.set(refScale * 0.19, refScale * 0.16, refScale * 0.22).multiplyScalar(grow);
      fragmentMaterial.opacity = frame.fragmentOpacity * (bulgeFocus ? 0.72 : 1) * opacity;
      fragment.visible = fragmentMaterial.opacity > 0.01;

      // 3. Recessed Annular Fissure Patch at posterolateral L3-L4 margin.
      const tearOpen = 0.65 + 0.40 * strain;
      tearRim.scale.set(1.05 * tearOpen, 0.72 * tearOpen, 0.32);
      const tearBase = motion === "bend" ? 0.14 : motion === "remove" ? 0.52 * (1 - 0.7 * frame.removal) : 0.52 * strain;
      tearMaterial.opacity = tearBase * (bulgeFocus ? 0.6 : 1) * opacity;
      tearRim.visible = tearMaterial.opacity > 0.01;

      // 4. Soft Contact Halo pulsing at the L3-L4 nerve impingement site.
      const haloStrength = clamp01(frame.compression) * frame.fragmentOpacity * (bulgeFocus ? 0.45 : 1);
      const haloScale = (0.88 + 0.24 * pulse) * (0.65 + 0.35 * clamp01(frame.compression));
      contactHalo.scale.setScalar(haloScale);
      haloMaterial.opacity = 0.30 * haloStrength * opacity * (0.7 + 0.3 * pulse);
      contactHalo.visible = haloMaterial.opacity > 0.01;

      // 5. Deform translucent thecal sac (localized anterior-left indentation + smooth lumbar flexion).
      const sacIndent = clamp01(frame.compression) * size.z * 0.095;
      updateTube(sacTube, mats, (u, out) => {
        const hit = gauss(u, 0.50, 0.075);
        out.set(-sacIndent * 0.45 * hit, 0, -sacIndent * 0.75 * hit);
      });
      sacMaterial.opacity = 0.27 * opacity;
      thecalSac.visible = opacity > 0.01;

      // 6. Flex cauda equina strands & bilateral context roots smoothly along L1-S1.
      for (const ct of caudaTubes) updateTube(ct, mats);
      caudaMaterial.opacity = 0.56 * opacity;
      for (const cm of caudaMeshes) cm.visible = opacity > 0.01;

      for (const nt of contextNerveTubes) updateTube(nt, mats);
      contextNerveMaterial.opacity = 0.78 * opacity;
      for (const nm of contextNerveMeshes) nm.visible = opacity > 0.01;

      // 7. Diffuse bulging collars on L4-L5 & L5-S1: tilt with flexed discs, expand subtly under load & highlight on Step 2!
      const bulgeSwell = 1.04 + 0.09 * clamp01(frame.intactShift) + (bulgeFocus ? 0.08 + 0.03 * pulse : 0);
      bulgeMaterial.color.copy(BULGE_REST).lerp(BULGE_FOCUS, bulgeFocus ? 0.85 : 0);
      bulgeMaterial.emissiveIntensity = bulgeFocus ? 0.45 + 0.25 * pulse : 0.32;
      bulgeMaterial.opacity = (bulgeFocus ? 0.48 : 0.25) * opacity;
      for (const bi of bulgeItems) {
        bi.holder.matrix.copy(mats?.[bi.level] ?? IDENT);
        bi.holder.matrixWorldNeedsUpdate = true;
        bi.mesh.scale.set(bi.aspectX, 0.9, bulgeSwell);
        bi.mesh.visible = opacity > 0.01;
      }

      // 8. Hero Target: Left Traversing L4 Nerve Root — deflection + medial retraction + radiculopathy glow!
      const compMag = frame.compression * size.z * 0.16;
      const retractMag = frame.retraction * size.x * 0.21;
      const irr = clamp01(frame.irritation) * (bulgeFocus ? 0.55 : 1);
      const waveHead = (timeSec * 0.75) % 1;
      updateTube(
        targetNerveTube,
        mats,
        (u, out) => {
          const pinch = gauss(u, 0.48, 0.13);
          const sweep = gauss(u, 0.46, 0.18);
          out.set(
            compMag * 0.72 * pinch - retractMag * sweep,
            0,
            -compMag * 1.25 * pinch - retractMag * 0.25 * sweep,
          );
        },
        (u, out) => {
          const localPinch = gauss(u, 0.48, 0.16);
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

      transformBySpine(nerveAnchorRest, nerveAnchorRest.y, mats, nerveAnchorNow);

      // 9. Choreographed Microdiscectomy Instruments (only during `remove`).
      const showTools = motion === "remove" && !bulgeFocus && opacity > 0.01;
      corridorMaterial.opacity = 0.20 * frame.corridor * opacity;
      corridorGroup.visible = showTools && corridorMaterial.opacity > 0.005;

      const toolOpacity = Math.max(frame.retractorIn, frame.rongeurIn) * opacity;
      titaniumMaterial.opacity = toolOpacity;
      darkTitaniumMaterial.opacity = toolOpacity;

      retractorHolder.visible = showTools && frame.retractorIn > 0.01;
      if (retractorHolder.visible) {
        const backoff = (1 - frame.retractorIn) * refScale * 0.95;
        retractorHolder.position.set(
          posterior.x + size.x * 0.12 - retractMag * 0.85,
          posterior.y - size.y * 0.08,
          posterior.z - size.z * 0.25,
        ).addScaledVector(retractorDir, backoff);
      }

      rongeurHolder.visible = showTools && frame.rongeurIn > 0.01;
      if (rongeurHolder.visible) {
        if (frame.removal > 0) {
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
      if (!root.visible || lastBulgeFocus) return null;
      if (id === LUMBAR_FRAGMENT && fragment.visible && fragmentMaterial.opacity > 0.22) {
        return fragment.getWorldPosition(new Vector3());
      }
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
        annulusMaterial,
        nucleusMaterial,
        neckMaterial,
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
