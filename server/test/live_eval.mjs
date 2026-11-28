// Eval for the live prompt: each written case must come back with the right structures marked, every id from
// the anatomy pack manifest of its region (docs/CONTRACTS.md "Transcript to the structures to point at", D-022).
// Not a *.test.mjs file on purpose: it makes paid Gemini calls, and the free gate must never do that.
// Usage: node server/test/live_eval.mjs [--base http://localhost:8787] [--only <case id>]
import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const BASE = (opt("--base") || "http://localhost:8787").replace(/\/+$/, "");
const ONLY = opt("--only");
const here = new URL(".", import.meta.url);
const { cases } = JSON.parse(await readFile(new URL("live_cases.json", here), "utf8"));
const manifestIds = async (name) => new Set(JSON.parse(await readFile(new URL(`../../frontend/public/anatomy/${name}.manifest.json`, here), "utf8")).map((p) => p.id));
const PACK_IDS = { knee: await manifestIds("knee"), body: await manifestIds("body") };
const ANSWER_CASE = "acl-partial";
const QUESTIONS = ["Will it heal by itself?", "Do I need surgery?", "How long until I can run?"];

const isStr = (v) => typeof v === "string";
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const flat = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();

async function post(path, body) {
  const t = Date.now();
  try {
    const r = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, seconds: (Date.now() - t) / 1000 };
  } catch (e) { return { status: 0, json: null, seconds: (Date.now() - t) / 1000, error: e.name || "fetch failed" }; }
}

function promptShape(j, c) {
  if (!isObj(j)) return "body is not an object";
  if (j.region !== c.region && !(j.region === "body" && !c.expect.marked.length)) return `region ${JSON.stringify(j.region)}, sent ${c.region}`;
  const ids = PACK_IDS[j.pack];
  if (!ids) return `pack ${JSON.stringify(j.pack)}`;
  if (!Array.isArray(j.marks) || !Array.isArray(j.segments) || !Array.isArray(j.facts) || !Array.isArray(j.context)) return "marks, segments, facts or context is not an array";
  for (const m of j.marks) if (!isObj(m) || !isStr(m.id) || !isStr(m.label) || !["damaged", "important"].includes(m.kind) || !isStr(m.note)) return "a mark lacks id/label/kind/note";
  for (const s of j.segments) if (!isObj(s) || !isStr(s.text) || !Array.isArray(s.ids) || !s.ids.length) return "a segment lacks text/ids";
  for (const f of j.facts) if (!isObj(f) || !isStr(f.head) || !isStr(f.body)) return "a fact lacks head/body";
  const stray = [...j.marks.map((m) => m.id), ...j.segments.flatMap((s) => s.ids), ...j.context].filter((id) => !ids.has(id));
  if (stray.length) return `not in the ${j.pack} manifest: ${stray.join(",")}`;
  const unsaid = j.segments.find((s) => !flat(c.text).includes(flat(s.text)));
  if (unsaid) return `a segment is not in the transcript: ${unsaid.text.slice(0, 40)}`;
  return null;
}

function answerShape(j, ids) {
  if (!isObj(j)) return "body is not an object";
  if (!isStr(j.head) || !isStr(j.body)) return "head/body missing";
  if (!(j.partId === null || (isStr(j.partId) && ids.has(j.partId)))) return `partId ${JSON.stringify(j.partId)} is not in the manifest`;
  if (typeof j.askDoctor !== "boolean") return "askDoctor not boolean";
  if (!Array.isArray(j.sources)) return "sources not an array";
  return null;
}

