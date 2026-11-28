// The particle human of the stage (docs/FRONTEND.md 6.2): one THREE.Points whose points fly in from a tall
// column and settle on the skin (frontend_references/17-19), status-coloured rings around the knee, and a
// faint dust behind. One shader runs assemble, dissolve (the same move backwards) and morph (a new target).
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, NormalBlending,
  PerspectiveCamera, Points, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from "three";
import type { BodyPack } from "./bodyPack";
import {
  ASSEMBLE_SECONDS, DELAY_SHARE, bodyFlight, columnOf, dust, mulberry32, ringFlight, ringLayout, type Column,
} from "./particles";

export interface RingSpec { id: string; color: string }

const FOV = 30;
const SEED = 20261128;
const RING_POINTS = 300;
const DUST_POINTS = 520;
const FADE_SECONDS = 0.32; // reduced motion: a fade the length of a UI entrance, no flight
const BODY_TINT = new Color("#e6e0ff"); // white with a lilac tint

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
#ifdef RING
attribute vec4 aOrbit;
attribute float aIndex;
attribute vec3 aColor;
uniform float uFocus;
#endif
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
  vec3 color = uColor;
  float alpha = uOpacity;
  float size = uSize * mix(0.75, 1.25, aSeed);
#ifdef DUST
  float e = 1.0;
  vec3 p = to + 0.04 * vec3(snoise(to * 0.7 + uTime * 0.03), snoise(to * 0.7 + 31.0 + uTime * 0.03), 0.0) * uDrift;
  alpha *= mix(0.35, 1.0, aSeed);
#else
  #ifdef RING
  float turn = aOrbit.z + uTime * aOrbit.w;
  to += vec3(aOrbit.x * cos(turn), 0.0, aOrbit.y * sin(turn));
  // The bands find their height first and close in afterwards (frontend_references/18).
  float e = enter((uProgress - 0.3 - aDelay * 0.15) / 0.55);
  float lift = enter(uProgress / 0.4);
  vec3 p = vec3(mix(aFrom.x, to.x, e), mix(aFrom.y, to.y, lift), mix(aFrom.z, to.z, e));
  alpha *= smoothstep(0.0, 0.25, uProgress) * (0.86 + 0.14 * sin(uTime * 1.7 + aIndex * 2.1 + aSeed * 6.283));
  color = aColor;
  if (uFocus >= 0.0) {
    float mine = 1.0 - step(0.5, abs(aIndex - uFocus));
    alpha *= mix(0.28, 1.0, mine);
    size *= mix(1.0, 1.3, mine);
  }
  #else
  float local = (uProgress - aDelay * ${DELAY_SHARE.toFixed(6)}) / ${(1 - DELAY_SHARE).toFixed(6)};
  float e = enter(local);
  vec3 p = mix(aFrom, to, e);
  // Nothing shows before a point leaves: frame one of the assemble is empty.
  alpha *= smoothstep(0.0, 0.18, local);
  #endif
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
  gl_PointSize = size * clamp(uRefDepth / depth, 0.6, 4.0);
  vColor = color;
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

type Variant = "body" | "ring" | "dust";

function material(variant: Variant, uniforms: { size: number; opacity: number; soft: number; color?: Color }, additive: boolean): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: variant === "ring" ? { RING: 1 } : variant === "dust" ? { DUST: 1 } : {},
    uniforms: {
      uProgress: { value: 0 }, uTime: { value: 0 }, uDrift: { value: 1 }, uRefDepth: { value: 5 }, uFocus: { value: -1 },
      uSize: { value: uniforms.size }, uOpacity: { value: uniforms.opacity }, uSoft: { value: uniforms.soft },
      uColor: { value: uniforms.color ?? new Color("#ffffff") },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // Additive light on the violet field. The points must add to the canvas alpha as well: colour without
    // alpha is not a valid premultiplied pixel, and some compositors (an embedded browser pane, a canvas
    // read back as an image) drop it, which left only the ring area of the body visible.
    blending: additive ? AdditiveBlending : NormalBlending,
  });
}

interface Layer { points: Points; material: ShaderMaterial; size: number; opacity: number }

