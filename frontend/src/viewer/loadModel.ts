import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Part } from "../api/types";

export interface MeshEntry {
  mesh: THREE.Mesh;
  part: string | null;
  original: THREE.Material | THREE.Material[];
  // Clones, so the loaded originals stay untouched and can be put back on deselect.
  base: THREE.Material[];
  hover: THREE.Material[];
  focus: THREE.Material[];
}

export interface LoadedModel {
  url: string;
  scene: THREE.Group;
  entries: MeshEntry[];
  // Root object for each part name, for framing the camera on it.
  nodes: Map<string, THREE.Object3D>;
  ghost: THREE.MeshStandardMaterial;
  floorY: number;
}

const loader = new GLTFLoader();
const asArray = <T,>(m: T | T[]) => (Array.isArray(m) ? m : [m]);

function withEmissive(m: THREE.Material, intensity: number): THREE.Material {
  const c = m.clone();
  if (c instanceof THREE.MeshStandardMaterial) {
    // The part's own colour as glow keeps it recognisable; white would wash it out.
    c.emissive = c.vertexColors ? new THREE.Color("#ffffff") : c.color.clone();
    c.emissiveIntensity = intensity;
    c.userData.glow = intensity;
  }
  return c;
}

export async function loadModel(url: string, manifest: Part[]): Promise<LoadedModel> {
  const gltf = await loader.loadAsync(url);
  const scene = gltf.scene;
  // GLTFLoader sanitises node names; compare in the same form.
  const byName = new Map<string, string>();
  for (const p of manifest) {
    byName.set(p.name, p.name);
    byName.set(THREE.PropertyBinding.sanitizeNodeName(p.name), p.name);
  }
  const nodes = new Map<string, THREE.Object3D>();
  scene.traverse((o) => {
    const name = byName.get(o.name);
    if (name && !nodes.has(name)) nodes.set(name, o);
  });

  const entries: MeshEntry[] = [];
  scene.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const mesh = o as THREE.Mesh;
    let part: string | null = null;
    // Multi-primitive nodes load as a group of unnamed child meshes.
    for (let cur: THREE.Object3D | null = mesh; cur && !part; cur = cur.parent) part = byName.get(cur.name) ?? null;
    const originals = asArray(mesh.material);
    entries.push({
      mesh,
      part,
      original: mesh.material,
      base: originals.map((m) => withEmissive(m, 0)),
      hover: originals.map((m) => withEmissive(m, 0.12)),
      focus: originals.map((m) => withEmissive(m, 0.3)),
    });
  });

  const ghost = new THREE.MeshStandardMaterial({
    color: "#a9c3e6",
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    roughness: 0.6,
    metalness: 0,
  });
  const box = new THREE.Box3().setFromObject(scene);
  return { url, scene, entries, nodes, ghost, floorY: Number.isFinite(box.min.y) ? box.min.y : -1 };
}

export function disposeModel(m: LoadedModel) {
  const textures = new Set<THREE.Texture>();
  const disposeMat = (mat: THREE.Material) => {
    for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v);
    mat.dispose();
  };
  for (const e of m.entries) {
    e.mesh.geometry.dispose();
    asArray(e.original).forEach(disposeMat);
    [...e.base, ...e.hover, ...e.focus].forEach((x) => x.dispose());
  }
  m.ghost.dispose();
  textures.forEach((t) => t.dispose());
}
