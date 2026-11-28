import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { routes, cleanPrompt, sampleAnswer, bonesNear, voicedSeconds, _resetForTests } from "../routes/live.mjs";

// A local stand-in for Gemini: no test ever reaches a real vendor.
// Every text here is SAMPLE data about the form of the answer, not a medical statement.
const GEMINI_KEY = "test-gemini-key-not-real";
const manifestIds = (name) => new Set(JSON.parse(readFileSync(new URL(`../../frontend/public/anatomy/${name}.manifest.json`, import.meta.url), "utf8")).map((p) => p.id));
const KNEE_IDS = manifestIds("knee"), BODY_IDS = manifestIds("body");

let gemini, app;
const geminiCalls = [], responses = [], logs = [];
const fakes = { prompt: null, answer: null, translate: null, summary: null, transcribe: null };

const step = (body) => {
  const s = body.systemInstruction.parts[0].text;
  return s.startsWith("You read") ? "prompt" : s.startsWith("You transcribe") ? "transcribe" : s.startsWith("You translate") ? "translate" : s.startsWith("You summarise") ? "summary" : "answer";
};
const wrap = (obj) => ({ candidates: [{ content: { parts: [{ text: "thinking about it", thought: true }, { text: JSON.stringify(obj) }] } }] });
const defaults = {
  prompt: (body) => (body && JSON.parse(body.contents[0].parts[0].text).region === "whole body" ? { json: { onTopic: false, marks: [], segments: [], facts: [] } } : { json: { onTopic: true,
    marks: [
      { id: "anterior_cruciate_ligament", kind: "damaged", note: "sample note one" },
      { id: "medial_meniscus", kind: "important", note: "sample note two" },
      { id: "sample_invented_part", kind: "damaged", note: "sample note three" },
      { id: "femur", kind: "intact", note: "sample: kind outside the enum" },
    ],
    segments: [
      { text: "Sample  transcript.", ids: ["anterior_cruciate_ligament", "sample_invented_part", "anterior_cruciate_ligament"] },
      { text: "Sample words nobody said.", ids: ["femur"] },
      { text: "Sample transcript.", ids: ["sample_invented_part"] },
    ],
    facts: [{ head: "Sample head", body: "Sample body." }] } }),
  answer: () => ({ json: { head: "Sample answer", body: "Sample answer body.", partId: "medial_meniscus", askDoctor: false } }),
  summary: () => ({ json: { have: ["Sample have."], next: [], watch: [], sections: [
    { first: 0, last: 1, title: "Sample topic one", said: "Sample restatement one.", partIds: ["anterior_cruciate_ligament", "sample_invented_part"] },
    { first: 2, last: 2, title: "Sample topic two", said: "Sample restatement two.", partIds: [] },
  ] } }),
  transcribe: () => ({ json: { speech: true, text: "  Sample   spoken words. " } }),
  translate: (body) => ({ json: { text: `sample translation of: ${JSON.parse(body.contents[0].parts[0].text).text}` } }),
};

const reply = async (res, out) => {
  if (out.delay) await new Promise((ok) => setTimeout(ok, out.delay));
  res.writeHead(out.status || 200, { "Content-Type": "application/json" });
  res.end(out.raw ?? JSON.stringify(out.json));
};

before(async () => {
  gemini = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw), s = step(body);
      geminiCalls.push({ step: s, url: req.url, key: req.headers["x-goog-api-key"], body });
      const out = (fakes[s] || defaults[s])(body);
      reply(res, out.json ? { ...out, json: out.status && out.status !== 200 ? out.json : wrap(out.json) } : out);
    });
  });
  await new Promise((ok) => gemini.listen(0, ok));
  Object.assign(process.env, { GEMINI_BASE_URL: `http://localhost:${gemini.address().port}/v1beta`, GEMINI_API_KEY: GEMINI_KEY, GEMINI_MODEL: "sample-model" });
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
  for (const s of [gemini, app]) s.close();
  assert.ok(!(JSON.stringify(responses) + logs.join("\n")).includes(GEMINI_KEY), "a key leaked into a response or a log line");
});

