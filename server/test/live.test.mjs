import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { routes, _resetForTests } from "../routes/live.mjs";

// Local stand-ins for Gemini and F13: no test ever reaches a real vendor.
// Every text and structure name here is SAMPLE data about the form of the answer, not a medical statement.
const GEMINI_KEY = "test-gemini-key-not-real", F13_KEY = "test-f13-key-not-real";
const ANTERIOR = "anterior view of the human knee joint, labelled";
const LATERAL = "lateral view of the human knee joint, labelled";
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
<g data-part="femur"><!--Femur--><path d="M0 0"/></g>
<g data-part="anterior-cruciate-ligament"><!--Anterior cruciate ligament--><path d="M0 0"/></g>
<g data-part="anterior-cruciate-ligament"><!--Anterior cruciate ligament--><path d="M1 1"/></g>
<g data-part="medial-meniscus"><path d="M0 0"/></g>
<g data-part="__proto__"><!--Sample bad id--><path d="M0 0"/></g>
<g data-part="constructor"><!--<b>Sample</b>--><path d="M0 0"/></g>
</svg>`;
const PART_IDS = ["femur", "anterior-cruciate-ligament", "medial-meniscus", "constructor"];

let gemini, f13, app;
const geminiCalls = [], f13Calls = [], responses = [], logs = [];
const fakes = { step1: null, map: null, answer: null, translate: null, summary: null, f13: null };

const step = (body) => {
  const s = body.systemInstruction.parts[0].text;
  return s.startsWith("You turn") ? "step1" : s.startsWith("You match") ? "map" : s.startsWith("You translate") ? "translate" : s.startsWith("You summarise") ? "summary" : "answer";
};
const wrap = (obj) => ({ candidates: [{ content: { parts: [{ text: "thinking about it", thought: true }, { text: JSON.stringify(obj) }] } }] });
const defaults = {
  step1: () => ({ json: { aboutKnee: true, view: "anterior",
    findings: [
      { structure: "Anterior cruciate ligament", kind: "damaged", note: "sample note one" },
      { structure: "ACL-sample-alias", kind: "important", note: "sample note two" },
      { structure: "Sample structure not drawn", kind: "damaged", note: "sample note three" },
      { structure: "Femur", kind: "intact", note: "sample: kind outside the enum" },
    ],
    facts: [{ head: "Sample head", body: "Sample body." }] } }),
  map: (body) => {
    const asked = JSON.parse(body.contents[0].parts[0].text).findings;
    return { json: { matches: asked.map((f) => ({ finding: f.finding, partId: f.structure === "ACL-sample-alias" ? "medial-meniscus" : "none" })) } };
  },
  answer: () => ({ json: { head: "Sample answer", body: "Sample answer body.", partId: "medial-meniscus", askDoctor: false } }),
  summary: () => ({ json: { have: ["Sample have."], next: [], watch: [], sections: [
    { first: 0, last: 1, title: "Sample topic one", said: "Sample restatement one.", partIds: ["anterior-cruciate-ligament", "sample-invented-part"] },
    { first: 2, last: 2, title: "Sample topic two", said: "Sample restatement two.", partIds: [] },
  ] } }),
  translate: (body) => ({ json: { text: `sample translation of: ${JSON.parse(body.contents[0].parts[0].text).text}` } }),
  f13: () => ({ json: { choices: [{ message: { content: SVG } }] } }),
};

const reply = async (res, out) => {
  if (out.delay) await new Promise((ok) => setTimeout(ok, out.delay));
  res.writeHead(out.status || 200, { "Content-Type": "application/json" });
  res.end(out.raw ?? JSON.stringify(out.json));
};
const server = (handle) => http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => handle(req, JSON.parse(raw), res));
});

before(async () => {
  gemini = server((req, body, res) => {
    const s = step(body);
    geminiCalls.push({ step: s, url: req.url, key: req.headers["x-goog-api-key"], body });
    const out = (fakes[s] || defaults[s])(body);
    reply(res, out.json ? { ...out, json: out.status && out.status !== 200 ? out.json : wrap(out.json) } : out);
  });
  f13 = server((req, body, res) => {
    f13Calls.push({ at: Date.now(), url: req.url, auth: req.headers.authorization, request: body.messages[0].content });
    reply(res, (fakes.f13 || defaults.f13)(body.messages[0].content));
  });
  await Promise.all([gemini, f13].map((s) => new Promise((ok) => s.listen(0, ok))));
  Object.assign(process.env, {
    GEMINI_BASE_URL: `http://localhost:${gemini.address().port}/v1beta`, GEMINI_API_KEY: GEMINI_KEY, GEMINI_MODEL: "sample-model",
    F13_BASE_URL: `http://localhost:${f13.address().port}/v1`, F13_API_KEY: F13_KEY,
  });
  delete process.env.LIVE_LLM_TIMEOUT_MS;
  for (const k of ["log", "warn", "error"]) { const orig = console[k]; console[k] = (...a) => { logs.push(a.join(" ")); if (k === "error") orig(...a); }; }
  app = http.createServer((req, res) => {
    const handler = routes[`${req.method} ${new URL(req.url, "http://x").pathname}`];
    if (handler) return handler(req, res);
    res.writeHead(404); res.end("{}");
  });
  await new Promise((ok) => app.listen(0, ok));
});

