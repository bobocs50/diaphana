// The body of the stage. It opens as particles that fly in from a tall column and settle on the skin
// (frontend_references/17-19), then turns into the solid atlas body, which stays for the rest of the visit:
// it can be turned, zoomed and tapped. On a region the camera flies in, the body steps back, the detailed
// pack of that region takes its place and the marked structures glow. The fly-in and its opacity rules are
// the ones of web/src/body3d/focus.js (F13-to-3D lane), moved into the stage's own scene.
import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight,
  DoubleSide, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Points,
  Raycaster, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer, type Object3D,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { PackId, Region } from "./atlas";
import type { BodyPack } from "./bodyPack";
import { ASSEMBLE_SECONDS, DELAY_SHARE, bodyFlight, columnOf, dust, mulberry32, type Column } from "./particles";

/** How the doctor marked a structure: the problem itself, or a part worth pointing at (docs/CONTRACTS.md). */
export type MarkKind = "damaged" | "important";
export interface Picked { pack: PackId; id: string }

const FOV = 30;
const SEED = 20261128;
const DUST_POINTS = 900;
const FADE_SECONDS = 0.32; // reduced motion: a fade the length of a UI entrance, no flight
const SOLID_SECONDS = 1.1; // particles hand over to the solid body
const FLIGHT_SECONDS = 1.4; // camera moves take 900-1800 ms (docs/FRONTEND.md 4)
const BODY_TINT = new Color("#e6e0ff"); // white with a lilac tint
/** What stays of the particles once the body is solid: a faint shimmer on its skin, so it never reads as a flat model. */
const HALO = 0.36;
/** Seconds a burst of particles lasts when the view changes. */
const BURST_SECONDS = 1.3;
/** The idle sway: the body turns about 20 degrees to each side of where it faces, very slowly. */
const SWAY = 0.35;
/** Seconds for one full sway, there and back. */
const SWAY_SECONDS = 36;
/** Seconds of rest after a drag or a hover before the sway picks up again. */
const SWAY_REST = 1.5;