beforeEach(() => {
  _resetForTests();
  Object.assign(fakes, { prompt: null, answer: null, translate: null, summary: null, transcribe: null });
  geminiCalls.length = 0;
  process.env.GEMINI_API_KEY = GEMINI_KEY;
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
const prompt = (extra = {}) => api("/api/live/prompt", { visitId: "sample-visit", transcript: "Sample transcript.", region: "left-knee", level: "adult", language: "en", ...extra });
const sentTo = (name) => JSON.parse(geminiCalls.find((c) => c.step === name).body.contents[0].parts[0].text);

test("bad requests get 400 bad_request and never reach a vendor", async () => {
  const cases = [
    {}, { transcript: "   " }, { transcript: "x".repeat(8001) }, { transcript: "ok", level: "expert" }, { transcript: "ok", language: "english please" },
    { transcript: "ok", visitId: "../etc" }, { transcript: "ok", visitId: "x".repeat(65) }, { transcript: "ok", visitId: 7 }, { transcript: "ok", region: "heart" },
    { transcript: "ok", region: 3 }, { transcript: 42 },
  ];
  for (const c of cases) {
    const r = await api("/api/live/prompt", c);
    assert.equal(r.status, 400, JSON.stringify(c).slice(0, 60));
    assert.equal(r.body.error.code, "bad_request");
  }
  assert.equal((await api("/api/live/prompt", null, "[1,2]")).status, 400);
  assert.equal((await api("/api/live/prompt", null, "{not json")).status, 400);
  // readJson (server/lib/http.mjs) destroys the socket on an oversize body, so the client may see a reset instead of the 400.
  const big = await api("/api/live/prompt", null, JSON.stringify({ transcript: "x".repeat(140_000) })).catch((e) => ({ status: e.cause?.code }));
  assert.ok([400, "ECONNRESET", "EPIPE"].includes(big.status), String(big.status));
  assert.equal(geminiCalls.length, 0);
});

test("8000 characters of multi-byte text fit the body limit", async () => {
  assert.equal((await prompt({ transcript: "ü".repeat(8000) })).status, 200);
});

test("happy path: the contract shape, every id from the knee manifest, labels from the manifest", async () => {
  const r = await prompt();
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    region: "left-knee", pack: "knee",
    marks: [
      { id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "damaged", note: "sample note one" },
      { id: "medial_meniscus", label: "Medial meniscus", kind: "important", note: "sample note two" },
    ],
    // Only a sentence that is in the transcript survives, with its made-up and repeated ids removed.
    segments: [{ text: "Sample transcript.", ids: ["anterior_cruciate_ligament"] }],
    facts: [{ head: "Sample head", body: "Sample body." }],
    context: ["femur", "tibia", "fibula", "patella"],
    source: "gemini",
  });
  for (const id of [...r.body.marks.map((m) => m.id), ...r.body.segments.flatMap((x) => x.ids), ...r.body.context]) assert.ok(KNEE_IDS.has(id), id);
  const call = geminiCalls[0], sent = sentTo("prompt");
  assert.equal(call.key, GEMINI_KEY);
  assert.ok(!call.url.includes(GEMINI_KEY));
  assert.equal(call.body.generationConfig.responseMimeType, "application/json");
  assert.equal(call.body.generationConfig.thinkingConfig.thinkingLevel, "LOW");
  assert.equal(typeof call.body.generationConfig.seed, "number");
  // The model is offered exactly the manifest's ids, in the request and in the schema.
  assert.deepEqual(new Set(sent.parts.map((p) => p.id)), KNEE_IDS);
  assert.deepEqual(new Set(call.body.generationConfig.responseJsonSchema.properties.marks.items.properties.id.enum), KNEE_IDS);
  assert.equal(sent.text, "Sample transcript.");
});

