// The 3D body for the live page: the same view as the MRI intake (mri.js, after web/src/body3d/focus.js), driven by
// what POST /api/live/prompt returns (D-022). Copied, not imported: mri.js builds its own page around its scene.
// Unlike the intake, this is called again every few sentences, so the camera only flies when the region changes.
const T = window.THREE, $ = (s) => document.querySelector(s);
const ANATOMY = "/anatomy/";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const canvas = $("#gl"), renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputEncoding = T.sRGBEncoding;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, 0.01, 50);
scene.add(new T.HemisphereLight(0xffffff, 0x334050, 0.9));
const key = new T.DirectionalLight(0xffffff, 0.75); key.position.set(1.5, 3, 2.5); scene.add(key);
const controls = new T.OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false; controls.minDistance = 0.12; controls.maxDistance = 6;
const HOME = { target: new T.Vector3(-0.25, 0.88, 0), pos: new T.Vector3(0.4, 1.1, 3.4) }; // body right of the panel
camera.position.copy(HOME.pos); controls.target.copy(HOME.target);

const RED = new T.Color("#ff4d52"), AMBER = new T.Color("#f5a623"), BLACK = new T.Color(0);
let body, knee, regions, info = {}, marked = new Map(), active = null, fly = null, shown = null;
const fades = [];
const load = (url) => new Promise((ok, no) => new T.GLTFLoader().load(url, ok, undefined, no));
const json = (url) => fetch(url).then((r) => r.json());
const eachMesh = (root, fn) => root.traverse((o) => { if (o.isMesh) fn(o); });
function prep(root) {
  eachMesh(root, (m) => { m.material = m.material.clone(); const mat = m.material; mat.userData.base = mat.opacity; mat.userData.baseColor = mat.color.clone(); mat.transparent = true; mat.side = T.DoubleSide; mat.depthWrite = mat.opacity >= 0.99; });
}
const fadeTo = (mat, target) => { mat.depthWrite = target >= 0.99; fades.push({ mat, target }); };
const flyTo = (pos, target) => { fly = { from: camera.position.clone(), to: pos, fromT: controls.target.clone(), toT: target, t0: performance.now(), dur: 1600 }; };

const ready = Promise.all([load(ANATOMY + "body.glb"), load(ANATOMY + "knee.glb"), json(ANATOMY + "regions.json"), json(ANATOMY + "body.manifest.json")])
  .then(([b, k, reg, bm]) => {
    body = b.scene; knee = k.scene; regions = reg;
    bm.forEach((p) => (info[p.id] = p));
    prep(body); prep(knee); knee.visible = false; eachMesh(knee, (m) => { m.material.opacity = 0; });
    scene.add(body, knee);
    $("#status").textContent = "Drag to turn the body.";
  });
ready.catch(() => { $("#status").textContent = "The 3D models could not be loaded. Open this page from the project server (node server/server.mjs)."; });

function paint(root, context) {
  eachMesh(root, (m) => {
    const kind = marked.get(m.name), mat = m.material;
    mat.color.copy(kind ? (kind === "damaged" ? RED : AMBER) : mat.userData.baseColor);
    fadeTo(mat, kind ? 1 : context.has(m.name) ? (marked.size ? 0.4 : 0.95) : Math.min(mat.userData.base, 0.04)); // see past the bones to what is marked
  });
}

