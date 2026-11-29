import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const fake = { answer: null, answerStatus: 200, answerDelayMs: 0, sources: [], sourcesStatus: 200, asked: [], gemini: [], gradium: [] };
let up, app, mod;

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url));
  if (u.hostname === "generativelanguage.googleapis.com") {
    fake.gemini.push(JSON.parse(init.body));
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ speech: true, text: "Will it heal by itself?" }) }] } }] });
  }
  if (u.hostname !== "api.gradium.ai") return realFetch(url, init);
  fake.gradium.push({ path: u.pathname, body: init.body });
  if (u.pathname === "/api/speech/tts") return new Response(Buffer.from("RIFFfakewav"), { status: 200 });
  return new Response("", { status: 404 });
};

beforeEach(() => {
  Object.assign(fake, {
    answer: { head: "A partial ACL tear can settle without surgery.", body: "Many people do well with physiotherapy. Your doctor will check how stable the knee feels.", partId: "anterior_cruciate_ligament", askDoctor: false, sources: [{ title: "NHS: knee ligament injury", url: "https://www.nhs.uk/conditions/knee-ligament-injury/" }] },
    answerStatus: 200, answerDelayMs: 0, sourcesStatus: 200, asked: [], gemini: [], gradium: [],
    sources: [{ title: "Mayo Clinic: ACL injury", url: "https://www.mayoclinic.org/acl" }, { title: "NHS again", url: "https://www.nhs.uk/conditions/knee-ligament-injury/" }, { title: "MedlinePlus", url: "https://medlineplus.gov/acl" }],
  });
});

before(async () => {
  up = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url, "http://x");
      fake.asked.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), body: raw ? JSON.parse(raw) : null });
      const reply = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
      if (url.pathname === "/api/live/answer") return setTimeout(() => reply(fake.answerStatus, fake.answer), fake.answerDelayMs);
      if (url.pathname === "/api/sources") return reply(fake.sourcesStatus, fake.sources);
      reply(404, {});
    });
  });
  await new Promise((ok) => up.listen(0, ok));
  process.env.ASSISTANT_UPSTREAM = `http://localhost:${up.address().port}`;
  process.env.GEMINI_API_KEY = "test-key";
  process.env.GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
  process.env.GRADIUM_API_KEY = "test-key";
  mod = await import("../routes/assistant.mjs");
  const voice = await import("../routes/voice.mjs");
  const live = await import("../routes/live.mjs");
  const routes = { ...mod.routes, ...voice.routes, ...live.routes };
  app = http.createServer((req, res) => {
    const handler = routes[`${req.method} ${new URL(req.url, "http://x").pathname}`];
    if (handler) return handler(req, res);
    res.writeHead(404); res.end("{}");
  });
  await new Promise((ok) => app.listen(0, ok));
});

after(() => { up.close(); app.close(); globalThis.fetch = realFetch; });

const base = () => `http://localhost:${app.address().port}`;
const ask = (body) => realFetch(`${base()}/api/assistant`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("a question gets the answer, merged sources and a reading text", async () => {
  const board = { headline: "The ligament", steps: [{ text: "What it does", partIds: [] }, { text: "What the scan shows", partIds: [] }] };
  fake.answer.board = board;
  const r = await ask({ visitId: "v1", question: "Will it heal by itself?", partId: "anterior_cruciate_ligament", diagnosis: "partial ACL tear", level: "senior" });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.head, fake.answer.head);
  assert.equal(j.partId, "anterior_cruciate_ligament");
  assert.equal(j.askDoctor, false);
  assert.deepEqual(j.board, board);
  assert.deepEqual(j.sources.map((s) => s.url), ["https://www.nhs.uk/conditions/knee-ligament-injury/", "https://www.mayoclinic.org/acl", "https://medlineplus.gov/acl"]);
  assert.equal(j.speech, `${fake.answer.head} ${fake.answer.body}`);
  const answerCall = fake.asked.find((c) => c.path === "/api/live/answer");
  assert.deepEqual(answerCall.body, { visitId: "v1", question: "Will it heal by itself?", partId: "anterior_cruciate_ligament", level: "senior", language: "en" });
  assert.equal(fake.asked.find((c) => c.path === "/api/sources").query.diagnosis, "partial ACL tear");
});

test("answer and sources are asked at the same time", async () => {
  fake.answerDelayMs = 300;
  const r = await ask({ question: "Why does it swell?", diagnosis: "partial ACL tear" });
  assert.equal(r.status, 200);
  assert.deepEqual(fake.asked.map((c) => c.path).sort(), ["/api/live/answer", "/api/sources"]);
});

test("no diagnosis: sources come only from the answer", async () => {
  const j = await (await ask({ question: "Can I run?" })).json();
  assert.deepEqual(j.sources.map((s) => s.url), ["https://www.nhs.uk/conditions/knee-ligament-injury/"]);
  assert.ok(!fake.asked.some((c) => c.path === "/api/sources"));
});

test("a failing sources call still gives the answer", async () => {
  fake.sourcesStatus = 500;
  const r = await ask({ question: "Can I run?", diagnosis: "partial ACL tear" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).sources.length, 1);
});