test("lumbar spine: ids from the body manifest, discs labelled by level", async () => {
  fakes.prompt = () => ({ json: { onTopic: true, facts: [], segments: [],
    marks: [{ id: "intervertebral_disk_of_fourth_lumbar_vertebra", kind: "damaged", note: "sample" }, { id: "anterior_cruciate_ligament", kind: "damaged", note: "sample: a knee id in a spine visit" }] } });
  const r = await prompt({ region: "lumbar-spine" });
  assert.equal(r.body.pack, "body");
  assert.deepEqual(r.body.marks, [{ id: "intervertebral_disk_of_fourth_lumbar_vertebra", label: "L4-L5 disc", kind: "damaged", note: "sample" }]);
  assert.equal(r.body.context.length, 11);
  for (const id of r.body.context) assert.ok(BODY_IDS.has(id), id);
  assert.deepEqual(sentTo("prompt").parts.filter((p) => /disc$/.test(p.label)).map((p) => p.label), ["L1-L2 disc", "L2-L3 disc", "L3-L4 disc", "L4-L5 disc", "L5-S1 disc"]);
});

test("one mark per structure, damaged outranks important, a kind outside the enum is dropped, notes are capped", async () => {
  fakes.prompt = () => ({ json: { onTopic: true, facts: [], segments: [], marks: [
    { id: "femur", kind: "intact", note: "sample" }, { id: "tibia", kind: "important", note: "sample first" },
    { id: "tibia", kind: "damaged", note: "n".repeat(200) }, { id: "tibia", kind: "important", note: "sample third" },
  ] } });
  const r = await prompt();
  assert.deepEqual(r.body.marks.map((m) => [m.id, m.kind, m.note.length]), [["tibia", "damaged", 80]]);
});

test("off topic: every list empty, whatever else the model returned", async () => {
  fakes.prompt = () => ({ json: { ...defaults.prompt().json, onTopic: false } });
  const r = await prompt({ transcript: "Sample text about the weather." });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.marks, r.body.segments, r.body.facts], [[], [], []]);
});

// The fake answers a whole-body call with nothing unless a test says otherwise, so a region test never
// picks up body marks by accident.
const wholeBody = (body) => JSON.parse(body.contents[0].parts[0].text).region === "whole body";
const SHOULDER = { onTopic: true, facts: [{ head: "Sample head", body: "Sample body." }],
  marks: [{ id: "right_supraspinatus", kind: "damaged", note: "sample" }, { id: "right_sample_invented_muscle", kind: "damaged", note: "sample" }],
  segments: [{ text: "Sample: the shoulder.", ids: ["right_supraspinatus", "right_humerus", "anterior_cruciate_ligament"] }] };
const bodyFake = (onBody, onRegion = defaults.prompt) => (body) => (wholeBody(body) ? { json: onBody } : onRegion(body));

test("no region in the request: knee and spine words pick their region, anything else is looked up on the whole body", async () => {
  assert.equal((await prompt({ region: undefined, transcript: "Sample: your left knee." })).body.region, "left-knee");
  assert.equal((await prompt({ region: "", transcript: "Sample: the knee." })).body.region, "right-knee");
  assert.equal((await prompt({ region: null, transcript: "Sample: the disc at L4-L5." })).body.region, "lumbar-spine");
  geminiCalls.length = 0;
  fakes.prompt = bodyFake(SHOULDER);
  const r = await prompt({ region: null, transcript: "Sample: the shoulder." });
  assert.equal(r.status, 200);
  assert.equal(r.body.region, "body");
  assert.equal(r.body.pack, "body");
  // Ids outside the body pack are dropped, a knee-pack id included; the label is the manifest's.
  assert.deepEqual(r.body.marks, [{ id: "right_supraspinatus", label: "Right supraspinatus", kind: "damaged", note: "sample" }]);
  assert.deepEqual(r.body.segments, [{ text: "Sample: the shoulder.", ids: ["right_supraspinatus", "right_humerus"] }]);
  // The bones around the mark, all from the manifest, nearest first, without the bones of the other side of the body.
  assert.ok(r.body.context.includes("right_scapula") && r.body.context.includes("right_humerus"), r.body.context.join(","));
  assert.ok(!r.body.context.includes("left_scapula") && r.body.context.length <= 30);
  for (const id of r.body.context) assert.ok(BODY_IDS.has(id), id);
  // The whole pack goes to the model as text; the schema leaves the id open, because an enum that long is refused.
  const call = geminiCalls[0], sent = sentTo("prompt");
  assert.equal(geminiCalls.length, 1);
  assert.deepEqual(new Set(sent.parts), BODY_IDS);
  assert.equal(call.body.generationConfig.responseJsonSchema.properties.marks.items.properties.id.enum, undefined);
  // The answer route is offered this visit's structures only.
  fakes.answer = () => ({ json: { head: "Sample", body: "Sample.", partId: "right_supraspinatus", askDoctor: false } });
  const a = await api("/api/live/answer", { visitId: "sample-visit", question: "Sample?" });
  assert.equal(a.body.partId, "right_supraspinatus");
  const offered = geminiCalls.find((c) => c.step === "answer").body.generationConfig.responseJsonSchema.properties.partId.enum;
  assert.ok(offered.includes("right_supraspinatus") && offered.includes("right_scapula") && offered.length < 40, String(offered.length));
});

