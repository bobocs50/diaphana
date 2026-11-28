import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { jointSide } from "./motions";
import type { KneeSide } from "./AclLesson";

export async function openAclViewer(host: HTMLElement, side: KneeSide, url: string, modelScale: number, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Knee model unavailable");
  const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
  const materials = new Set<T.Material>();
  const geometries = new Set<T.BufferGeometry>();
  gltf.scene.traverse(part => {
    if (!(part instanceof T.Mesh)) return;
    geometries.add(part.geometry);
    for (const m of Array.isArray(part.material) ? part.material : [part.material]) materials.add(m);
  });
  const release = () => { materials.forEach(m => m.dispose()); geometries.forEach(g => g.dispose()); };
  if (signal.aborted) { release(); throw new Error("Closed"); }
  let renderer: T.WebGLRenderer;
  try { renderer = new T.WebGLRenderer({ antialias: true }); } catch (error) { release(); throw error; }
  renderer.localClippingEnabled = true;
  renderer.setClearColor(0xf2f2f6);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Rotatable knee showing the two ends of a torn ACL");
  host.append(canvas);
  const scene = new T.Scene(), fixed = new T.Group(), shin = new T.Group();
  scene.add(fixed, shin);
  fixed.scale.x = shin.scale.x = side === "right" ? -1 : 1;
  scene.add(new T.HemisphereLight(0xffffff, 0xb6b0b2, 2.1));
  const light = new T.DirectionalLight(0xfffaf2, 2.2);
  light.position.set(2, 3, 2); scene.add(light);
  const camera = new T.PerspectiveCamera(35, 1, .01, 15);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false; controls.minDistance = .4; controls.maxDistance = 4;
  const center = new T.Vector3();
  const render = () => renderer.render(scene, camera);
  const aclId = "anterior_cruciate_ligament";
  gltf.scene.traverse(part => {
    if (!(part instanceof T.Mesh)) return;
    const id = part.name;
    if (id === aclId) {
      part.geometry.computeBoundingBox();
      const box = new T.Box3().setFromObject(part);
      box.getCenter(center);
      const gap = (box.max.y - box.min.y) * .1;
      // Two clipping planes illustrate a complete rupture in the reference ligament (D-028).
      for (const upper of [true, false]) {
        const plane = upper ? new T.Plane(new T.Vector3(0, 1, 0), -(center.y + gap)) : new T.Plane(new T.Vector3(0, -1, 0), center.y - gap);
        const material = new T.MeshStandardMaterial({ color:0xdb3541, side:T.DoubleSide, clippingPlanes:[plane] });
        materials.add(material);
        const end = new T.Mesh(part.geometry, material);
        (upper ? fixed : shin).add(end);
      }
      return;
    }
    if (!["femur", "tibia", "fibula", "medial_meniscus", "lateral_meniscus"].includes(id)) return;
    const group = id.endsWith("meniscus") ? "meniscus" : "bone";
    const material = new T.MeshStandardMaterial({color: group === "bone" ? 0xdbd4c7 : 0x7794a2, transparent:true, opacity:group === "bone" ? .38 : .28, depthWrite:false});
    materials.add(material);
    const mesh = new T.Mesh(part.geometry, material);
    (jointSide(id, group) === "lower" ? shin : fixed).add(mesh);
  });
  center.x *= fixed.scale.x;
  const setChapter = (chapter: "tear" | "motion") => {
    const direction = chapter === "tear" ? new T.Vector3(.3 * fixed.scale.x, .12, 1) : new T.Vector3(-1,.09,.12);
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(direction.normalize(), chapter === "tear" ? 1.3 : 1.8);
    controls.update(); render();
  };
  const resize = new ResizeObserver(() => {
    const {width, height} = host.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); render();
  });
  resize.observe(host);
  controls.addEventListener("change", render);
  setChapter("tear");
  return { setChapter, setSlide(metres: number) { shin.position.z = metres / modelScale; render(); },
    dispose() { resize.disconnect(); controls.dispose(); release(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); } };
}
