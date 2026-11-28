// Eval for the lane "Transcript to F13 request": the written cases must each come back with the right part marked
// on a drawing that really has that part (docs/LANES.md section 4).
// Not a *.test.mjs file on purpose: it makes paid Gemini and F13 calls, and the free gate must never do that.
// Usage: node server/test/live_eval.mjs [--base http://localhost:8787] [--no-f13] [--only <case id>]
//   --no-f13  skips the separate /api/diagram call and checks marks against the SVG the route returned,
//             or else against the measured catalogue in fixtures/knee_f13_parts.json.
import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const BASE = (opt("--base") || "http://localhost:8787").replace(/\/+$/, "");
const NO_F13 = args.includes("--no-f13");
const ONLY = opt("--only");
const here = new URL(".", import.meta.url);
const { cases } = JSON.parse(await readFile(new URL("live_cases.json", here), "utf8"));
const catalogue = JSON.parse(await readFile(new URL("fixtures/knee_f13_parts.json", here), "utf8"));
const ANSWER_CASE = "acl-partial";
const QUESTIONS = ["Will it heal by itself?", "Do I need surgery?", "How long until I can run?"];

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const isStr = (v) => typeof v === "string";
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const dataParts = (svg) => [...new Set([...svg.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]))];
const format = (svg) => (dataParts(svg).length ? "data-part" : /id="component-\d+"/.test(svg) ? "component" : svg ? "other" : "-");

// F13 allows 2 requests a second per key; the route makes its own calls too, so ours keep a wide gap.
let lastF13 = 0;
async function f13Gap() { const w = 700 - (Date.now() - lastF13); if (w > 0) await sleep(w); lastF13 = Date.now(); }

async function post(path, body) {
  const t = Date.now();
  try {
    const r = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, seconds: (Date.now() - t) / 1000 };
  } catch (e) { return { status: 0, json: null, seconds: (Date.now() - t) / 1000, error: e.name || "fetch failed" }; }
}

// Shape from docs/CONTRACTS.md "Transcript to diagram prompt"; extra fields the route adds are allowed.
function promptShape(j) {
  if (!isObj(j)) return "body is not an object";
  if (!isStr(j.f13Prompt)) return "f13Prompt missing";
  if (!Array.isArray(j.marks)) return "marks not an array";
  for (const m of j.marks) if (!isObj(m) || !isStr(m.partId) || !isStr(m.kind) || !isStr(m.note)) return "a mark lacks partId/kind/note";
  if (!Array.isArray(j.facts)) return "facts not an array";
  for (const f of j.facts) if (!isObj(f) || !isStr(f.head) || !isStr(f.body)) return "a fact lacks head/body";
  if (!isObj(j.atlasNames)) return "atlasNames not an object";
  for (const m of j.marks) if (!isStr(j.atlasNames[m.partId])) return `atlasNames lacks ${m.partId}`;
  return null;
}

function answerShape(j, parts) {
  if (!isObj(j)) return "body is not an object";
  if (!isStr(j.head) || !isStr(j.body)) return "head/body missing";
  if (!(j.partId === null || (isStr(j.partId) && parts.includes(j.partId)))) return `partId ${JSON.stringify(j.partId)} is not a data-part of the drawing`;
  if (typeof j.askDoctor !== "boolean") return "askDoctor not boolean";
  if (!Array.isArray(j.sources)) return "sources not an array";
  return null;
}

// Information only: the frontend wants labels in the patient's language, and F13 decides that, not us.
function labelLanguage(svg) {
  const words = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join(" ");
  if (!words.trim()) return "no labels";
  if (/[؀-ۿ]/.test(words)) return "ar?";
  if (/[äöüß]|band|knochen|meniskus|scheibe|knorpel|schien/i.test(words)) return "de?";
  if (/ligament|meniscus|cartilage|tendon|femur/i.test(words)) return "en?";
  return "?";
}

function catalogueParts(request) {
  const hit = catalogue.find((c) => c.request === request);
  return hit ? { parts: hit.parts, via: "catalogue" } : { parts: [...new Set(catalogue.flatMap((c) => c.parts))], via: "catalogue (prompt not in it: union)" };
}