test("region body is accepted; a body call that names nothing answers empty", async () => {
  const r = await prompt({ region: "body", transcript: "Sample: good morning, take a seat." });
  assert.deepEqual(r.body, { region: "body", pack: "body", marks: [], segments: [], facts: [], context: [], source: "gemini" });
  assert.equal(geminiCalls.length, 1);
});

test("a visit filed under the knee: words about another part of the body are looked up on the whole body", async () => {
  fakes.prompt = bodyFake(SHOULDER, () => ({ json: { onTopic: false, marks: [], segments: [], facts: [] } }));
  const r = await prompt({ region: "left-knee", transcript: "Sample: the shoulder." });
  assert.equal(r.body.region, "body");
  assert.deepEqual(r.body.marks.map((m) => m.id), ["right_supraspinatus"]);
  assert.deepEqual(geminiCalls.map((c) => wholeBody(c.body)), [false, true]);
  // When the knee is what is talked about, the whole body is never asked.
  geminiCalls.length = 0;
  fakes.prompt = bodyFake(SHOULDER);
  assert.equal((await prompt({ region: "left-knee" })).body.region, "left-knee");
  assert.equal(geminiCalls.length, 1);
  // And when the wider look finds nothing either, the answer stays the knee's empty one.
  fakes.prompt = () => ({ json: { onTopic: false, marks: [], segments: [], facts: [] } });
  assert.equal((await prompt({ region: "left-knee", transcript: "Sample: the weather." })).body.region, "left-knee");
});

test("no Gemini key: word rules answer, labelled as a sample, with no facts", async () => {
  delete process.env.GEMINI_API_KEY;
  const r = await prompt({ transcript: "Sample: the front cruciate ligament is partly torn. The medial meniscus is intact. Sample: nice weather." });
  assert.equal(r.status, 200);
  assert.equal(r.body.source, "sample");
  assert.deepEqual(r.body.marks.map((m) => [m.id, m.label, m.kind]), [["anterior_cruciate_ligament", "Anterior cruciate ligament", "damaged"]]);
  assert.deepEqual(r.body.segments, [{ text: "Sample: the front cruciate ligament is partly torn.", ids: ["anterior_cruciate_ligament"] }]);
  assert.deepEqual(r.body.facts, []);
  // No word rules exist for the whole body: nothing is marked rather than guessed.
  assert.deepEqual((await prompt({ region: null, transcript: "Sample: the shoulder." })).body, { region: "body", pack: "body", marks: [], segments: [], facts: [], context: [], source: "sample" });
  const spine = await prompt({ region: "lumbar-spine", transcript: "Sample: there is a herniation at L4-L5." });
  assert.deepEqual(spine.body.marks.map((m) => [m.id, m.label, m.kind]), [["intervertebral_disk_of_fourth_lumbar_vertebra", "L4-L5 disc", "damaged"]]);
  assert.equal(geminiCalls.length, 0);
});

