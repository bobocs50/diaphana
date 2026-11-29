// The patient's take-home page. Reads the record saved at the end of the visit (GET /api/record), after the
// phone code. Words in the summary that name a structure are links: a click lights that structure up on the
// 3D body (the atlas viewer in the frame) and on the F13 drawing.
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const visitId = params.get("visit") || "sample";
const atlasOverride = params.get("atlas") || "";
const atlasUrl = new URL(/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(atlasOverride) ? atlasOverride : "/atlas/", location.origin);
atlasUrl.searchParams.set("embed", "1");
if (atlasUrl.origin !== location.origin) atlasUrl.searchParams.set("parent", location.origin);

let record = null, labels = new Map(), atlasReady = false, pending = null, focusedPart = null;

// Common names people and doctors use, so "ACL" in a sentence links like "anterior cruciate ligament" does
const ALIASES = {
  anterior_cruciate_ligament: ["anterior cruciate ligament", "ACL"],
  posterior_cruciate_ligament: ["posterior cruciate ligament", "PCL"],
  tibial_collateral_ligament: ["medial collateral ligament", "tibial collateral ligament", "MCL"],
  fibular_collateral_ligament: ["lateral collateral ligament", "fibular collateral ligament", "LCL"],
  medial_meniscus: ["medial meniscus", "inner meniscus"],
  lateral_meniscus: ["lateral meniscus", "outer meniscus"],
  patellar_ligament: ["patellar ligament", "patellar tendon"],
  femur: ["femur", "thigh bone"],
  tibia: ["tibia", "shin bone"],
  fibula: ["fibula"],
  patella: ["patella", "kneecap"],
};

async function getJson(url, opts) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || `HTTP ${r.status}`), { code: j?.error?.code, status: r.status });
  return j;
}

async function start() {
  try { labels = new Map((await getJson("/anatomy/knee.manifest.json")).map((p) => [p.id, p.label])); } catch { /* links fall back to ids */ }
  try { show(await getJson(`/api/record?visitId=${encodeURIComponent(visitId)}`)); }
  catch (e) {
    if (e.code === "locked") { $("#gate").hidden = false; $("#code").focus(); return; }
    showErr(e.message || "Your visit could not be loaded.");
  }
}

$("#gateForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("#code").value.replace(/\D/g, "");
  $("#gateErr").hidden = true;
  try {
    const r = await getJson("/api/verify/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitId, code }) });
    if (!r.ok) throw new Error("That code is not right. Check the text message and try again.");
    $("#gate").hidden = true;
    show(await getJson(`/api/record?visitId=${encodeURIComponent(visitId)}`));
  } catch (err) { $("#gateErr").textContent = err.message; $("#gateErr").hidden = false; }
});