after(() => {
  for (const s of [gemini, f13, app]) s.close();
  const all = JSON.stringify(responses) + logs.join("\n");
  assert.ok(!all.includes(GEMINI_KEY) && !all.includes(F13_KEY), "a key leaked into a response or a log line");
});

beforeEach(() => {
  _resetForTests();
  Object.assign(fakes, { step1: null, map: null, answer: null, translate: null, summary: null, f13: null });
  geminiCalls.length = 0; f13Calls.length = 0;
  process.env.GEMINI_API_KEY = GEMINI_KEY; process.env.F13_API_KEY = F13_KEY;
  delete process.env.LIVE_LLM_TIMEOUT_MS;
});

const api = async (path, body, raw) => {
  const res = await fetch(`http://localhost:${app.address().port}${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: raw ?? JSON.stringify(body),
  });
  const out = { status: res.status, body: await res.json() };
  responses.push(out);
  return out;
};
const prompt = (extra = {}) => api("/api/live/prompt", { visitId: "sample-visit", transcript: "Sample transcript.", level: "adult", language: "en", ...extra });

test("bad requests get 400 bad_request and never reach a vendor", async () => {
  const cases = [
    {}, { transcript: "   " }, { transcript: "x".repeat(8001) }, { transcript: "ok", level: "expert" }, { transcript: "ok", language: "english please" },
    { transcript: "ok", visitId: "../etc" }, { transcript: "ok", visitId: "x".repeat(65) }, { transcript: "ok", visitId: 7 }, { transcript: "ok", source: "photo" },
    { transcript: 42 },
  ];
  for (const c of cases) {
    const r = await api("/api/live/prompt", c);
    assert.equal(r.status, 400, JSON.stringify(c).slice(0, 60));
    assert.equal(r.body.error.code, "bad_request");
  }
  assert.equal((await api("/api/live/prompt", null, "[1,2]")).status, 400);
  assert.equal((await api("/api/live/prompt", null, "{not json")).status, 400);
  // readJson (server/lib/http.mjs) destroys the socket on an oversize body, so the client may see a reset instead of the 400.
  const big = await api("/api/live/prompt", null, JSON.stringify({ transcript: "x".repeat(70_000) })).catch((e) => ({ status: e.cause?.code }));
  assert.ok([400, "ECONNRESET", "EPIPE"].includes(big.status), String(big.status));
  assert.equal(geminiCalls.length + f13Calls.length, 0);
});

test("8000 characters of multi-byte text fit the body limit", async () => {
  const r = await prompt({ transcript: "ü".repeat(8000) });
  assert.equal(r.status, 200);
});

test("no Gemini key: a labelled sample answer; no F13 key: 503 no_key", async () => {
  delete process.env.GEMINI_API_KEY;
  const r = await prompt();
  assert.equal(r.status, 200);
  assert.equal(r.body.source, "sample");
  assert.equal(r.body.input, "transcript");
  assert.equal(f13Calls.length, 0);
  process.env.GEMINI_API_KEY = GEMINI_KEY;
  delete process.env.F13_API_KEY;
  assert.equal((await prompt()).status, 503);
  assert.equal(geminiCalls.length, 0);
});

test("happy path: the contract shape, and marks only on real data-part ids", async () => {
  const r = await prompt();
  assert.equal(r.status, 200);
  const b = r.body;
  assert.equal(b.f13Prompt, ANTERIOR);
  assert.deepEqual(b.marks, [
    { partId: "anterior-cruciate-ligament", kind: "damaged", note: "sample note one" },
    { partId: "medial-meniscus", kind: "important", note: "sample note two" },
  ]);
  for (const m of b.marks) assert.ok(PART_IDS.includes(m.partId));
  assert.deepEqual(b.unmatched, [{ structure: "Sample structure not drawn", kind: "damaged", note: "sample note three" }]);
  assert.deepEqual(b.facts, [{ head: "Sample head", body: "Sample body." }]);
  // The vendor's own label when the SVG has one, otherwise the id in words; nothing invented.
  assert.deepEqual(b.atlasNames, { "anterior-cruciate-ligament": "Anterior cruciate ligament", "medial-meniscus": "Medial meniscus" });
  assert.deepEqual(b.parts.map((p) => p.id), PART_IDS);
  assert.equal(b.parts.find((p) => p.id === "constructor").label, "bSample/b");
  assert.equal(b.svg, SVG);
  assert.equal(b.offTopic, false);
  assert.equal(b.source, "gemini");
  assert.equal(b.input, "transcript");
  assert.equal(b.labelLanguage, "en");
  assert.equal(typeof b.seconds.total, "number");
  // The F13 request is normal anatomy only, and the vendor got the keys the right way.
  assert.equal(f13Calls[0].request, ANTERIOR);
  assert.equal(f13Calls[0].auth, `Bearer ${F13_KEY}`);
  assert.equal(geminiCalls[0].key, GEMINI_KEY);
  assert.ok(!geminiCalls[0].url.includes(GEMINI_KEY));
  assert.equal(geminiCalls[0].body.generationConfig.responseMimeType, "application/json");
  assert.equal(geminiCalls[0].body.generationConfig.thinkingConfig.thinkingLevel, "LOW");
  assert.equal(typeof geminiCalls[0].body.generationConfig.seed, "number");
});

test("the second call is asked only about unmatched findings, with the real part list", async () => {
  await prompt();
  const map = geminiCalls.find((c) => c.step === "map");
  const sent = JSON.parse(map.body.contents[0].parts[0].text);
  assert.deepEqual(sent.findings.map((f) => f.structure), ["ACL-sample-alias", "Sample structure not drawn"]);
  assert.deepEqual(sent.parts.map((p) => p.id), PART_IDS);
});

test("no second call when every finding matches a part by name", async () => {
  fakes.step1 = () => ({ json: { aboutKnee: true, view: "anterior", findings: [{ structure: "Medial meniscus", kind: "damaged", note: "sample" }], facts: [] } });
  const r = await prompt();
  assert.deepEqual(r.body.marks, [{ partId: "medial-meniscus", kind: "damaged", note: "sample" }]);
  assert.equal(geminiCalls.filter((c) => c.step === "map").length, 0);
});

test("only what the model returned as a finding is marked; a kind outside the enum is dropped", async () => {
  fakes.step1 = () => ({ json: { aboutKnee: true, view: "anterior", facts: [], findings: [
    { structure: "Femur", kind: "intact", note: "sample" }, { structure: "Femur", kind: "normal", note: "sample" },
    { structure: "Anterior cruciate ligament", kind: "damaged", note: "n".repeat(200) },
  ] } });
  const r = await prompt();
  assert.equal(r.body.marks.length, 1);
  assert.equal(r.body.marks[0].partId, "anterior-cruciate-ligament");
  assert.equal(r.body.marks[0].note.length, 80);
  assert.ok(!r.body.marks.some((m) => m.partId === "femur"));
  assert.deepEqual(r.body.unmatched, []);
});

test("a part id the matching call makes up is never marked", async () => {
  fakes.map = (body) => ({ json: { matches: JSON.parse(body.contents[0].parts[0].text).findings.map((f) => ({ finding: f.finding, partId: "sample-invented-part" })) } });
  const r = await prompt();
  assert.deepEqual(r.body.marks.map((m) => m.partId), ["anterior-cruciate-ligament"]);
  assert.equal(r.body.unmatched.length, 2);
});

test("off topic: offTopic true, empty marks and facts, and no F13 call", async () => {
  fakes.step1 = () => ({ json: { aboutKnee: false, view: "anterior", findings: [{ structure: "Femur", kind: "damaged", note: "sample" }], facts: [{ head: "x", body: "y" }] } });
  const r = await prompt({ transcript: "Sample text about the weather." });
  assert.equal(r.status, 200);
  assert.equal(r.body.offTopic, true);
  assert.equal(r.body.f13Prompt, "");
  assert.deepEqual([r.body.marks, r.body.facts, r.body.atlasNames], [[], [], {}]);
  assert.equal(f13Calls.length, 0);
});

test("F13 fails on the chosen view: one fallback to the known-good request, marks resolved on it", async () => {
  fakes.step1 = () => ({ json: { aboutKnee: true, view: "lateral", findings: [{ structure: "Femur", kind: "important", note: "sample" }], facts: [] } });
  fakes.f13 = (request) => (request === LATERAL ? { status: 502, json: { error: { code: "generation_failed", message: "sample" } } } : defaults.f13());
  const r = await prompt();
  assert.equal(r.status, 200);
  assert.deepEqual(f13Calls.map((c) => c.request), [LATERAL, ANTERIOR]);
  assert.equal(r.body.f13Prompt, ANTERIOR);
  assert.deepEqual(r.body.marks, [{ partId: "femur", kind: "important", note: "sample" }]);
  // Two F13 starts in a row stay under 2 requests a second.
  assert.ok(f13Calls[1].at - f13Calls[0].at >= 450);
});

test("a drawing without data-part groups also takes the fallback; both failing still answers, with nothing marked", async () => {
  fakes.f13 = () => ({ json: { choices: [{ message: { content: "<svg><path d='M0 0'/></svg>" } }] } });
  const r = await prompt();
  assert.equal(r.status, 200);
  assert.equal(f13Calls.length, 2);
  assert.deepEqual(r.body.marks, []);
  assert.equal(r.body.unmatched.length, 3);
  assert.equal(r.body.f13Error.code, "f13_error");
  assert.equal(r.body.svg, "");
});

test("F13 cache: the same view is fetched once", async () => {
  await prompt();
  await prompt({ visitId: "sample-visit-2" });
  assert.equal(f13Calls.length, 1);
});

test("Gemini 500 then success: retried once", async () => {
  let n = 0;
  fakes.step1 = () => (n++ === 0 ? { status: 500, json: { error: { message: "sample" } } } : defaults.step1());
  const r = await prompt();
  assert.equal(r.status, 200);
  assert.equal(geminiCalls.filter((c) => c.step === "step1").length, 2);
});

test("Gemini invalid JSON twice: 502 llm_error", async () => {
  fakes.step1 = () => ({ raw: JSON.stringify({ candidates: [{ content: { parts: [{ text: "{not json" }] } }] }) });
  const r = await prompt();
  assert.equal(r.status, 502);
  assert.equal(r.body.error.code, "llm_error");
  assert.equal(geminiCalls.length, 2);
  assert.equal(f13Calls.length, 0);
});

test("a Gemini 400 is not retried and its text is not passed on", async () => {
  fakes.step1 = () => ({ status: 400, json: { error: { message: "sample vendor detail" } } });
  const r = await prompt();
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes("sample vendor detail"));
  assert.equal(geminiCalls.length, 1);
});

test("Gemini too slow: 504 timeout", async () => {
  process.env.LIVE_LLM_TIMEOUT_MS = "50";
  fakes.step1 = () => ({ ...defaults.step1(), delay: 300 });
  const r = await prompt();
  assert.equal(r.status, 504);
  assert.equal(r.body.error.code, "timeout");
});

test("missing GEMINI_MODEL: a clear error naming the variable", async () => {
  const model = process.env.GEMINI_MODEL;
  delete process.env.GEMINI_MODEL;
  try {
    const r = await prompt();
    assert.equal(r.status, 503);
    assert.match(r.body.error.message, /GEMINI_MODEL/);
  } finally { process.env.GEMINI_MODEL = model; }
});

// ---- answer ----

const answer = (extra = {}) => api("/api/live/answer", { visitId: "sample-visit", question: "Sample question?", partId: null, level: "adult", language: "en", ...extra });

test("answer: 404 no_visit without a prompt call for the visit, 400 for a bad request", async () => {
  const r = await answer();
  assert.equal(r.status, 404);
  assert.equal(r.body.error.code, "no_visit");
  assert.equal((await answer({ visitId: "" })).status, 400);
  assert.equal((await answer({ question: "q".repeat(501) })).status, 400);
  assert.equal((await answer({ partId: 3 })).status, 400);
  assert.equal(geminiCalls.length, 0);
});

test("answer: happy path, grounded in the stored visit", async () => {
  await prompt({ source: "report", transcript: "Sample report text." });
  const r = await answer({ partId: "femur" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { head: "Sample answer", body: "Sample answer body.", partId: "medial-meniscus", askDoctor: false, sources: [] });
  const sent = JSON.parse(geminiCalls.find((c) => c.step === "answer").body.contents[0].parts[0].text);
  assert.equal(sent.visit.text, "Sample report text.");
  assert.equal(sent.visit.source, "report");
  assert.equal(sent.lookingAt, "femur");
  assert.deepEqual(sent.visit.marks.map((m) => m.partId), ["anterior-cruciate-ligament", "medial-meniscus"]);
});

test("answer: an invented partId becomes null, 'none' keeps the part the patient is on", async () => {
  await prompt();
  fakes.answer = () => ({ json: { head: "Sample", body: "Sample.", partId: "sample-invented-part", askDoctor: false } });
  assert.equal((await answer({ partId: "femur" })).body.partId, null);
  fakes.answer = () => ({ json: { head: "Sample", body: "Sample.", partId: "none", askDoctor: false } });
  assert.equal((await answer({ partId: "femur" })).body.partId, "femur");
  assert.equal((await answer({ partId: "sample-invented-part" })).body.partId, null);
});

test("answer: askDoctor passes through as a boolean, and over-long text is trimmed", async () => {
  await prompt();
  fakes.answer = () => ({ json: { head: "h".repeat(200), body: "b".repeat(2000), partId: "femur", askDoctor: true } });
  const r = await answer();
  assert.equal(r.body.askDoctor, true);
  assert.equal(r.body.head.length, 60);
  assert.equal(r.body.body.length, 400);
  fakes.answer = () => ({ json: { head: "Sample", body: "Sample.", partId: "femur", askDoctor: "yes" } });
  assert.equal((await answer()).body.askDoctor, false);
});

test("an empty visitId is allowed for the prompt but stores nothing", async () => {
  assert.equal((await prompt({ visitId: "" })).status, 200);
  assert.equal((await answer({ visitId: "sample-visit" })).status, 404);
});

// ---- translate ----

const translate = (extra = {}) => api("/api/live/translate", { visitId: "sample-visit", text: "Sample sentence.", from: "de", to: "tr", ...extra });

test("translate: one sentence, machine: true, cached when it repeats", async () => {
  const r = await translate();
  assert.deepEqual(r, { status: 200, body: { text: "sample translation of: Sample sentence.", machine: true } });
  assert.deepEqual(JSON.parse(geminiCalls[0].body.contents[0].parts[0].text), { from: "de", to: "tr", text: "Sample sentence." });
  await translate();
  assert.equal(geminiCalls.length, 1);
});

test("translate: same language returns the text unchanged without Gemini; empty from means detect", async () => {
  assert.deepEqual((await translate({ from: "de", to: "DE" })).body, { text: "Sample sentence.", machine: true });
  assert.equal(geminiCalls.length, 0);
  assert.equal((await translate({ from: "" })).status, 200);
  assert.equal(JSON.parse(geminiCalls[0].body.contents[0].parts[0].text).from, "");
});

test("translate: bad requests get 400, no key 503, a slow model 504", async () => {
  for (const c of [{ text: "" }, { text: "x".repeat(1001) }, { to: "" }, { to: "not a code" }, { from: 5 }, { visitId: "../x" }]) {
    assert.equal((await translate(c)).status, 400, JSON.stringify(c).slice(0, 40));
  }
  assert.equal(geminiCalls.length, 0);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await translate()).status, 503);
  process.env.GEMINI_API_KEY = GEMINI_KEY;
  process.env.LIVE_TRANSLATE_TIMEOUT_MS = "50";
  fakes.translate = () => ({ json: { text: "late" }, delay: 300 });
  try { assert.equal((await translate({ text: "Another sample." })).body.error.code, "timeout"); }
  finally { delete process.env.LIVE_TRANSLATE_TIMEOUT_MS; }
  fakes.translate = () => ({ status: 503, json: { error: { message: "sample" } } });
  assert.equal((await translate({ text: "A third sample." })).status, 502);
});

// ---- summary and segments ----

const SEGMENTS = [{ t: 0, text: "Sample segment zero." }, { t: 12.5, text: "Sample segment one." }, { t: 40, text: "Sample segment two." }];
const summary = (extra = {}) => api("/api/live/summary", { visitId: "sample-visit", level: "adult", language: "en", ...extra });

test("prompt: segments are validated, and joined as the transcript when it is empty", async () => {
  for (const segments of [[{ t: -1, text: "x" }], [{ t: 5, text: "a" }, { t: 2, text: "b" }], [{ t: 1, text: "" }], [{ t: "1", text: "a" }],
    Array.from({ length: 401 }, (_, i) => ({ t: i, text: "a" })), [{ t: 1, text: "x".repeat(1001) }], "nope",
    Array.from({ length: 9 }, (_, i) => ({ t: i, text: "x".repeat(1000) }))]) {
    assert.equal((await prompt({ transcript: "", segments })).status, 400, JSON.stringify(segments).slice(0, 50));
  }
  assert.equal(geminiCalls.length, 0);
  assert.equal((await prompt({ transcript: "", segments: SEGMENTS })).status, 200);
  assert.equal(JSON.parse(geminiCalls[0].body.contents[0].parts[0].text).text, "Sample segment zero. Sample segment one. Sample segment two.");
});

test("summary: 404 without a stored visit, 400 without visitId", async () => {
  assert.equal((await summary()).body.error.code, "no_visit");
  assert.equal((await summary({ visitId: "" })).status, 400);
  assert.equal(geminiCalls.length, 0);
});

test("summary with segments: times come from the stored segments, never from the model; invented part ids dropped", async () => {
  await prompt({ transcript: "", segments: SEGMENTS });
  const r = await summary();
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { have: ["Sample have."], next: [], watch: [], sections: [
    { from: 0, to: 12.5, title: "Sample topic one", said: "Sample restatement one.", partIds: ["anterior-cruciate-ligament"] },
    { from: 40, to: 40, title: "Sample topic two", said: "Sample restatement two.", partIds: [] },
  ] });
  const sent = JSON.parse(geminiCalls.find((c) => c.step === "summary").body.contents[0].parts[0].text);
  assert.deepEqual(sent.visit.segments, [{ n: 0, text: "Sample segment zero." }, { n: 1, text: "Sample segment one." }, { n: 2, text: "Sample segment two." }]);
  assert.ok(!JSON.stringify(sent).includes("12.5"));
});

test("summary without segments: from and to are null", async () => {
  await prompt({ source: "report", transcript: "Sample report." });
  const r = await summary();
  assert.deepEqual(r.body.sections.map((x) => [x.from, x.to]), [[null, null], [null, null]]);
});

test("summary: out-of-range, reversed or overlapping indexes give null times; lengths are capped", async () => {
  await prompt({ transcript: "", segments: SEGMENTS });
  fakes.summary = () => ({ json: { have: ["h".repeat(500), ...Array(10).fill("sample")], next: [""], watch: [], sections: [
    { first: 0, last: 9, title: "t".repeat(100), said: "s".repeat(1000), partIds: [] },
    { first: 1, last: 0, title: "Sample reversed", said: "x", partIds: [] },
    { first: 1, last: 1, title: "Sample ok", said: "x", partIds: [] },
    { first: 1, last: 2, title: "Sample overlap", said: "x", partIds: [] },
    { first: 0.5, last: 2, title: "Sample fraction", said: "x", partIds: [] },
  ] } });
  const r = await summary();
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.sections.map((x) => [x.title.slice(0, 15), x.from, x.to]),
    [["ttttttttttttttt", null, null], ["Sample reversed", null, null], ["Sample ok", 12.5, 12.5], ["Sample overlap", null, null], ["Sample fraction", null, null]]);
  assert.equal(r.body.sections[0].title.length, 60);
  assert.equal(r.body.sections[0].said.length, 300);
  assert.equal(r.body.have.length, 6);
  assert.equal(r.body.have[0].length, 200);
  assert.deepEqual(r.body.next, []);
});

test("summary: a slow model gives 504", async () => {
  await prompt();
  process.env.LIVE_SUMMARY_TIMEOUT_MS = "50";
  fakes.summary = () => ({ ...defaults.summary(), delay: 300 });
  try { assert.equal((await summary()).status, 504); } finally { delete process.env.LIVE_SUMMARY_TIMEOUT_MS; }
});