test("cleanPrompt and sampleAnswer never let an id through that the region does not have", () => {
  const parts = [{ id: "femur", label: "Femur" }];
  const out = cleanPrompt({ onTopic: true, marks: [{ id: "__proto__", kind: "damaged", note: "" }, { id: "tibia", kind: "damaged", note: "" }],
    segments: [{ text: "sample", ids: ["tibia", "constructor"] }, { text: "sample", ids: "femur" }, null], facts: "sample" }, parts, "sample");
  assert.deepEqual(out, { marks: [], segments: [], facts: [] });
  assert.deepEqual(cleanPrompt(null, parts, "sample"), { marks: [], segments: [], facts: [] });
  assert.deepEqual(sampleAnswer({ pack: "knee", parts }, "Sample: the ACL is torn and the femur is fractured.").marks.map((m) => m.id), ["femur"]);
});

test("Gemini 500 then success: retried once", async () => {
  let n = 0;
  fakes.prompt = () => (n++ === 0 ? { status: 500, json: { error: { message: "sample" } } } : defaults.prompt());
  const r = await prompt();
  assert.equal(r.status, 200);
  assert.equal(geminiCalls.length, 2);
});

test("Gemini invalid JSON twice: 502 llm_error", async () => {
  fakes.prompt = () => ({ raw: JSON.stringify({ candidates: [{ content: { parts: [{ text: "{not json" }] } }] }) });
  const r = await prompt();
  assert.equal(r.status, 502);
  assert.equal(r.body.error.code, "llm_error");
  assert.equal(geminiCalls.length, 2);
});

test("a Gemini 400 is not retried and its text is not passed on", async () => {
  fakes.prompt = () => ({ status: 400, json: { error: { message: "sample vendor detail" } } });
  const r = await prompt();
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes("sample vendor detail"));
  assert.equal(geminiCalls.length, 1);
});

test("Gemini too slow: 504 timeout", async () => {
  process.env.LIVE_LLM_TIMEOUT_MS = "50";
  fakes.prompt = () => ({ ...defaults.prompt(), delay: 300 });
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
  await prompt({ transcript: "Sample visit text." });
  const r = await answer({ partId: "femur" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { head: "Sample answer", body: "Sample answer body.", partId: "medial_meniscus", askDoctor: false, sources: [] });
  const sent = JSON.parse(geminiCalls.find((c) => c.step === "answer").body.contents[0].parts[0].text);
  assert.equal(sent.visit.text, "Sample visit text.");
  assert.equal(sent.visit.region, "left-knee");
  assert.equal(sent.lookingAt, "femur");
  assert.deepEqual(sent.visit.marks.map((m) => m.id), ["anterior_cruciate_ligament", "medial_meniscus"]);
});

test("answer: an invented partId becomes null, 'none' keeps the part the patient is on", async () => {
  await prompt();
  fakes.answer = () => ({ json: { head: "Sample", body: "Sample.", partId: "sample_invented_part", askDoctor: false } });
  assert.equal((await answer({ partId: "femur" })).body.partId, null);
  fakes.answer = () => ({ json: { head: "Sample", body: "Sample.", partId: "none", askDoctor: false } });
  assert.equal((await answer({ partId: "femur" })).body.partId, "femur");
  assert.equal((await answer({ partId: "sample_invented_part" })).body.partId, null);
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
    { from: 0, to: 12.5, title: "Sample topic one", said: "Sample restatement one.", partIds: ["anterior_cruciate_ligament"] },
    { from: 40, to: 40, title: "Sample topic two", said: "Sample restatement two.", partIds: [] },
  ] });
  const sent = JSON.parse(geminiCalls.find((c) => c.step === "summary").body.contents[0].parts[0].text);
  assert.deepEqual(sent.visit.segments, [{ n: 0, text: "Sample segment zero." }, { n: 1, text: "Sample segment one." }, { n: 2, text: "Sample segment two." }]);
  assert.ok(!JSON.stringify(sent).includes("12.5"));
});

