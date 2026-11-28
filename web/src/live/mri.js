// MRI intake page (D-022): slices and the report go to POST /api/mri; the answer opens the 3D body on that region.
// The 3D part follows web/src/body3d/focus.js (whole person, fly in, findings glow), driven by the route's
// { region, pack, findings, context } instead of knee text, so the lumbar spine works too.
const T = window.THREE, $ = (s) => document.querySelector(s);
const ANATOMY = "/anatomy/", SAMPLES = ["spider-4", "spider-12"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---- the scan and its report ----
let images = []; // data URLs
function showSlices() {
  $("#slices").innerHTML = images.map((u) => `<img alt="MRI slice" src="${u}">`).join("");
  $("#count").textContent = images.length ? `${images.length} slice${images.length > 1 ? "s" : ""}` : "";
  $("#go").disabled = !ready || (!images.length && !$("#report").value.trim());
}
const asDataUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });

async function pickSample(id, btn) {
  const base = `samples/mri/${id}/`, c = await fetch(base + "case.json").then((r) => r.json());
  images = await Promise.all(c.images.map((f) => fetch(base + f).then((r) => r.blob()).then(asDataUrl)));
  $("#report").value = c.report; $("#reportNote").textContent = c.reportNote || ""; $("#credit").textContent = c.credit || "";
  document.querySelectorAll("#samples button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
  current = id; $("#preread").innerHTML = "";
  showSlices();
}
SAMPLES.forEach((id) => {
  const b = document.createElement("button"); b.type = "button"; b.textContent = `Sample: ${id}`; b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => pickSample(id, b).catch(() => { $("#result").innerHTML = '<p class="err">That sample could not be loaded.</p>'; }));
  $("#samples").append(b);
});
$("#files").addEventListener("change", async (e) => {
  images = await Promise.all([...e.target.files].slice(0, 6).map(asDataUrl));
  $("#reportNote").textContent = ""; $("#credit").textContent = ""; current = null; $("#preread").innerHTML = "";
  document.querySelectorAll("#samples button").forEach((b) => b.setAttribute("aria-pressed", "false"));
  showSlices();
});
$("#report").addEventListener("input", showSlices);

$("#go").addEventListener("click", async () => {
  $("#go").disabled = true; $("#result").innerHTML = '<p class="muted">Reading the scan</p>';
  try {
    const r = await fetch("/api/mri", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images, report: $("#report").value }) });
    const a = await r.json();
    if (!r.ok) throw new Error(a?.error?.message || "The scan could not be read.");
    const names = { "left-knee": "Left knee", "right-knee": "Right knee", "lumbar-spine": "Lumbar spine" };
    $("#result").innerHTML = a.region
      ? `<h2>${names[a.region]} <span class="pill">${a.source === "gemini" ? "region read from the scan" : "sample: region read from the report"}</span></h2>` +
        (a.findings.length ? a.findings.map((f) => `<span class="chip ${f.kind}"><i></i>${esc(f.label)}${f.kind === "damaged" ? "" : " (noted)"}</span>`).join("") + '<p class="muted">Marked from the report\'s words, not from the pictures.</p>'
          : '<p class="muted">No report findings to mark. Showing the region.</p>')
      : '<p class="muted">This scan shows neither a knee nor a lumbar spine, the two regions this page knows.</p>';
    if (a.region) focus(a); else reset();
    await localReady; // a deep link can press the button before the list of local scans is in
    if (a.region && current && local.get(current)?.ready) preRead(current, a);
  } catch (e) { $("#result").innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  $("#go").disabled = false;
});
$("#back").addEventListener("click", () => reset());

