import { Box3, CatmullRomCurve3, Group, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry, TubeGeometry, Vector3 } from "three";

export type LumbarMotion = "herniate" | "remove" | "bend-with-fragment" | "bend";
export interface LumbarPlayback { motion: LumbarMotion; key: string; progress: number | null }
export const LUMBAR_SECONDS = 2.8;
export const LUMBAR_FRAGMENT = "disc-fragment";
export const LUMBAR_NERVE = "schematic-nerve";
export const lumbarLevels = ["first", "second", "third", "fourth", "fifth"] as const;
export const lumbarVertebra = (level: number) => `${lumbarLevels[level]}_lumbar_vertebra`;
export const lumbarDisc = (level: number) => `intervertebral_disk_of_${lumbarVertebra(level)}`;
export const herniatedDisc = lumbarDisc(2);

export function lumbarFrame(motion: LumbarMotion, progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  const eased = t * t * (3 - 2 * t);
  if (motion === "herniate") return { emergence: eased, removal: 0, fragmentOpacity: eased, bend: 0 };
  if (motion === "remove") return { emergence: 1, removal: eased, fragmentOpacity: 1 - Math.max(0, (eased - 0.72) / 0.28), bend: 0 };
  const hasFragment = motion === "bend-with-fragment";
  return { emergence: 1, removal: hasFragment ? 0 : 1, fragmentOpacity: hasFragment ? 1 : 0, bend: t === 1 ? 0 : 0.09 * Math.sin(Math.PI * t) ** 2 };
}

export function lumbarRotation(pivot: Vector3, radians: number): Matrix4 {
  return new Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(new Matrix4().makeRotationX(radians))
    .multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

export function lumbarIllustration(box: Box3) {
  const root = new Group();
  root.name = "lumbar-motion";
  root.matrixAutoUpdate = false;
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const fragmentGeometry = new SphereGeometry(1, 20, 12);
  const vertices = fragmentGeometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const taper = 0.77 + 0.23 * z;
    vertices.setXYZ(i, x * taper + 0.15 * (1 - z * z), y * (0.84 + 0.16 * x) + 0.11 * z, z);
  }
  fragmentGeometry.computeVertexNormals();
  const fragmentMaterial = new MeshStandardMaterial({
    color: "#ff5143", emissive: "#b82617", emissiveIntensity: 0.65,
    roughness: 0.56, transparent: true, depthWrite: false,
  });
  const fragment = new Mesh(fragmentGeometry, fragmentMaterial);
  fragment.name = LUMBAR_FRAGMENT;
  const posterior = new Vector3(center.x + size.x * 0.19, center.y, box.min.z);
  const nervePoint = (x: number, y: number, z: number) =>
    new Vector3(posterior.x + size.x * x, center.y + size.y * y, posterior.z + size.z * z);
  const path = new CatmullRomCurve3([
    nervePoint(0.07, 3.2, -0.29), nervePoint(0.12, 0.7, -0.34),
    nervePoint(0.31, -1.0, -0.34), nervePoint(0.69, -2.3, -0.16),
  ]);
  const nerveGeometry = new TubeGeometry(path, 24, size.x * 0.044, 8, false);
  const nerveMaterial = new MeshStandardMaterial({
    color: "#ffc85c", emissive: "#d38528", emissiveIntensity: 0.5,
    transparent: true, depthWrite: false,
  });
  const nerve = new Mesh(nerveGeometry, nerveMaterial);
  nerve.name = LUMBAR_NERVE;
  const nerveAnchor = path.getPointAt(0.73);
  nerve.renderOrder = 7;
  fragment.renderOrder = 8;
  root.add(nerve, fragment);

  return {
    root,
    pose(frame: ReturnType<typeof lumbarFrame>, motion: LumbarMotion, opacity: number) {
      fragment.position.set(
        posterior.x + size.x * 0.65 * frame.removal,
        posterior.y + size.y * 2.1 * frame.removal,
        posterior.z + size.z * (0.13 - 0.29 * frame.emergence - 0.78 * frame.removal),
      );
      fragment.scale.set(size.x * 0.23, size.y * 0.24, size.z * 0.34).multiplyScalar(0.4 + frame.emergence * 0.6);
      fragmentMaterial.opacity = frame.fragmentOpacity * opacity;
      fragment.visible = fragmentMaterial.opacity > 0.01;
      nerveMaterial.opacity = 0.9 * opacity;
      nerve.visible = motion !== "bend" && opacity > 0.01;
    },
    anchor(id: string): Vector3 | null {
      if (!root.visible) return null;
      if (id === LUMBAR_FRAGMENT && fragmentMaterial.opacity > 0.22) return fragment.getWorldPosition(new Vector3());
      if (id === LUMBAR_NERVE && nerve.visible && nerveMaterial.opacity > 0.22) return root.localToWorld(nerveAnchor.clone());
      return null;
    },
    dispose() {
      root.removeFromParent();
      for (const mesh of [fragment, nerve]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