test("summary without segments: from and to are null", async () => {
  await prompt({ transcript: "Sample visit." });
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

// ---- transcribe ----

const transcribe = async (bytes, query = "") => {
  const res = await fetch(`http://localhost:${app.address().port}/api/live/transcribe${query}`, { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: bytes });
  const out = { status: res.status, body: await res.json() };
  responses.push(out);
  return out;
};
const SECOND = 48_000; // bytes of 16-bit mono PCM at 24 kHz
// A 200 Hz tone that comes and goes four times a second stands in for a voice; no test sends real speech.
// steady: the same tone without the pauses, like a hum or a hiss.
const tone = (bytes, level = 0.2, steady = false) => {
  const b = Buffer.alloc(bytes);
  for (let i = 0; i + 1 < bytes; i += 2) { const t = i / 2 / 24_000; b.writeInt16LE(Math.round(Math.sin(t * 2 * Math.PI * 200) * level * 32767 * (steady || t * 4 % 1 < 0.5 ? 1 : 0)), i); }
  return b;
};

test("transcribe: one phrase of PCM goes to Gemini as a WAV file, and its words come back", async () => {
  const r = await transcribe(tone(SECOND + 1));
  assert.deepEqual(r, { status: 200, body: { text: "Sample spoken words." } });
  const parts = geminiCalls[0].body.contents[0].parts, audio = Buffer.from(parts[0].inlineData.data, "base64");
  assert.equal(parts[0].inlineData.mimeType, "audio/wav");
  assert.equal(audio.subarray(0, 4).toString() + audio.subarray(8, 12).toString(), "RIFFWAVE");
  assert.equal(audio.readUInt32LE(24), 24_000);
  // An odd trailing byte is half a sample: dropped, so the header's length matches the data.
  assert.equal(audio.readUInt32LE(40), SECOND);
  assert.equal(audio.length, 44 + SECOND);
});

test("transcribe: too little audio answers empty without Gemini; too much is refused; no key 503; a slow model 504", async () => {
  assert.deepEqual((await transcribe(tone(4000))).body, { text: "" });
  // Silence and a faint hum never reach the model: it would write words nobody said.
  assert.deepEqual((await transcribe(Buffer.alloc(SECOND * 3))).body, { text: "" });
  assert.deepEqual((await transcribe(tone(SECOND * 3, 0.002))).body, { text: "" });
  assert.deepEqual((await transcribe(tone(SECOND * 3, 0.2, true))).body, { text: "" }, "a loud steady hum is not a voice");
  const heard = voicedSeconds(tone(SECOND));
  assert.ok(heard > 0.4 && heard < 0.6, String(heard)); // the tone is on for half of each quarter second
  const big = await transcribe(Buffer.alloc(SECOND * 15 + 2)).catch((e) => ({ status: e.cause?.code }));
  assert.ok([413, "ECONNRESET", "EPIPE", "UND_ERR_SOCKET"].includes(big.status), String(big.status));
  assert.equal(geminiCalls.length, 0);
  // Loud noise does reach the model; when it says nobody spoke, whatever text it wrote is dropped.
  fakes.transcribe = () => ({ json: { speech: false, text: "Sample words nobody said." } });
  assert.deepEqual((await transcribe(tone(SECOND))).body, { text: "" });
  delete process.env.GEMINI_API_KEY;
  assert.equal((await transcribe(tone(SECOND))).status, 503);
  process.env.GEMINI_API_KEY = GEMINI_KEY;
  process.env.LIVE_TRANSCRIBE_TIMEOUT_MS = "50";
  fakes.transcribe = () => ({ json: { speech: true, text: "late" }, delay: 300 });
  try { assert.equal((await transcribe(tone(SECOND))).body.error.code, "timeout"); } finally { delete process.env.LIVE_TRANSCRIBE_TIMEOUT_MS; }
});