// The pre-read comes from a reader built for that region, run on the whole volume kept on this machine (POST /api/mri/read).
let current = null, local = new Map(); // sample id -> { region, title, ready }
function showPreRead(r, findings) {
  if (!r.preRead.length) { $("#preread").innerHTML = `<h2>AI pre-read <span class="pill">${esc(r.reader)}</span></h2><p class="muted">The reader marked nothing on this scan.</p><p class="muted">${esc(r.notice)}</p>`; return; }
  const inReport = new Set(findings.map((f) => f.id));
  $("#preread").innerHTML = `<h2>AI pre-read <span class="pill">${esc(r.reader)}</span></h2>` +
    r.preRead.map((p) => `<span class="chip suggested"><i></i>${p.rank}. ${esc(p.label)}: ${esc(p.note)}${inReport.has(p.id) ? " (also in the report)" : ""}</span>`).join("") +
    `<p class="muted">${esc(r.notice)}${r.maskSource === "expert" ? " The outline of the discs came with the dataset." : ""}</p>`;
}
async function preRead(sample, a) {
  $("#preread").innerHTML = '<p class="muted">The reader is looking at the whole scan</p>';
  try {
    const res = await fetch("/api/mri/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sample }) });
    const r = await res.json();
    if (!res.ok) throw new Error(r?.error?.message || "The reader failed.");
    if (current !== sample) return; // another scan was picked meanwhile
    const merged = { ...(a || { region: r.region, pack: r.pack, findings: [], context: r.context }), preRead: r.preRead };
    showPreRead(r, merged.findings); focus(merged);
  } catch (e) { $("#preread").innerHTML = `<p class="muted">No AI pre-read: ${esc(e.message)}</p>`; }
}
const localReady = fetch("/api/mri/samples").then((r) => r.json()).then((j) => {
  for (const s of j.samples) {
    local.set(s.id, s);
    if (SAMPLES.includes(s.id)) continue;
    // a scan that exists only on this machine: no slices to show, so the reader alone opens the dashboard
    const b = document.createElement("button"); b.type = "button"; b.textContent = `Local: ${s.title}`; b.disabled = !s.ready;
    b.addEventListener("click", () => {
      current = s.id; images = []; $("#report").value = ""; $("#reportNote").textContent = ""; $("#credit").textContent = "Kept on this machine only; its licence does not allow showing the pictures here."; showSlices();
      $("#result").innerHTML = `<h2>${esc(s.title)}</h2><p class="muted">No report for this scan.</p>`; preRead(s.id, null);
    });
    $("#samples").append(b);
  }
}).catch(() => {});

// ---- the 3D body ----
const canvas = $("#gl"), renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputEncoding = T.sRGBEncoding;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, 0.01, 50);
scene.add(new T.HemisphereLight(0xffffff, 0x334050, 0.9));
const key = new T.DirectionalLight(0xffffff, 0.75); key.position.set(1.5, 3, 2.5); scene.add(key);
const controls = new T.OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false; controls.minDistance = 0.12; controls.maxDistance = 6;
const HOME = { target: new T.Vector3(-0.25, 0.88, 0), pos: new T.Vector3(0.4, 1.1, 3.4) }; // body right of the panel
camera.position.copy(HOME.pos); controls.target.copy(HOME.target);

const RED = new T.Color("#ff4d52"), AMBER = new T.Color("#f5a623"), BLUE = new T.Color("#5b7cfa"), BLACK = new T.Color(0);
const COLOUR = { damaged: RED, noted: AMBER, suggested: BLUE }; // suggested = the reader's pre-read, never the report (D-027)
let ready = false, body, knee, regions, info = { body: {}, knee: {} }, marked = new Map(), active = null, fly = null;
const fades = [];
const load = (url) => new Promise((ok, no) => new T.GLTFLoader().load(url, ok, undefined, no));
const json = (url) => fetch(url).then((r) => r.json());
const eachMesh = (root, fn) => root.traverse((o) => { if (o.isMesh) fn(o); });
function prep(root) {
  eachMesh(root, (m) => { m.material = m.material.clone(); const mat = m.material; mat.userData.base = mat.opacity; mat.userData.baseColor = mat.color.clone(); mat.transparent = true; mat.side = T.DoubleSide; mat.depthWrite = mat.opacity >= 0.99; });
}
const fadeTo = (mat, target) => { mat.depthWrite = target >= 0.99; fades.push({ mat, target }); };
const flyTo = (pos, target) => { fly = { from: camera.position.clone(), to: pos, fromT: controls.target.clone(), toT: target, t0: performance.now(), dur: 1600 }; };