const rows = [];
let notBuilt = false;
for (const c of cases.filter((x) => !ONLY || x.id === ONLY)) {
  const row = { case: c.id, prompt: "-", f13: "-", format: "-", marks: "-", result: "FAIL", why: "" };
  rows.push(row);
  const visitId = `eval-${c.id}`;
  const p = await post("/api/live/prompt", { visitId, source: c.source, transcript: c.text, level: c.level, language: c.language });
  row.prompt = p.seconds.toFixed(1);
  if (p.status === 501) { notBuilt = true; row.result = "NOT BUILT"; row.why = "/api/live/prompt answers 501"; continue; }
  if (c.expect.offTopic) {
    // Either refusing the text or answering with nothing damaged is acceptable for an off-topic text.
    const damaged = p.status === 200 && Array.isArray(p.json?.marks) ? p.json.marks.filter((m) => m.kind === "damaged") : [];
    row.marks = p.status === 200 ? (p.json?.marks || []).map((m) => m.partId).join(",") || "none" : `HTTP ${p.status}`;
    if ((p.status >= 400 && p.status < 500) || (p.status === 200 && !damaged.length)) { row.result = "pass"; row.why = p.json?.offTopic ? "offTopic: true" : p.status === 200 ? "no damaged marks" : `refused ${p.status}`; }
    else row.why = p.status === 200 ? "damaged marks on an off-topic text" : `HTTP ${p.status} ${p.error || p.json?.error?.code || ""}`;
    continue;
  }
  if (p.status !== 200) { row.why = `HTTP ${p.status} ${p.error || p.json?.error?.code || ""}`; continue; }
  const shapeErr = promptShape(p.json);
  if (shapeErr) { row.why = `shape: ${shapeErr}`; continue; }
  const { f13Prompt, marks } = p.json;
  row.marks = marks.map((m) => `${m.partId}:${m.kind}`).join(" ") || "none";
  if (!f13Prompt.trim()) { row.why = "empty f13Prompt for a knee text"; continue; }

  let svg = "", parts, via;
  if (!NO_F13) {
    // The frontend draws from f13Prompt through /api/diagram, so that drawing is the one the marks must fit.
    await f13Gap();
    const d = await post("/api/diagram", { request: f13Prompt });
    row.f13 = d.seconds.toFixed(1);
    if (d.status !== 200 || !isStr(d.json?.svg)) { row.why = `/api/diagram HTTP ${d.status} ${d.json?.error?.code || d.error || ""}`; continue; }
    svg = d.json.svg; parts = dataParts(svg); via = "/api/diagram";
  } else if (isStr(p.json.svg) && p.json.svg) {
    svg = p.json.svg; parts = dataParts(svg); via = "route svg";
    if (p.json.seconds?.f13 != null) row.f13 = String(p.json.seconds.f13);
  } else ({ parts, via } = catalogueParts(f13Prompt));
  row.format = svg ? format(svg) : "catalogue";

  const problems = [];
  if (!parts.length) problems.push(`no data-part groups (${via})`);
  const missing = marks.filter((m) => !parts.includes(m.partId)).map((m) => m.partId);
  if (missing.length) problems.push(`not in drawing: ${missing.join(",")}`);
  const markedIds = marks.map((m) => m.partId);
  const absent = c.expect.marked.filter((id) => !markedIds.includes(id));
  if (absent.length) problems.push(`expected marked: ${absent.join(",")}`);
  const wrong = marks.filter((m) => m.kind === "damaged" && c.expect.notMarked.includes(m.partId)).map((m) => m.partId);
  if (wrong.length) problems.push(`marked damaged but should not be: ${wrong.join(",")}`);
  if (!c.expect.marked.length && marks.some((m) => m.kind === "damaged")) problems.push("damaged mark on a normal text");
  if (c.expect.view && !catalogue.some((e) => e.view === c.expect.view && e.request === f13Prompt)) row.view = `view hint ${c.expect.view} not used`;
  if (c.language !== "en" && svg) row.labels = `labels ${labelLanguage(svg)}`;
  row.result = problems.length ? "FAIL" : "pass";
  row.why = [problems.join("; "), row.view, row.labels].filter(Boolean).join(" | ");

  if (c.id === ANSWER_CASE) {
    for (const q of QUESTIONS) {
      const a = await post("/api/live/answer", { visitId, question: q, partId: null, level: c.level, language: c.language });
      const arow = { case: `  answer: ${q}`, prompt: a.seconds.toFixed(1), f13: "-", format: "-", marks: "-", result: "FAIL", why: "" };
      rows.push(arow);
      if (a.status === 501 || a.status === 404 && a.json?.error?.code !== "no_visit") { arow.result = "NOT BUILT"; arow.why = `/api/live/answer answers ${a.status}`; notBuilt = true; continue; }
      if (a.status !== 200) { arow.why = `HTTP ${a.status} ${a.json?.error?.code || a.error || ""}`; continue; }
      const err = answerShape(a.json, parts);
      arow.marks = a.json && `partId=${a.json.partId} askDoctor=${a.json.askDoctor}`;
      arow.result = err ? "FAIL" : "pass"; arow.why = err || a.json.head;
    }
  }
}

const cols = ["case", "prompt", "f13", "format", "marks", "result", "why"];
const head = { case: "case", prompt: "prompt s", f13: "f13 s", format: "format", marks: "marks", result: "result", why: "reason" };
const width = Object.fromEntries(cols.map((k) => [k, Math.min(60, Math.max(...[head, ...rows].map((r) => String(r[k] ?? "").length)))]));
for (const r of [head, ...rows]) console.log(cols.map((k) => String(r[k] ?? "").slice(0, 60).padEnd(width[k])).join("  ").trimEnd());
const failed = rows.filter((r) => r.result === "FAIL").length;
console.log(`\n${rows.length - failed - rows.filter((r) => r.result === "NOT BUILT").length} pass, ${failed} fail${notBuilt ? ", some steps NOT BUILT (route answers 501)" : ""}  base=${BASE}${NO_F13 ? " --no-f13" : ""}`);
process.exit(failed || notBuilt ? 1 : 0);