// 3D simplex noise by Ian McEwan and Stefan Gustavson (Ashima Arts, MIT licence), github.com/ashima/webgl-noise (R5).
const SNOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}`;

// position is where the point belongs (the target); aFrom is where it flies in from.
const VERT = /* glsl */ `
${SNOISE}
attribute vec3 aFrom;
attribute float aDelay;
attribute float aSeed;
uniform float uProgress;
uniform float uTime;
uniform float uSize;
uniform float uDrift;
uniform float uRefDepth;
uniform float uOpacity;
uniform vec3 uColor;
varying vec3 vColor;
varying float vAlpha;
// easeOutQuint is cubic-bezier(.22,1,.36,1)
float enter(float x) { float t = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - t, 5.0); }
void main() {
  vec3 to = position;
  float alpha = uOpacity;
  float size = uSize * mix(0.75, 1.25, aSeed);
#ifdef DUST
  vec3 p = to + 0.04 * vec3(snoise(to * 0.7 + uTime * 0.03), snoise(to * 0.7 + 31.0 + uTime * 0.03), 0.0) * uDrift;
  alpha *= mix(0.35, 1.0, aSeed);
#else
  float local = (uProgress - aDelay * ${DELAY_SHARE.toFixed(6)}) / ${(1 - DELAY_SHARE).toFixed(6)};
  float e = enter(local);
  vec3 p = mix(aFrom, to, e);
  // Nothing shows before a point leaves: frame one of the assemble is empty.
  alpha *= smoothstep(0.0, 0.18, local);
  // A slow idle drift of +-0.003 m; in flight the same noise loosens the cloud.
  vec3 q = to * 7.0 + uTime * 0.11;
  float sway = 0.003 + 0.05 * 4.0 * e * (1.0 - e);
  p += uDrift * sway * vec3(snoise(q), snoise(q + 17.0), snoise(q + 41.0));
#endif
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = -mv.z;
  // Alpha by depth: the side facing the camera is brighter than the far side.
  alpha *= mix(1.0, 0.42, smoothstep(-0.12, 0.16, depth - uRefDepth));
  gl_PointSize = size * clamp(uRefDepth / depth, 0.6, 2.4);
  vColor = uColor;
  vAlpha = alpha;
}`;

const FRAG = /* glsl */ `
uniform float uSoft;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  gl_FragColor = vec4(vColor, vAlpha * pow(1.0 - d, uSoft));
}`;

function pointsMaterial(dustLayer: boolean, u: { size: number; opacity: number; soft: number; color?: Color }): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: dustLayer ? { DUST: 1 } : {},
    uniforms: {
      uProgress: { value: 0 }, uTime: { value: 0 }, uDrift: { value: 1 }, uRefDepth: { value: 5 },
      uSize: { value: u.size }, uOpacity: { value: u.opacity }, uSoft: { value: u.soft },
      uColor: { value: u.color ?? new Color("#ffffff") },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // Additive light on the violet field. The points must add to the canvas alpha as well: colour without
    // alpha is not a valid premultiplied pixel, and some compositors (an embedded browser pane, a canvas
    // read back as an image) drop it, which left only part of the body visible.
    blending: AdditiveBlending,
  });
}

interface Layer { points: Points; material: ShaderMaterial; size: number; opacity: number; dust: boolean }
interface Pose { at: Vector3; look: Vector3 }
/** One mesh of a pack with what it looks like at rest. */
interface Piece { mesh: Mesh; material: MeshStandardMaterial; base: number; baseColor: Color; group: string; want: number }

export class StageScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.01, 60);
  private readonly controls: OrbitControls;
  private readonly observer: ResizeObserver;
  private readonly layers: Layer[] = [];
  private readonly pieces: Record<PackId, Map<string, Piece>> = { body: new Map(), knee: new Map() };
  private roots: Partial<Record<PackId, Object3D>> = {};
  private column: Column | null = null;
  private region: Region | null = null;
  private marks = new Map<string, MarkKind>();
  private hiddenGroups = new Set<string>();
  private only: Set<string> | null = null;
  private hover: Picked | null = null;
  private colors: Record<MarkKind | "hover", Color> = { damaged: new Color("#e23d2d"), important: new Color("#3b5bdb"), hover: new Color("#c9d2ff") };
  private formed = false;
  private progress = 0;
  private opacity = 1;
  private solid = 0;
  private home: Pose = { at: new Vector3(0, 0.86, 5), look: new Vector3(0, 0.86, 0) };
  private flight: { from: Pose; to: Pose; t: number } | null = null;
  private atHome = true;
  private reduced: boolean;
  private time = 0;
  private last = 0;
  private raf = 0;
  private disposed = false;
  private refDepth = 5;
  private shift = 0;
  private shiftGoal = 0;
  private down: { x: number; y: number; at: number } | null = null;
  private lastHover = 0;
  private held = false;
  /** Seconds since the body was last dragged or hovered. */
  private rested = SWAY_REST;
  private swayClock = 0;
  private swayAngle = 0;
  private burst = 0;
  private readonly fog = new Fog(0x7b6fd8, 4, 9);
  private ground!: Mesh;
  /** Called after every frame, so labels can follow their structures without going through React state. */
  onFrame: (() => void) | null = null;
  /** A tap on a structure, or on nothing. */
  onPick: ((picked: Picked | null) => void) | null = null;
  /** The structure under the pointer, or none. */
  onHover: ((picked: Picked | null) => void) | null = null;
  /** Frames drawn, so a page can measure the frame rate. */
  frames = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly host: HTMLElement, reducedMotion: boolean) {
    this.reduced = reducedMotion;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    // Depth from light: a soft sky, a key from the upper right, a cool fill from the left, a rim from behind.
    this.scene.add(new HemisphereLight(0xffffff, 0x5e52c4, 1.15));
    const key = new DirectionalLight(0xfff4ea, 1.7);
    key.position.set(1.6, 2.6, 2.4);
    const fill = new DirectionalLight(0xc9d2ff, 0.55);
    fill.position.set(-2.2, 0.8, 1.6);
    const rim = new DirectionalLight(0xdfe6ff, 1.5);
    rim.position.set(-1.2, 1.8, -2.6);
    this.scene.add(key, fill, rim);
    // Far things sink a little into the field's colour.
    this.scene.fog = this.fog;
    this.ground = this.makeGround();
    this.scene.add(this.ground);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.12;
    this.controls.maxDistance = 9;
    // The body can be turned from the first frame, the particle intro included.
    this.controls.addEventListener("start", () => { this.flight = null; this.atHome = false; this.held = true; });
    this.controls.addEventListener("end", () => { this.held = false; this.rested = 0; });
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerleave", this.onLeave);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.raf = requestAnimationFrame(this.tick);
  }

  /** 0 empty, 1 formed: where the particle assemble is right now. */
  get assembled(): number { return this.reduced ? (this.formed ? this.opacity : 0) : this.progress; }
  /** 0 particles, 1 the solid atlas body. */
  get solidity(): number { return this.solid; }
  /** Where the camera is and what it looks at, for checks. */
  get pose(): { at: number[]; look: number[] } { return { at: this.camera.position.toArray(), look: this.controls.target.toArray() }; }

  setPack(pack: BodyPack): void {
    this.column = columnOf(pack.points);
    const rand = mulberry32(SEED);
    const flight = bodyFlight(pack.points, this.column, rand);
    const body = new BufferGeometry();
    body.setAttribute("position", new BufferAttribute(pack.points, 3));
    body.setAttribute("aFrom", new BufferAttribute(flight.from, 3));
    body.setAttribute("aDelay", new BufferAttribute(flight.delay, 1));
    body.setAttribute("aSeed", new BufferAttribute(flight.seed, 1));
    const specks = dust(DUST_POINTS, this.column, rand);
    const far = new BufferGeometry();
    far.setAttribute("position", new BufferAttribute(specks.at, 3));
    far.setAttribute("aFrom", new BufferAttribute(specks.at, 3));
    far.setAttribute("aDelay", new BufferAttribute(new Float32Array(DUST_POINTS), 1));
    far.setAttribute("aSeed", new BufferAttribute(specks.seed, 1));
    this.addLayer(far, true, { size: 2.4, opacity: 0.42, soft: 1.2 });
    this.addLayer(body, false, { size: 1.7, opacity: 0.6, soft: 0.9, color: BODY_TINT });
    this.resize();
  }

  /** A pack of named meshes: "body" is the whole person, "knee" the detailed region. `groups` maps mesh name to its group. */
  setAtlas(pack: PackId, root: Object3D, groups: ReadonlyMap<string, string>): void {
    this.roots[pack] = root;
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const material = (mesh.material as MeshStandardMaterial).clone();
      mesh.material = material;
      const base = material.opacity;
      material.transparent = true;
      material.side = DoubleSide;
      material.opacity = 0;
      mesh.visible = false;
      this.pieces[pack].set(mesh.name, { mesh, material, base, baseColor: material.color.clone(), group: groups.get(mesh.name) ?? "", want: 0 });
    });
    this.scene.add(root);
    this.applyRegion();
  }

  /** true plays the assemble, false the same move backwards. */
  setFormed(formed: boolean): void {
    this.formed = formed;
  }

  /** A region flies the camera in and swaps its part of the body for the detailed pack; null is the whole body. */
  setRegion(region: Region | null): void {
    const changed = JSON.stringify(region) !== JSON.stringify(this.region);
    this.region = region;
    this.applyRegion();
    if (!changed) return;
    this.burst = 1;
    if (!region) return this.fly(this.home, true);
    const look = new Vector3().fromArray(region.focus);
    // From the front and a little to the outer side of the leg, as focus.js does.
    const dir = new Vector3(Math.sign(region.focus[0]) * 0.35, 0.15, 1).normalize();
    this.fly({ at: look.clone().add(dir.multiplyScalar(region.radius * 3.4)), look }, false);
  }

  /** The doctor's marks on the detailed pack, by mesh name. */
  setMarks(marks: ReadonlyMap<string, MarkKind>): void {
    this.marks = new Map(marks);
    this.applyRegion();
  }

  /** Groups to leave out, by the packs' own group names ("muscle", "skeletal"...), and optionally the only knee structures to show. */
  setShown(hiddenGroups: readonly string[], only: readonly string[] | null): void {
    this.hiddenGroups = new Set(hiddenGroups);
    this.only = only ? new Set(only) : null;
    this.applyRegion();
  }

  /** Colours read from the page's tokens, so a new palette needs no change here. */
  setColors(damaged: string, important: string, hover: string, field: string): void {
    if (damaged) this.colors.damaged.set(damaged);
    if (important) this.colors.important.set(important);
    if (hover) this.colors.hover.set(hover);
    if (field) this.fog.color.set(field);
    this.applyRegion();
  }

  /** Flies the camera onto one structure. */
  lookAt(picked: Picked): void {
    const piece = this.pieces[picked.pack].get(picked.id);
    if (!piece) return;
    // The pack may have been placed in its region a moment ago; its meshes must know before they are measured.
    this.roots[picked.pack]?.updateMatrixWorld(true);
    const box = new Box3().setFromObject(piece.mesh);
    const look = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const tan = Math.tan((FOV * Math.PI) / 360);
    // A third of the view for the structure itself: the bones around it stay in the picture as context.
    const depth = Math.max(size.y / 0.34 / (2 * tan), size.x / 0.34 / (2 * tan * this.camera.aspect), 0.2);
    const from = this.camera.position.clone().sub(this.controls.target).normalize();
    this.fly({ at: look.clone().add(from.multiplyScalar(depth)), look }, false);
  }

  /** Moves the picture sideways by a share of the canvas width, so a panel can stand beside the body. */
  setShift(share: number): void {
    this.shiftGoal = share;
  }

  /** Where a structure is on the canvas in CSS pixels, or null while it is not shown. */
  project(picked: Picked): { x: number; y: number } | null {
    const piece = this.pieces[picked.pack].get(picked.id);
    if (!piece || piece.material.opacity < 0.5) return null;
    const p = new Box3().setFromObject(piece.mesh).getCenter(new Vector3()).project(this.camera);
    if (p.z > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * this.host.clientWidth, y: (-p.y * 0.5 + 0.5) * this.host.clientHeight };
  }

  setReducedMotion(reduced: boolean): void {
    if (reduced === this.reduced) return;
    this.reduced = reduced;
    // Land on the state the other mode was heading for, so a switch mid-flight cannot strand the body.
    this.progress = reduced || this.formed ? 1 : 0;
    this.opacity = reduced ? (this.formed ? 1 : 0) : 1;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerleave", this.onLeave);
    this.controls.dispose();
    for (const l of this.layers) {
      l.points.geometry.dispose();
      l.material.dispose();
    }
    for (const pack of Object.values(this.pieces)) for (const p of pack.values()) {
      p.mesh.geometry.dispose();
      p.material.dispose();
    }
    this.ground.geometry.dispose();
    (this.ground.material as MeshBasicMaterial).map?.dispose();
    (this.ground.material as MeshBasicMaterial).dispose();
    this.renderer.dispose();
  }

  // A soft dark ellipse under the feet: the body stands on something.
  private makeGround(): Mesh {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, "rgba(30, 22, 90, .55)");
    g.addColorStop(0.45, "rgba(30, 22, 90, .22)");
    g.addColorStop(1, "rgba(30, 22, 90, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const mesh = new Mesh(new CircleGeometry(0.62, 48), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false, fog: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.y = 0.6;
    mesh.position.y = 0.002;
    mesh.renderOrder = -2;
    return mesh;
  }

  private addLayer(geometry: BufferGeometry, dustLayer: boolean, u: { size: number; opacity: number; soft: number; color?: Color }): void {
    const mat = pointsMaterial(dustLayer, u);
    const points = new Points(geometry, mat);
    points.frustumCulled = false; // the points move in the shader, so the box three computes is not where they are
    points.renderOrder = dustLayer ? -1 : 3;
    this.scene.add(points);
    this.layers.push({ points, material: mat, size: u.size, opacity: u.opacity, dust: dustLayer });
  }

  // What every piece should look like for the region, the marks and the toggles. Opacity rules from focus.js:
  // see into the joint when the problem is inside it; muscles, fat, vessels and nerves stay a hint.
  private applyRegion(): void {
    const region = this.region;
    const knee = this.roots.knee;
    if (knee && region) {
      knee.position.fromArray(region.position);
      knee.scale.fromArray(region.scale);
    }
    const inner = [...this.marks.keys()].some((id) => /cruciate|menisc|cartilage/.test(id));
    for (const [id, p] of this.pieces.knee) {
      const mark = this.marks.get(id);
      let want = p.base;
      if (!region) want = 0;
      else if (this.only) want = this.only.has(id) ? 1 : 0.03;
      else if (mark) want = 1;
      else if (this.hiddenGroups.has(p.group)) want = 0;
      else if (p.group === "bone") want = inner ? 0.28 : 0.9;
      else if (p.group === "cartilage") want = inner ? 0.45 : 0.9;
      // Beyond focus.js: the bands and tendons in front would hide a problem inside the joint, so they thin out too.
      else if (inner && (p.group === "ligament" || p.group === "tendon")) want = 0.2;
      else if (inner && p.group === "meniscus") want = 0.55;
      else if (p.group === "muscle" || p.group === "fat") want = 0.05;
      else if (p.group === "vessel" || p.group === "nerve") want = 0.12;
      p.want = want;
      p.material.color.copy(mark ? this.colors[mark] : p.baseColor);
      p.material.emissive.copy(mark ? this.colors[mark] : new Color(0));
    }
    const replaced = new Set(region?.bodyParts ?? []);
    for (const [id, p] of this.pieces.body) {
      // The rest of the body steps back; the bones the detailed pack replaces disappear.
      // Once something is marked, only the detailed pack is on screen: the body would sit in front of it.
      p.want = this.hiddenGroups.has(p.group) || (region && this.marks.size > 0) ? 0 : !region ? p.base : replaced.has(id) ? 0 : Math.min(p.base, p.base > 0.5 ? 0.07 : 0.03);
    }
  }

  private fly(to: Pose, home: boolean): void {
    this.atHome = home;
    if (this.reduced) {
      this.flight = null;
      this.place(to);
      return;
    }
    this.flight = { from: { at: this.camera.position.clone(), look: this.controls.target.clone() }, to, t: 0 };
  }

  private pickAt(e: PointerEvent): Picked | null {
    if (this.solid < 0.9) return null;
    const r = this.canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    // Only what is really shown can be picked: a ghost is not a thing to tap. The detailed pack wins while it is up.
    for (const pack of ["knee", "body"] as const) {
      const meshes = [...this.pieces[pack].values()].filter((p) => p.mesh.visible && p.material.opacity > 0.25).map((p) => p.mesh);
      const hit = ray.intersectObjects(meshes, false)[0];
      if (hit) return { pack, id: hit.object.name };
    }
    return null;
  }

  // A tap, not a drag: the pointer came up where it went down, soon after.
  private onDown = (e: PointerEvent): void => {
    this.down = { x: e.clientX, y: e.clientY, at: performance.now() };
  };

  private onUp = (e: PointerEvent): void => {
    const d = this.down;
    this.down = null;
    if (!d || !this.onPick) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || performance.now() - d.at > 450) return;
    this.onPick(this.pickAt(e));
  };

  private onMove = (e: PointerEvent): void => {
    // Not while dragging, and not on every event: a ray through the whole body is not free.
    if (this.down || e.pointerType === "touch" || performance.now() - this.lastHover < 60) return;
    this.lastHover = performance.now();
    const hit = this.pickAt(e);
    if (hit?.id === this.hover?.id && hit?.pack === this.hover?.pack) return;
    this.hover = hit;
    this.onHover?.(hit);
  };

  private onLeave = (): void => {
    if (!this.hover) return;
    this.hover = null;
    this.onHover?.(null);
  };

  private place(pose: Pose): void {
    this.camera.position.copy(pose.at);
    this.controls.target.copy(pose.look);
    this.camera.lookAt(pose.look);
  }

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // The page decides how much of the box the body fills (--body-fill), so the layout stays in CSS.
    const fill = Number.parseFloat(getComputedStyle(this.host).getPropertyValue("--body-fill")) || 0.72;
    const col = this.column ?? { minY: 0, maxY: 1.72, cx: 0, cz: 0 };
    const height = col.maxY - col.minY;
    const tan = Math.tan((FOV * Math.PI) / 360);
    // Far enough for the height to fill its share, and for the arm span to fit a narrow screen.
    this.refDepth = Math.max(height / fill / (2 * tan), 0.9 / (2 * tan * this.camera.aspect));
    const mid = new Vector3(col.cx, (col.minY + col.maxY) / 2, col.cz);
    this.home = { at: new Vector3(mid.x, mid.y, mid.z + this.refDepth), look: mid };
    // A resize must not throw away where the user has turned the body to.
    if (this.atHome && !this.flight) this.place(this.home);
    this.camera.updateProjectionMatrix();
    for (const l of this.layers) {
      l.material.uniforms.uSize.value = l.size * ratio;
      l.material.uniforms.uRefDepth.value = this.refDepth;
    }
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.tick);
    // A background tab pauses frames; without the cap the assemble would jump to its end on return.
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    const goal = this.formed ? 1 : 0;
    if (this.reduced) {
      this.progress = 1;
      this.opacity = approach(this.opacity, goal, dt / FADE_SECONDS);
    } else {
      this.opacity = 1;
      this.progress = approach(this.progress, goal, dt / ASSEMBLE_SECONDS);
      this.time += dt;
    }
    // The particles hand over to the solid body once they have settled and the anatomy is in.
    const ready = this.formed && this.pieces.body.size > 0 && (this.reduced || this.progress === 1);
    this.solid = approach(this.solid, ready ? 1 : 0, dt / (this.reduced ? FADE_SECONDS : SOLID_SECONDS));

    if (this.flight) {
      this.flight.t = Math.min(1, this.flight.t + dt / FLIGHT_SECONDS);
      const e = easeInOut(this.flight.t);
      this.place({ at: this.flight.from.at.clone().lerp(this.flight.to.at, e), look: this.flight.from.look.clone().lerp(this.flight.to.look, e) });
      if (this.flight.t === 1) this.flight = null;
    } else {
      // A very slow idle sway of the whole body. It rests while someone drags or hovers the body and picks
      // up from where they left it; it is off in a region and for reduced motion.
      this.rested = this.held || this.hover ? 0 : this.rested + dt;
      if (!this.reduced && !this.region && this.solid === 1 && this.rested >= SWAY_REST) {
        this.swayClock += dt;
        const angle = Math.sin((this.swayClock * 2 * Math.PI) / SWAY_SECONDS) * SWAY;
        const turn = angle - this.swayAngle;
        this.swayAngle = angle;
        // Turn the camera round the body by the difference, so the sway works from any view the user chose.
        const off = this.camera.position.clone().sub(this.controls.target);
        const cos = Math.cos(turn), sin = Math.sin(turn);
        this.camera.position.set(this.controls.target.x + off.x * cos + off.z * sin, this.camera.position.y, this.controls.target.z - off.x * sin + off.z * cos);
      }
      this.controls.update();
    }
    const away = this.camera.position.distanceTo(this.controls.target);
    this.fog.near = away * 0.95;
    this.fog.far = away * 1.9 + 0.3;
    const ground = this.ground.material as MeshBasicMaterial;
    ground.opacity = this.solid * this.opacity * (this.region ? 0 : 1);
    this.ground.visible = ground.opacity > 0.01;
    this.burst = Math.max(0, this.burst - dt / BURST_SECONDS);
    this.shift = this.reduced ? this.shiftGoal : this.shift + (this.shiftGoal - this.shift) * Math.min(1, dt * 4);
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (Math.abs(this.shift) > 0.0005) this.camera.setViewOffset(w, h, -this.shift * w, 0, w, h);
    else if (this.camera.view) this.camera.clearViewOffset();

    for (const l of this.layers) {
      const u = l.material.uniforms;
      u.uProgress.value = this.progress;
      u.uTime.value = this.time;
      // Once the body is solid the particles stay as a shimmer on its skin, and swell for a moment when
      // the view changes; while a region is open they step back.
      const halo = (this.region ? 0.25 : 1) * HALO + 0.5 * this.burst;
      u.uDrift.value = this.reduced ? 0 : 1 + 2.5 * this.solid + 6 * this.burst;
      u.uOpacity.value = l.opacity * (l.dust ? 1 : this.opacity * (1 - this.solid * (1 - halo)));
    }
    const pulse = 0.5 + 0.5 * Math.sin((this.time * 2 * Math.PI) / 1.6);
    const rate = this.reduced ? 1 : Math.min(1, dt * 5);
    for (const pack of ["body", "knee"] as const) {
      for (const [id, p] of this.pieces[pack]) {
        const want = p.want * this.solid * this.opacity;
        p.material.opacity += (want - p.material.opacity) * rate;
        if (Math.abs(want - p.material.opacity) < 0.004) p.material.opacity = want;
        p.mesh.visible = p.material.opacity > 0.004;
        // A see-through piece must not hide what lies inside it.
        p.material.depthWrite = p.material.opacity >= 0.99;
        const hovered = this.hover?.pack === pack && this.hover.id === id;
        const mark = pack === "knee" ? this.marks.get(id) : undefined;
        if (!mark) p.material.emissive.copy(hovered ? this.colors.hover : BLACK);
        p.material.emissiveIntensity = mark ? 0.25 + 0.5 * pulse : hovered ? 0.35 : 0;
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.frames++;
    this.onFrame?.();
  };
}

const BLACK = new Color(0);

function easeInOut(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function approach(value: number, goal: number, step: number): number {
  return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
}