Promise.all([load(ANATOMY + "body.glb"), load(ANATOMY + "knee.glb"), json(ANATOMY + "regions.json"), json(ANATOMY + "body.manifest.json"), json(ANATOMY + "knee.manifest.json")])
  .then(([b, k, reg, bm, km]) => {
    body = b.scene; knee = k.scene; regions = reg;
    bm.forEach((p) => (info.body[p.id] = p)); km.forEach((p) => (info.knee[p.id] = p));
    prep(body); prep(knee); knee.visible = false; eachMesh(knee, (m) => { m.material.opacity = 0; });
    scene.add(body, knee); ready = true; showSlices();
    $("#status").textContent = "Drag to turn the body.";
    // ?sample=spider-4 opens that sample's dashboard straight away, for a rehearsed demo
    const want = new URLSearchParams(location.search).get("sample"), btn = [...document.querySelectorAll("#samples button")][SAMPLES.indexOf(want)];
    if (btn) pickSample(want, btn).then(() => $("#go").click());
  })
  .catch(() => { $("#status").textContent = "The 3D models could not be loaded. Open this page from the project server (node server/server.mjs)."; });

function paint(root, context) {
  eachMesh(root, (m) => {
    const kind = marked.get(m.name), mat = m.material;
    mat.color.copy(kind ? COLOUR[kind] : mat.userData.baseColor);
    fadeTo(mat, kind ? 1 : context.has(m.name) ? (marked.size ? 0.4 : 0.95) : Math.min(mat.userData.base, 0.04)); // see past the bones to what is marked
  });
}

function focus(a) {
  const pre = a.preRead || [];
  marked = new Map([...pre.slice(0, 1).map((p) => [p.id, "suggested"]), ...a.findings.map((f) => [f.id, f.kind])]); // the report wins where both name a structure
  const context = new Set(a.context);
  active = { pack: a.pack, labels: Object.fromEntries([...pre, ...a.findings].map((f) => [f.id, f.label])) };
  let target, radius, dir;
  if (a.pack === "knee") {
    const region = regions[a.region];
    knee.position.fromArray(region.position); knee.scale.fromArray(region.scale); knee.visible = true;
    paint(knee, context);
    const hide = new Set(region.bodyParts); // the detailed knee replaces these bones
    eachMesh(body, (m) => fadeTo(m.material, hide.has(m.name) ? 0 : Math.min(m.material.userData.base, 0.04)));
    target = new T.Vector3().fromArray(region.focus); radius = region.radius; dir = new T.Vector3(a.region === "right-knee" ? -0.35 : 0.35, 0.15, 1);
  } else {
    eachMesh(knee, (m) => fadeTo(m.material, 0));
    paint(body, context);
    const box = new T.Box3();
    a.context.forEach((id) => { const p = info.body[id]; if (p) { box.expandByPoint(new T.Vector3().fromArray(p.bbox[0])); box.expandByPoint(new T.Vector3().fromArray(p.bbox[1])); } });
    target = box.getCenter(new T.Vector3()); radius = box.getSize(new T.Vector3()).length() / 2; dir = new T.Vector3(1, 0.1, 0.45); // from the patient's left, slightly in front: discs and canal in profile
  }
  const offset = new T.Vector3(-radius * 0.9, 0, 0); // keep the region clear of the panel on the left
  flyTo(target.clone().add(dir.normalize().multiplyScalar(radius * 3.6)).add(offset), target.clone().add(offset));
  $("#back").disabled = false;
  $("#status").textContent = marked.size ? "Red: the report's main finding. Amber: also in the report. Blue: the AI pre-read's first place to look. Drag to turn." : "Drag to turn.";
}

function reset() {
  if (!ready) return;
  marked = new Map(); active = null;
  eachMesh(body, (m) => { m.material.color.copy(m.material.userData.baseColor); fadeTo(m.material, m.material.userData.base); });
  eachMesh(knee, (m) => fadeTo(m.material, 0));
  flyTo(HOME.pos.clone(), HOME.target.clone()); $("#back").disabled = true; $("#status").textContent = "Drag to turn the body.";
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
    m.material.emissive.copy(kind ? COLOUR[kind] : BLACK); m.material.emissiveIntensity = kind ? 0.25 + 0.5 * pulse : 0;
    if (!kind || m.material.opacity < 0.5) return;
    box.setFromObject(m); box.getCenter(v); v.project(camera); if (v.z > 1) return;
    html += `<span class="tag ${kind}" style="left:${((v.x + 1) / 2 * w).toFixed(0)}px;top:${((1 - v.y) / 2 * h).toFixed(0)}px">${esc(active.labels[m.name] || m.name)}</span>`;
  });
  if (html !== lastTags) { $("#tags").innerHTML = html; lastTags = html; }
  controls.update(); renderer.render(scene, camera);
}
requestAnimationFrame(frame);