test("fixture sources keep their sample label", async () => {
  fake.answer.sources = [];
  fake.sources = [{ title: "Fixture page", url: "https://example.org/acl", sample: true }];
  const j = await (await ask({ question: "Can I run?", diagnosis: "partial ACL tear" })).json();
  assert.deepEqual(j.sources, [{ title: "Fixture page", url: "https://example.org/acl", sample: true }]);
});

test("non-https or broken sources are dropped", async () => {
  fake.answer.sources = [{ title: "x", url: "javascript:alert(1)" }, null, { url: "http://plain.example" }];
  fake.sources = [];
  const j = await (await ask({ question: "Can I run?", diagnosis: "partial ACL tear" })).json();
  assert.deepEqual(j.sources, []);
});

test("askDoctor adds the line to the reading text", async () => {
  fake.answer = { head: "Your visit does not say.", body: "", partId: null, askDoctor: true, sources: [] };
  const j = await (await ask({ question: "Will I need surgery?", partId: "patella" })).json();
  assert.equal(j.askDoctor, true);
  assert.equal(j.partId, null);
  assert.equal(j.speech, "Your visit does not say. Please ask your doctor at your next visit.");
});

test("a title head is not read, and the doctor line is not said twice", async () => {
  fake.answer = { head: "ACL healing", body: "Your visit does not say. Please check with your doctor.", partId: null, askDoctor: true, sources: [] };
  const j = await (await ask({ question: "Will it heal?" })).json();
  assert.equal(j.head, "ACL healing");
  assert.equal(j.speech, "Your visit does not say. Please check with your doctor.");
});

test("a long answer is cut at a sentence end within 400 characters", async () => {
  fake.answer.body = Array.from({ length: 20 }, (_, i) => `This is sentence number ${i} of a long answer.`).join(" ");
  const j = await (await ask({ question: "Tell me everything" })).json();
  assert.ok(j.speech.length <= 400, `speech is ${j.speech.length} chars`);
  assert.match(j.speech, /\.$/);
  assert.equal(j.body, fake.answer.body);
});

test("a failing answer service gives 502 no_answer", async () => {
  fake.answerStatus = 404;
  const r = await ask({ question: "Will it heal?" });
  assert.equal(r.status, 502);
  assert.equal((await r.json()).error.code, "no_answer");
});

test("empty, too long or broken questions are refused", async () => {
  assert.equal((await ask({ question: "  " })).status, 400);
  assert.equal((await ask({ question: "x".repeat(501) })).status, 400);
  const r = await realFetch(`${base()}/api/assistant`, { method: "POST", body: "{not json" });
  assert.equal(r.status, 400);
});

test("the spoken round trip sends audio to Gemini and only the reply text to Gradium", async () => {
  const pcm = Buffer.alloc(24_000 * 2);
  pcm.fill(Buffer.from([0, 32]), 9_600, 33_600);
  const t = await (await realFetch(`${base()}/api/transcribe`, { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: pcm })).json();
  assert.equal(t.text, "Will it heal by itself?");
  const a = await (await ask({ question: t.text, diagnosis: "partial ACL tear" })).json();
  const s = await realFetch(`${base()}/api/speak`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: a.speech }) });
  assert.equal(s.status, 200);
  assert.equal(s.headers.get("content-type"), "audio/wav");
  const tts = fake.gradium.find((g) => g.path === "/api/speech/tts");
  assert.equal(JSON.parse(tts.body).text, a.speech);
  assert.equal(fake.gradium.length, 1);
  assert.equal(fake.gemini.length, 1);
  const { inlineData } = fake.gemini[0].contents[0].parts[0];
  assert.equal(inlineData.mimeType, "audio/wav");
  const wav = Buffer.from(inlineData.data, "base64");
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24_000);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString("ascii", 36, 40), "data");
  assert.equal(wav.readUInt32LE(40), pcm.length);
  assert.deepEqual(wav.subarray(44), pcm);
});

test("transcription rejects audio over 15 seconds before contacting Gemini", async () => {
  const response = await realFetch(`${base()}/api/transcribe`, {
    method: "POST",
    headers: { "Content-Type": "audio/pcm" },
    body: Buffer.alloc(24_000 * 2 * 15 + 2),
  });
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error.code, "too_large");
  assert.deepEqual(fake.gemini, []);
  assert.deepEqual(fake.gradium, []);
});

test("a caller-sent ?seconds= does not raise the 15 second audio cap (round 21)", async () => {
  const response = await realFetch(`${base()}/api/transcribe?seconds=600`, {
    method: "POST",
    headers: { "Content-Type": "audio/pcm" },
    body: Buffer.alloc(24_000 * 2 * 15 + 2),
  });
  assert.equal(response.status, 413);
  assert.deepEqual(fake.gemini, []);
  assert.deepEqual(fake.gradium, []);
});

test("an upstream named in the request body is never called; the answer still comes from the server's own upstream (round 20)", async () => {
  const hits = [];
  const other = http.createServer((req, res) => { hits.push(req.url); res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); });
  await new Promise((ok) => other.listen(0, ok));
  try {
    const r = await ask({ visitId: "v1", question: "Will it heal by itself?", diagnosis: "partial ACL tear", upstream: `http://localhost:${other.address().port}` });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).head, fake.answer.head);
    assert.deepEqual(hits, []);
    assert.deepEqual(fake.asked.map((c) => c.path).sort(), ["/api/live/answer", "/api/sources"]);
  } finally {
    await new Promise((ok) => other.close(ok));
  }
});