// a: the answer of /api/live/prompt, { region, pack, marks: [{ id, label, kind }], context: [id] }
function focus(a) {
  // The whole body with nothing named yet: stay on the whole person.
  if (a.region === "body" && !a.marks.length) { reset(); return; }
  marked = new Map(a.marks.map((m) => [m.id, m.kind]));
  // On the whole body the place is wherever the marks are, so new marks are a new place to fly to.
  const where = a.region === "body" ? "body:" + a.marks.map((m) => m.id).sort().join(",") : a.region;
  const context = new Set(a.context), moved = shown !== where;
  active = { pack: a.pack, labels: Object.fromEntries(a.marks.map((m) => [m.id, m.label])) };
  shown = where;
  let target, radius, dir;
  if (a.pack === "knee") {
    const region = regions[a.region];
    knee.position.fromArray(region.position); knee.scale.fromArray(region.scale); knee.visible = true;
    paint(knee, context);
    const hide = new Set(region.bodyParts); // the detailed knee replaces these bones
    eachMesh(body, (m) => { m.material.color.copy(m.material.userData.baseColor); fadeTo(m.material, hide.has(m.name) ? 0 : Math.min(m.material.userData.base, 0.04)); });
    target = new T.Vector3().fromArray(region.focus); radius = region.radius; dir = new T.Vector3(a.region === "right-knee" ? -0.35 : 0.35, 0.15, 1);
  } else {
    eachMesh(knee, (m) => fadeTo(m.material, 0));
    paint(body, context);
    const box = new T.Box3();
    // the lumbar spine is framed by its whole column; anywhere else by the marks themselves, so a wrist fills the view
    (a.region === "body" ? a.marks.map((m) => m.id) : a.context).forEach((id) => { const p = info[id]; if (p) { box.expandByPoint(new T.Vector3().fromArray(p.bbox[0])); box.expandByPoint(new T.Vector3().fromArray(p.bbox[1])); } });
    target = box.getCenter(new T.Vector3()); radius = Math.max(0.07, box.getSize(new T.Vector3()).length() / 2);
    // the spine from the patient's left, slightly in front, so the discs show in profile; the rest from the front, a little to its own side
    dir = a.region === "body" ? new T.Vector3(target.x >= 0 ? 0.45 : -0.45, 0.15, 1) : new T.Vector3(1, 0.1, 0.45);
  }
  if (moved) {
    const offset = new T.Vector3(-radius * 0.9, 0, 0); // keep the region clear of the panel on the left
    flyTo(target.clone().add(dir.normalize().multiplyScalar(radius * (a.region === "body" ? 4.6 : 3.6))).add(offset), target.clone().add(offset));
  }
  $("#status").textContent = marked.size ? "Red: the problem. Amber: worth pointing at. Drag to turn." : "Drag to turn.";
}

function reset() {
  marked = new Map(); active = null; shown = null;
  if (!body) return;
  eachMesh(body, (m) => { m.material.color.copy(m.material.userData.baseColor); fadeTo(m.material, m.material.userData.base); });
  eachMesh(knee, (m) => fadeTo(m.material, 0));
  flyTo(HOME.pos.clone(), HOME.target.clone()); $("#status").textContent = "Drag to turn the body.";
}

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const v = new T.Vector3(), box = new T.Box3();
let lastTags = "";
function frame(now) {
  requestAnimationFrame(frame);
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (fly) { const t = Math.min(1, (now - fly.t0) / fly.dur), e = ease(t); camera.position.lerpVectors(fly.from, fly.to, e); controls.target.lerpVectors(fly.fromT, fly.toT, e); if (t >= 1) fly = null; }
  for (let i = fades.length - 1; i >= 0; i--) { const f = fades[i], d = f.target - f.mat.opacity; if (Math.abs(d) < 0.01) { f.mat.opacity = f.target; fades.splice(i, 1); } else f.mat.opacity += d * 0.08; }
  const pulse = 0.5 + 0.5 * Math.sin(now / 260);
  let html = "";
  const root = active ? (active.pack === "knee" ? knee : body) : null;
  for (const r of [body, knee]) if (r) eachMesh(r, (m) => {
    const kind = r === root ? marked.get(m.name) : null;
    m.material.emissive.copy(kind ? (kind === "damaged" ? RED : AMBER) : BLACK); m.material.emissiveIntensity = kind ? 0.25 + 0.5 * pulse : 0;
    if (!kind || m.material.opacity < 0.5) return;
    box.setFromObject(m); box.getCenter(v); v.project(camera); if (v.z > 1) return;
    html += `<span class="tag ${kind}" style="left:${((v.x + 1) / 2 * w).toFixed(0)}px;top:${((1 - v.y) / 2 * h).toFixed(0)}px">${esc(active.labels[m.name] || m.name)}</span>`;
  });
  if (html !== lastTags) { $("#tags").innerHTML = html; lastTags = html; }
  controls.update(); renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// live.js is a plain script; it reaches the scene through this one object.
window.liveScene = { focus: (a) => ready.then(() => focus(a)), reset: () => ready.then(reset, () => {}) };