export class StageScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 50);
  private readonly group = new Group();
  private readonly observer: ResizeObserver;
  private readonly layers: Layer[] = [];
  private ringLayers: Layer[] = [];
  private pack: BodyPack | null = null;
  private column: Column | null = null;
  private rings: RingSpec[] = [];
  private focus: string | null = null;
  private formed = false;
  private progress = 0;
  private opacity = 1;
  private reduced: boolean;
  private time = 0;
  private last = 0;
  private raf = 0;
  private disposed = false;
  private refDepth = 5;
  /** Frames drawn, so a page can measure the frame rate. */
  frames = 0;

  constructor(canvas: HTMLCanvasElement, private readonly host: HTMLElement, reducedMotion: boolean) {
    this.reduced = reducedMotion;
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.scene.add(this.group);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.raf = requestAnimationFrame(this.tick);
  }

  /** 0 empty, 1 formed: where the assemble is right now. */
  get assembled(): number { return this.reduced ? (this.formed ? this.opacity : 0) : this.progress; }

  setPack(pack: BodyPack): void {
    this.pack = pack;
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
    this.addLayer(far, "dust", { size: 2.2, opacity: 0.3, soft: 1.2 }, true, this.layers);
    this.addLayer(body, "body", { size: 1.7, opacity: 0.5, soft: 0.9, color: BODY_TINT }, true, this.layers);
    this.buildRings();
    this.resize();
  }

  /** One ring per entry, the first on top; call again when a status colour changes. */
  setRings(rings: readonly RingSpec[]): void {
    this.rings = rings.map((r) => ({ ...r }));
    if (this.pack) this.buildRings();
  }

  /** Lights one ring and dims the others; null lights them all. */
  setFocus(id: string | null): void {
    this.focus = id;
    const at = id === null ? -1 : this.rings.findIndex((r) => r.id === id);
    for (const l of this.ringLayers) l.material.uniforms.uFocus.value = at;
  }

  /** true plays the assemble, false the same move backwards. */
  setFormed(formed: boolean): void {
    this.formed = formed;
  }

  setReducedMotion(reduced: boolean): void {
    if (reduced === this.reduced) return;
    this.reduced = reduced;
    // Land on the state the other mode was heading for, so a switch mid-flight cannot strand the body.
    this.progress = reduced || this.formed ? 1 : 0;
    this.opacity = reduced ? (this.formed ? 1 : 0) : 1;
  }

  /** Morph: the same points fly from where they are to another shape of the same size. */
  morphTo(points: Float32Array): void {
    const body = this.layers.find((l) => !l.material.defines.DUST)?.points.geometry;
    if (!body || points.length !== body.getAttribute("position").array.length) throw new Error("morphTo: the new shape needs the same number of points");
    body.setAttribute("aFrom", new BufferAttribute(new Float32Array(body.getAttribute("position").array), 3));
    body.setAttribute("position", new BufferAttribute(points, 3));
    this.progress = 0;
    this.formed = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    for (const l of [...this.layers, ...this.ringLayers]) {
      l.points.geometry.dispose();
      l.material.dispose();
    }
    this.renderer.dispose();
  }

  private addLayer(geometry: BufferGeometry, variant: Variant, u: { size: number; opacity: number; soft: number; color?: Color }, additive: boolean, into: Layer[]): void {
    const mat = material(variant, u, additive);
    const points = new Points(geometry, mat);
    points.frustumCulled = false; // the points move in the shader, so the box three computes is not where they are
    this.group.add(points);
    into.push({ points, material: mat, size: u.size, opacity: u.opacity });
  }

  private buildRings(): void {
    for (const l of this.ringLayers) {
      this.group.remove(l.points);
      l.material.dispose();
    }
    this.ringLayers[0]?.points.geometry.dispose();
    this.ringLayers = [];
    if (!this.pack || !this.column || this.rings.length === 0) return;
    const flight = ringFlight(ringLayout(this.pack.knee, this.rings.length), RING_POINTS, mulberry32(SEED + 1));
    const colors = new Float32Array(this.rings.length * RING_POINTS * 3);
    this.rings.forEach((ring, r) => {
      const c = new Color(ring.color);
      for (let k = 0; k < RING_POINTS; k++) colors.set([c.r, c.g, c.b], (r * RING_POINTS + k) * 3);
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(flight.centre, 3));
    geo.setAttribute("aFrom", new BufferAttribute(flight.from, 3));
    geo.setAttribute("aDelay", new BufferAttribute(flight.delay, 1));
    geo.setAttribute("aSeed", new BufferAttribute(flight.seed, 1));
    geo.setAttribute("aOrbit", new BufferAttribute(flight.orbit, 4));
    geo.setAttribute("aIndex", new BufferAttribute(flight.index, 1));
    geo.setAttribute("aColor", new BufferAttribute(colors, 3));
    // Status colours would wash out to white if added to the violet, so the rings blend normally: a wide
    // soft halo for the glow, then the crisp points on top.
    this.addLayer(geo, "ring", { size: 7, opacity: 0.07, soft: 1.6 }, false, this.ringLayers);
    this.addLayer(geo, "ring", { size: 2.1, opacity: 0.95, soft: 0.5 }, false, this.ringLayers);
    this.setFocus(this.focus);
    this.resize();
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
    this.camera.position.set(mid.x, mid.y, mid.z + this.refDepth);
    this.camera.lookAt(mid);
    this.camera.updateProjectionMatrix();
    for (const l of [...this.layers, ...this.ringLayers]) {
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
      this.group.rotation.y = Math.sin(this.time * 0.22) * 0.1;
    }
    for (const l of [...this.layers, ...this.ringLayers]) {
      const u = l.material.uniforms;
      u.uProgress.value = this.progress;
      u.uTime.value = this.time;
      u.uDrift.value = this.reduced ? 0 : 1;
      u.uOpacity.value = l.opacity * (l.material.defines.DUST ? 1 : this.opacity);
    }
    this.renderer.render(this.scene, this.camera);
    this.frames++;
  };
}

function approach(value: number, goal: number, step: number): number {
  return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
}
