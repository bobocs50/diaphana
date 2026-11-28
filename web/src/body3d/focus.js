// Whole person first; on a diagnosis the camera flies to the joint, the body fades, and the detailed
// structures named in the findings glow red. Data: frontend/public/anatomy (body.glb, knee.glb, regions.json).
// Embedding: window.bodyFocus.show(text) and .reset(), or postMessage({ type: "body-focus", text }).
import { findingsFromText } from "./findings.js";

const T = window.THREE, $ = (s) => document.querySelector(s);
const BASE = "/anatomy/";
const canvas = $("#gl"), renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputEncoding = T.sRGBEncoding;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, 0.01, 50);
// Lighting after human-atlas's scene, scaled to this three.js version's light units
scene.add(new T.HemisphereLight(0xffffff, 0xa7acb2, 0.85));
const key = new T.DirectionalLight(0xfffaf4, 0.9); key.position.set(-2, 4, 3); scene.add(key);
const rim = new T.DirectionalLight(0xe9f0ff, 0.6); rim.position.set(2, 2, -3); scene.add(rim);
const floor = new T.Mesh(new T.CircleGeometry(0.7, 96), new T.MeshStandardMaterial({ color: 0xe6e8e9, roughness: 1 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; scene.add(floor);
const controls = new T.OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false; controls.minDistance = 0.12; controls.maxDistance = 6;

const HOME = { target: new T.Vector3(0, 0.88, 0), pos: new T.Vector3(0.9, 1.1, 3.2) };
camera.position.copy(HOME.pos); controls.target.copy(HOME.target);

const RED = new T.Color("#ff4d52"), AMBER = new T.Color("#f5a623"), BLACK = new T.Color(0);
let body = null, knee = null, regions = null, kneeInfo = {}, bodyInfo = {}, state = "body", marked = new Map(), region = null;
// layer switches group the body's systems the way a doctor peels the body back
const LAYER_OF = { integumentary: "integumentary", muscular: "muscular", arterial: "vessels", venous: "vessels", nervous: "vessels",
  cardiac: "organs", respiratory: "organs", digestive: "organs", urinary: "organs", skeletal: "skeletal" };
const layerOn = { integumentary: false, muscular: true, vessels: true, organs: true, skeletal: true };
let hidden = new Set();
function bodyTarget(m) {
  const base = m.material.userData.base, layer = LAYER_OF[bodyInfo[m.name]?.group] || "organs";
  if (!layerOn[layer] || hidden.has(m.name)) return 0;
  if (state !== "focus") return base;
  return layer === "skeletal" ? 0.14 : layer === "integumentary" ? 0.02 : 0.05;
}
function refreshBody() { eachMesh(body, (m) => { const t = bodyTarget(m); m.visible = true; m.material.depthWrite = t >= 0.99; fadeTo(m.material, t); }); }
const fades = []; // { mat, target }
let fly = null;   // { from, to, fromT, toT, t0, dur }

function load(url) { return new Promise((ok, no) => new T.GLTFLoader().load(url, ok, undefined, no)); }
function eachMesh(root, fn) { root.traverse((o) => { if (o.isMesh) fn(o); }); }
function prep(root) {
  eachMesh(root, (m) => {
    m.material = m.material.clone();
    const mat = m.material;
    mat.userData.base = mat.opacity; mat.userData.baseColor = mat.color.clone();
    mat.transparent = true; mat.side = T.DoubleSide; mat.depthWrite = mat.opacity >= 0.99;
  });
}
function fadeTo(mat, target) { fades.push({ mat, target }); }

Promise.all([load(BASE + "body.glb"), load(BASE + "knee.glb"), fetch(BASE + "regions.json").then((r) => r.json()), fetch(BASE + "knee.manifest.json").then((r) => r.json()), fetch(BASE + "body.manifest.json").then((r) => r.json())])
  .then(([b, k, reg, km, bm]) => {
    body = b.scene; knee = k.scene; regions = reg;
    km.forEach((p) => (kneeInfo[p.id] = p)); bm.forEach((p) => (bodyInfo[p.id] = p));
    prep(body); prep(knee);
    eachMesh(body, (m) => { const t = bodyTarget(m); m.material.opacity = t; m.material.depthWrite = t >= 0.99; m.material.visible = t > 0.005; });
    knee.visible = false; eachMesh(knee, (m) => { m.material.opacity = 0; });
    scene.add(body); scene.add(knee);
    $("#focusBtn").disabled = false; $("#status").textContent = "Drag to turn the body. Enter findings and show the diagnosis.";
  })
  .catch(() => { $("#status").textContent = "The 3D models could not be loaded. Open this page from the project server (node server/server.mjs)."; });

function sideOf(text) { const l = /\bleft\b/i.test(text), r = /\bright\b/i.test(text); return l && !r ? "left" : "right"; }

function show(text) {
  if (!body) return;
  const ids = new Set(Object.keys(kneeInfo));
  const found = findingsFromText(text, ids);
  const side = sideOf(text);
  region = regions[`${side}-knee`];
  $("#found").innerHTML = found.length
    ? found.map((f) => `<span class="chip ${f.kind}"><i></i>${esc(kneeInfo[f.id].label)}${f.kind === "damaged" ? "" : " (noted)"}</span>`).join("")
    : '<span class="muted">No knee structure named in the findings. Showing the knee anyway.</span>';
  marked = new Map(found.map((f) => [f.id, f.kind]));
  // detailed knee in place, mirrored for the right leg
  knee.position.fromArray(region.position); knee.scale.fromArray(region.scale); knee.visible = true;
  const inner = found.some((f) => /cruciate|menisc|cartilage/.test(f.id));
  eachMesh(knee, (m) => {
    const id = m.name, g = kneeInfo[id]?.group, mat = m.material;
    let target = mat.userData.base;
    if (marked.has(id)) target = 1;
    else if (g === "bone") target = inner ? 0.28 : 0.9;        // see into the joint when the injury is inside it
    else if (g === "cartilage") target = inner ? 0.45 : 0.9;
    else if (g === "muscle" || g === "fat") target = 0.05;
    else if (g === "vessel" || g === "nerve") target = 0.12;
    mat.color.copy(marked.has(id) ? (marked.get(id) === "damaged" ? RED : AMBER) : mat.userData.baseColor);
    mat.depthWrite = target >= 0.99;
    fadeTo(mat, target);
  });
  // the rest of the body steps back; the bones the knee pack replaces disappear
  hidden = new Set(region.bodyParts); state = "focus"; refreshBody();
  const focus = new T.Vector3().fromArray(region.focus), dir = new T.Vector3(side === "right" ? -0.35 : 0.35, 0.15, 1).normalize();
  flyTo(focus.clone().add(dir.multiplyScalar(region.radius * 3.4)), focus);
  state = "focus"; $("#backBtn").disabled = false;
  $("#status").textContent = "Drag to turn the knee. Red: damaged.";
}

function reset() {
  if (!body) return;
  hidden = new Set(); state = "body"; refreshBody();
  eachMesh(knee, (m) => fadeTo(m.material, 0));
  marked = new Map(); $("#found").innerHTML = ""; $("#backBtn").disabled = true;
  flyTo(HOME.pos.clone(), HOME.target.clone());
  $("#status").textContent = "Drag to turn the body. Enter findings and show the diagnosis.";
}

function flyTo(pos, target) { fly = { from: camera.position.clone(), to: pos, fromT: controls.target.clone(), toT: target, t0: performance.now(), dur: 1600 }; }
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function frame(now) {
  requestAnimationFrame(frame);
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.round(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (fly) {
    const t = Math.min(1, (now - fly.t0) / fly.dur), e = ease(t);
    camera.position.lerpVectors(fly.from, fly.to, e); controls.target.lerpVectors(fly.fromT, fly.toT, e);
    if (t >= 1) fly = null;
  }
  for (let i = fades.length - 1; i >= 0; i--) {
    const f = fades[i], d = f.target - f.mat.opacity;
    if (Math.abs(d) < 0.01) { f.mat.opacity = f.target; fades.splice(i, 1); } else f.mat.opacity += d * 0.08;
    f.mat.visible = f.mat.opacity > 0.005;
  }
  if (knee && state === "body" && !fades.length && knee.visible && knee.children.length) {
    let any = false; eachMesh(knee, (m) => { if (m.material.opacity > 0.01) any = true; }); if (!any) knee.visible = false;
  }
  const pulse = 0.5 + 0.5 * Math.sin(now / 260);
  if (knee) eachMesh(knee, (m) => { const k = marked.get(m.name); m.material.emissive.copy(k ? (k === "damaged" ? RED : AMBER) : BLACK); m.material.emissiveIntensity = k ? 0.25 + 0.5 * pulse : 0; });
  if (!fly && state === "body" && body) { const a = now / 9000; const r = Math.hypot(camera.position.x, camera.position.z); if (!controls._userTouched) { camera.position.x = Math.sin(a) * r; camera.position.z = Math.cos(a) * r; } }
  controls.update(); renderer.render(scene, camera);
  drawTags();
}
controls.addEventListener("start", () => (controls._userTouched = true));
requestAnimationFrame(frame);

const v = new T.Vector3(), box = new T.Box3();
let lastTags = "";
function drawTags() {
  let html = "";
  if (state === "focus" && knee) eachMesh(knee, (m) => {
    if (!marked.has(m.name) || m.material.opacity < 0.5) return;
    box.setFromObject(m); box.getCenter(v); v.project(camera); if (v.z > 1) return;
    html += `<span class="tag" style="left:${((v.x + 1) / 2 * innerWidth).toFixed(0)}px;top:${((1 - v.y) / 2 * innerHeight).toFixed(0)}px">${esc(kneeInfo[m.name].label)}</span>`;
  });
  if (html !== lastTags) { $("#tags").innerHTML = html; lastTags = html; }
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }

$("#focusBtn").addEventListener("click", () => show($("#text").value));
$("#backBtn").addEventListener("click", reset);
document.querySelectorAll("[data-layer]").forEach((c) => c.addEventListener("change", () => { layerOn[c.dataset.layer] = c.checked; if (body) refreshBody(); }));
document.querySelectorAll("[data-case]").forEach((b) => b.addEventListener("click", () => { $("#text").value = b.dataset.case; show(b.dataset.case); }));
window.bodyFocus = { show, reset };
addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.type === "body-focus") e.data.text ? show(e.data.text) : reset(); });