const rows = [];
for (const c of cases.filter((x) => !ONLY || x.id === ONLY)) {
  const row = { case: c.id, seconds: "-", marks: "-", segments: "-", result: "FAIL", why: "" };
  rows.push(row);
  const visitId = `eval-${c.id}`;
  const p = await post("/api/live/prompt", { visitId, transcript: c.text, region: c.region, level: c.level, language: c.language });
  row.seconds = p.seconds.toFixed(1);
  if (p.status !== 200) { row.why = `HTTP ${p.status} ${p.error || p.json?.error?.code || ""}`; continue; }
  const shapeErr = promptShape(p.json, c);
  if (shapeErr) { row.why = `shape: ${shapeErr}`; continue; }
  const { marks, segments, source } = p.json;
  row.marks = marks.map((m) => `${m.id}:${m.kind}`).join(" ") || "none";
  row.segments = String(segments.length);

  const problems = [];
  const markedIds = marks.map((m) => m.id);
  const absent = c.expect.marked.filter((id) => !markedIds.includes(id));
  if (absent.length) problems.push(`expected marked: ${absent.join(",")}`);
  const wrong = marks.filter((m) => m.kind === "damaged" && c.expect.notMarked.includes(m.id)).map((m) => m.id);
  if (wrong.length) problems.push(`marked damaged but should not be: ${wrong.join(",")}`);
  if (!c.expect.marked.length && marks.some((m) => m.kind === "damaged")) problems.push("damaged mark on a text with nothing damaged");
  const unpointed = c.expect.marked.filter((id) => !segments.some((s) => s.ids.includes(id)));
  if (unpointed.length) problems.push(`no segment points at: ${unpointed.join(",")}`);
  // "cause" in a case: a trigger that must be heard, "none" for told with no trigger of the list, null for not told (D-032).
  if (c.expect.cause !== undefined) {
    const got = p.json.cause ? p.json.cause.trigger || "none" : null;
    if (got !== c.expect.cause) problems.push(`cause ${JSON.stringify(got)}, expected ${JSON.stringify(c.expect.cause)}`);
    if (p.json.cause && !flat(c.text).includes(flat(p.json.cause.text))) problems.push("the cause sentence is not in the transcript");
  }
  row.result = problems.length ? "FAIL" : "pass";
  row.why = [problems.join("; "), source === "sample" ? "source: sample (no Gemini key on the server)" : ""].filter(Boolean).join(" | ");

  if (c.id === ANSWER_CASE) {
    for (const q of QUESTIONS) {
      const a = await post("/api/live/answer", { visitId, question: q, partId: null, level: c.level, language: c.language });
      const arow = { case: `  answer: ${q}`, seconds: a.seconds.toFixed(1), marks: "-", segments: "-", result: "FAIL", why: "" };
      rows.push(arow);
      if (a.status !== 200) { arow.why = `HTTP ${a.status} ${a.json?.error?.code || a.error || ""}`; continue; }
      const err = answerShape(a.json, PACK_IDS[p.json.pack]);
      arow.marks = `partId=${a.json?.partId} askDoctor=${a.json?.askDoctor}`;
      arow.result = err ? "FAIL" : "pass"; arow.why = err || a.json.head;
    }
    const s = await post("/api/live/summary", { visitId, level: c.level, language: c.language });
    const ok = s.status === 200 && ["have", "next", "watch", "sections"].every((k) => Array.isArray(s.json?.[k]));
    rows.push({ case: "  summary", seconds: s.seconds.toFixed(1), marks: "-", segments: "-", result: ok ? "pass" : "FAIL", why: ok ? (s.json.have[0] || "") : `HTTP ${s.status} ${s.json?.error?.code || s.error || ""}` });
  }
}

const cols = ["case", "seconds", "marks", "segments", "result", "why"];
const head = { case: "case", seconds: "s", marks: "marks", segments: "segs", result: "result", why: "reason" };
const width = Object.fromEntries(cols.map((k) => [k, Math.min(70, Math.max(...[head, ...rows].map((r) => String(r[k] ?? "").length)))]));
for (const r of [head, ...rows]) console.log(cols.map((k) => String(r[k] ?? "").slice(0, 70).padEnd(width[k])).join("  ").trimEnd());
const failed = rows.filter((r) => r.result === "FAIL").length;
console.log(`\n${rows.length - failed} pass, ${failed} fail  base=${BASE}`);
process.exit(failed ? 1 : 0);