function show(r) {
  record = r;
  $("#record").hidden = false;
  $("#sampleTag").hidden = !r.sample;
  const date = r.savedAt ? new Date(r.savedAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "";
  $("#who").textContent = [r.doctor, date].filter(Boolean).join(", ");
  $("#diagnosis").textContent = r.diagnosis;
  $("#marks").innerHTML = "";
  for (const m of r.marks) {
    const b = el("button", "mark", label(m.id) + (m.note ? `: ${m.note}` : ""));
    b.type = "button"; b.addEventListener("click", () => focusPart(m.id)); $("#marks").append(b);
  }
  fillList("#have", r.summary.have); fillList("#next", r.summary.next); fillList("#watch", r.summary.watch);
  const ol = $("#sections"); ol.innerHTML = "";
  for (const s of r.summary.sections) {
    const li = el("li"), t = el("time", "", clock(s.from)), body = el("div");
    body.append(el("b", "", s.title)); body.append(linked(s.said, s.partIds));
    li.append(t, body); ol.append(li);
  }
  if (r.facts.length) {
    $("#factsCard").hidden = false; const dl = $("#facts"); dl.innerHTML = "";
    for (const f of r.facts) { dl.append(el("dt", "", f.head)); const dd = el("dd"); dd.append(linked(f.body)); dl.append(dd); }
  }
  if (r.diagrams[0]) showDiagram(r.diagrams[0]);
  showDiscussedTreatments(r.discussedTreatments ?? []);
  loadSources(r);
  loadAtlas();
  setupAsk();
  tap("open");
}

function showDiscussedTreatments(treatments) {
  const options = $("#treatmentOptions");
  options.replaceChildren();
  for (const treatment of treatments) {
    if (!treatment.steps?.length) continue;
    const option = el("details", "treatment-option");
    const title = treatment.variant ? `${treatment.title} (${treatment.variant.replaceAll("-", " ")})` : treatment.title;
    option.append(el("summary", "", title));
    if (treatment.review?.status !== "reviewed") option.append(el("p", "muted", "Illustration awaiting clinical review."));
    const stepText = el("p"), sources = el("span", "sources");
    const count = el("span", "muted"), back = el("button", "", "Back"), next = el("button", "", "Next");
    const nav = el("div", "treatment-nav");
    const status = el("div");
    status.setAttribute("aria-live", "polite");
    status.append(count, stepText, sources);
    nav.append(back, next);
    option.append(status, nav);
    const tradeoffs = treatment.tradeoffs ?? [];
    const pageCount = treatment.steps.length + tradeoffs.length;
    let at = 0;
    function showStep() {
      const inSteps = at < treatment.steps.length;
      const step = inSteps ? treatment.steps[at] : tradeoffs[at - treatment.steps.length];
      count.textContent = inSteps ? `Step ${at + 1} of ${treatment.steps.length}`
        : `Things to weigh · ${at - treatment.steps.length + 1} of ${tradeoffs.length}`;
      stepText.replaceChildren(linked(step.text, step.partIds));
      sources.replaceChildren();
      const seen = new Set();
      for (const claim of step.claims) {
        if (seen.has(claim.url) || !claim.url.startsWith("https://")) continue;
        seen.add(claim.url);
        const source = el("a", "", claim.publisher);
        source.href = claim.url; source.target = "_blank"; source.rel = "noopener";
        if (sources.childNodes.length) sources.append(" · ");
        sources.append(source);
      }
      back.disabled = at === 0;
      next.disabled = at === pageCount - 1;
    }
    back.type = next.type = "button";
    back.addEventListener("click", () => { at--; showStep(); });
    next.addEventListener("click", () => { at++; showStep(); });
    showStep();
    options.append(option);
  }
  $("#treatmentCard").hidden = !options.childElementCount;
}

function fillList(sel, items) {
  const ul = $(sel); ul.innerHTML = "";
  for (const s of items) { const li = el("li"); li.append(linked(s)); ul.append(li); }
  ul.closest("section").hidden = !items.length;
}

// Turn the names of structures inside a sentence into links. partIds says which structures this sentence is
// about; structures marked in the record are linked wherever they are named.
function linked(text, partIds = []) {
  const frag = document.createDocumentFragment();
  const ids = [...new Set([...(partIds || []), ...record.marks.map((m) => m.id)])];
  const terms = ids.flatMap((id) => (ALIASES[id] || [label(id)]).map((t) => ({ t, id }))).sort((a, b) => b.t.length - a.t.length);
  if (!terms.length) { frag.append(text); return frag; }
  const rx = new RegExp(`\\b(${terms.map((x) => x.t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  let last = 0, used = new Set();
  for (const m of String(text).matchAll(rx)) {
    const hit = terms.find((x) => x.t.toLowerCase() === m[0].toLowerCase());
    frag.append(text.slice(last, m.index));
    const a = el("a", "part", m[0]); a.href = "#body"; a.dataset.part = hit.id;
    a.addEventListener("click", (e) => { e.preventDefault(); focusPart(hit.id, a); });
    frag.append(a); last = m.index + m[0].length; used.add(hit.id);
  }
  frag.append(text.slice(last));
  // a structure the section is about but never names still gets a link at the end
  for (const id of partIds || []) if (!used.has(id)) {
    frag.append(" ");
    const a = el("a", "part", `(${label(id)})`); a.href = "#body"; a.dataset.part = id;
    a.addEventListener("click", (e) => { e.preventDefault(); focusPart(id, a); }); frag.append(a);
  }
  return frag;
}

// ---- the 3D body (atlas viewer in a frame) and the F13 drawing
function loadAtlas() {
  const frame = $("#atlas");
  const note = $("#atlasNote");
  pending = null;
  frame.addEventListener("load", () => {
    atlasReady = atlasUrl.origin !== location.origin || Boolean(frame.contentDocument?.getElementById("root"));
    note.hidden = atlasReady;
    if (atlasReady) setTimeout(() => sendCase(pending), 1800);
  });
  frame.src = atlasUrl.href;
  setTimeout(() => { if (!atlasReady) note.hidden = false; }, 8000);
}
function sendCase(focus) {
  pending = focus;
  if (!atlasReady || !record?.region) return;
  const marks = record.marks.map((m) => ({ id: m.id, kind: m.kind }));
  // Looking at a healthy muscle during rehabilitation must not turn it into a new injury (D-028).
  const finding = marks.find((m) => m.id === focus);
  if (focus && !finding) marks.push({ id: focus, kind: "suggested" });
  $("#atlas").contentWindow.postMessage({ type: "body-focus", region: record.region, marks, focus: finding?.kind === "damaged" ? focus : undefined }, atlasUrl.origin);
}
function tap(type, detail = "") {
  fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitId, type, detail }) }).catch(() => {});
}
function focusPart(id, link) {
  tap("tap", id);
  document.querySelectorAll("a.part.active").forEach((a) => a.classList.remove("active"));
  document.querySelectorAll(`a.part[data-part="${id}"]`).forEach((a) => a.classList.add("active"));
  $("#bodyHint").textContent = `Showing: ${label(id)}`;
  focusedPart = id;
  sendCase(id);
  highlightDiagram(id);
  const frame = $(".body-card");
  if (frame.getBoundingClientRect().top < 0 || frame.getBoundingClientRect().top > innerHeight * 0.6) {
    frame.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  }
}

function cleanSvg(text) {
  const ns="http://www.w3.org/2000/svg", xlink="http://www.w3.org/1999/xlink";
  const doc=new DOMParser().parseFromString(text,"image/svg+xml"), svg=doc.documentElement;
  if(!svg || svg.namespaceURI!==ns || svg.localName!=="svg" || doc.doctype) return null;
  const tags=new Set(("svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan textPath " +
    "clipPath mask pattern marker linearGradient radialGradient stop").split(" "));
  const attrs=new Set(("id class role viewBox preserveAspectRatio width height x y x1 x2 y1 y2 cx cy r rx ry fx fy fr d points pathLength transform " +
    "fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit " +
    "color opacity display visibility vector-effect paint-order clip-path clip-rule clipPathUnits mask maskUnits maskContentUnits " +
    "gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity patternUnits patternContentUnits patternTransform " +
    "marker-start marker-mid marker-end markerWidth markerHeight markerUnits orient refX refY " +
    "dx dy rotate font-family font-size font-style font-weight text-anchor dominant-baseline alignment-baseline baseline-shift " +
    "letter-spacing text-decoration textLength lengthAdjust startOffset").split(" "));
  const fragment=/^#[\w.:-]+$/, localUrl=/^url\(\s*(['\"]?)#[\w.:-]+\1\s*\)$/i;
  const paint=/^(fill|stroke|color|stop-color)$/, refs=/^(clip-path|mask|marker-(start|mid|end))$/;
  const color=/^(#[\da-f]{3,8}|[a-z][a-z\d-]*|(?:rgb|hsl)a?\([\d.%+,\s/\-]+\))$/i;
  // Stored drawings are imported into the page, including their root attributes.
  [svg, ...svg.querySelectorAll("*")].forEach((el) => {
    if(el.namespaceURI!==ns || !tags.has(el.localName)) { el.remove(); return; }
    Array.from(el.attributes).forEach((a) => {
      const name=a.localName, value=a.value.trim();
      if(name==="href" && (!a.namespaceURI || a.namespaceURI===xlink) && fragment.test(value)) return;
      if(!a.namespaceURI && (attrs.has(name) || /^(data|aria)-[\w-]+$/.test(name))){
        if(paint.test(name) ? color.test(value)||localUrl.test(value) : !refs.test(name)||value==="none"||localUrl.test(value)) return;
      }
      el.removeAttributeNode(a);
    });
  });
  return svg;
}

function showDiagram(d) {
  const svg = cleanSvg(d.svg);
  if (!svg) return;
  // The stored F13 reference is a front view of a right knee. Mirror its geometry and
  // move its labels separately when illustrating Lukas's left knee (D-028).
  if (visitId === "sample" && record.region === "left-knee" && d.request === "labelled front view of a right knee joint") {
    const [x, , width] = (svg.getAttribute("viewBox") || "0 0 0 0").trim().split(/[\s,]+/).map(Number);
    const axis = 2 * x + width;
    const shapes = svg.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
    shapes.setAttribute("transform", `matrix(-1 0 0 1 ${axis} 0)`);
    for (const child of [...svg.children]) {
      if (!child.matches("title, desc, defs, [data-role='background'], [data-labels]")) shapes.append(child);
    }
    svg.insertBefore(shapes, svg.querySelector("[data-labels]"));
    for (const label of svg.querySelectorAll("[data-labels] line,[data-labels] circle,[data-labels] text")) {
      for (const attr of ["x", "x1", "x2", "cx"]) if (label.hasAttribute(attr)) {
        label.setAttribute(attr, String(axis - Number(label.getAttribute(attr))));
      }
      if (label.matches("text")) label.setAttribute("text-anchor", label.getAttribute("text-anchor") === "end" ? "start" : "end");
    }
    if (svg.querySelector("desc")) svg.querySelector("desc").textContent = "Front view of the left knee with the kneecap removed to show its ligaments.";
  }
  svg.removeAttribute("width"); svg.removeAttribute("height");
  $("#diagramTitle").textContent = d.title || "Diagram";
  $("#diagram").append(document.importNode(svg, true));
  $("#diagramCard").hidden = false;
}
// F13 names parts in kebab-case after the words of its request; the anatomy packs use snake_case
function highlightDiagram(id) {
  const svg = $("#diagram svg"); if (!svg) return;
  const want = id.replace(/_/g, "-"), aliases = (ALIASES[id] || []).map((t) => t.toLowerCase().replace(/\s+/g, "-"));
  svg.querySelectorAll(".hl").forEach((g) => g.classList.remove("hl"));
  svg.querySelectorAll("[data-part],[data-label]").forEach((g) => {
    const name = (g.getAttribute("data-part") || g.getAttribute("data-label") || "").toLowerCase();
    if (name === want || aliases.includes(name)) { g.classList.remove("hl"); void g.getBBox; g.classList.add("hl"); }
  });
}

async function loadSources(r) {
  try {
    const q = encodeURIComponent(r.diagnosis.slice(0, 200));
    const j = await getJson(`/api/sources?diagnosis=${q}`);
    const items = (Array.isArray(j) ? j : j.sources || []).filter((s) => /^https:\/\//.test(s.url)).slice(0, 5);
    if (!items.length) return;
    const ul = $("#sources"); ul.innerHTML = "";
    for (const s of items) { const li = el("li"), a = el("a", "", s.title || s.url); a.href = s.url; a.target = "_blank"; a.rel = "noopener"; li.append(a); ul.append(li); }
    $("#sourcesCard").hidden = false;
  } catch { /* sources are a bonus; the page works without them */ }
}

// ---- ask out loud: Gradium hears the question, the assistant answers about this case, Gradium reads it back.
// POST /api/assistant is Amina's route (docs/CONTRACTS.md); until it is on the server the button stays hidden.
async function setupAsk() {
  try {
    const probe = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (probe.status === 404 || probe.status === 405) return;
  } catch { return; }
  $("#ask").hidden = false;
  let rec = null;
  $("#askBtn").addEventListener("click", async () => {
    if (rec) { const pcm = await rec.stop(); rec = null; ask(pcm); return; }
    try { rec = await record24k(); } catch { $("#askState").textContent = "The microphone is blocked. Allow it in the browser and try again."; return; }
    $("#askBtn").textContent = "Stop and send"; $("#askBtn").classList.add("rec"); $("#askState").textContent = "Listening";
  });
}
async function ask(pcm) {
  $("#askBtn").textContent = "Ask a question out loud"; $("#askBtn").classList.remove("rec"); $("#askBtn").disabled = true;
  try {
    $("#askState").textContent = "Writing down your question";
    const heard = await getJson("/api/transcribe", { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: pcm });
    if (!heard.text) throw new Error("I did not catch that. Try again a little closer to the microphone.");
    $("#askState").textContent = `You asked: "${heard.text}"`;
    await primeVisit();
    const a = await getJson("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId, question: heard.text, partId: focusedPart || record.marks[0]?.id || undefined, diagnosis: record.diagnosis, level: "adult", language: "en" }) });
    $("#ansHead").textContent = a.head || ""; $("#ansBody").textContent = a.body || ""; $("#ansDoctor").hidden = !a.askDoctor;
    const ul = $("#ansSources"); ul.innerHTML = "";
    for (const s of (a.sources || []).filter((x) => /^https:\/\//.test(x.url))) { const li = el("li"), l = el("a", "", s.title || s.url); l.href = s.url; l.target = "_blank"; l.rel = "noopener"; li.append(l); ul.append(li); }
    $("#answer").hidden = false;
    tap("listen", (focusedPart || "") + ": " + heard.text.slice(0, 150));
    if (a.speech) { const r = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: a.speech }) }); if (r.ok) new Audio(URL.createObjectURL(await r.blob())).play().catch(() => {}); }
  } catch (e) { $("#askState").textContent = e.message || "The question could not be answered."; }
  $("#askBtn").disabled = false;
}
// /api/live/answer answers only from a visit it has seen through /api/live/prompt. A saved record outlives the server's
// memory, so before the first question the record's own words (diagnosis, marks, what was said) are handed to it once.
let primed = false;
async function primeVisit() {
  if (primed) return;
  const said = [record.diagnosis, ...record.marks.map((m) => `${m.label}: ${m.note}`), ...record.summary.sections.map((s) => s.said), ...record.summary.next].filter(Boolean).join(" ");
  await getJson("/api/live/prompt", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitId, transcript: said.slice(0, 7900), region: record.region || undefined, level: "adult", language: "en" }) });
  primed = true;
}

// 24 kHz 16-bit mono PCM, what /api/transcribe takes; at most 15 seconds
async function record24k() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
  const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1), chunks = [];
  proc.onaudioprocess = (e) => { if (chunks.length * 4096 < ctx.sampleRate * 15) chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  src.connect(proc); proc.connect(ctx.destination);
  return { stop: async () => {
    proc.disconnect(); src.disconnect(); stream.getTracks().forEach((t) => t.stop()); const rate = ctx.sampleRate; await ctx.close();
    const n = chunks.reduce((s, c) => s + c.length, 0), step = rate / 24000, out = new Int16Array(Math.min(24000 * 15, Math.floor(n / step)));
    let k = 0; const all = new Float32Array(n); for (const c of chunks) { all.set(c, k); k += c.length; }
    for (let i = 0; i < out.length; i++) { const v = Math.max(-1, Math.min(1, all[Math.floor(i * step)])); out[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    return out.buffer;
  } };
}

// ---- small helpers
function label(id) { return labels.get(id) || record?.marks.find((m) => m.id === id)?.label || id.replace(/_/g, " "); }
function clock(s) { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
function el(tag, cls = "", text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
function showErr(m) { $("#err").textContent = m; $("#err").hidden = false; }

start();
