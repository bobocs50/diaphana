import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { routes as takeHomeRoutes } from "../routes/takehome.mjs";
import { routes as visitRoutes } from "../routes/visits.mjs";
import { routes as liveRoutes } from "../routes/live.mjs";
import { routes as assistantRoutes } from "../routes/assistant.mjs";

const DIR = new URL("../../data/takehome/", import.meta.url);
const written = [];
const routes = { ...takeHomeRoutes, ...visitRoutes, ...liveRoutes, ...assistantRoutes };
const TAKE_HOME = { visit: { bubbles: [{ id: 1, at: 0, text: "Sample sentence." }], findings: [], facts: [], asked: [] }, choice: null, choices: [], turns: [] };
const SMS = "398271";
let app, vonage, sent = 0;

before(async () => {
  app = http.createServer((req, res) => {
    const handler = routes[`${req.method} ${new URL(req.url, "http://x").pathname}`];
    if (handler) return handler(req, res);
    res.writeHead(404).end();
  });
  vonage = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (req.url === "/v2/verify") {
      sent += 1;
      assert.equal(JSON.parse(body).workflow[0].to, "15550100100");
      res.writeHead(202).end(JSON.stringify({ request_id: "test-message" }));
    } else res.writeHead(JSON.parse(body).code === SMS ? 200 : 400).end("{}");
  });
  await new Promise((ready) => app.listen(0, "127.0.0.1", ready));
  await new Promise((ready) => vonage.listen(0, "127.0.0.1", ready));
  process.env.VONAGE_API_KEY = "mock";
  process.env.VONAGE_API_SECRET = "mock";
  process.env.VONAGE_BASE_URL = `http://127.0.0.1:${vonage.address().port}`;
  process.env.GEMINI_API_KEY = "";
  delete process.env.STAGE_SAMPLE_TAKEHOME;
});

after(() => {
  app.close();
  vonage.close();
  for (const visitId of written) rmSync(new URL(`${visitId}.json`, DIR), { force: true });
});

const post = async (path, body, cookie) => {
  const response = await fetch(`http://127.0.0.1:${app.address().port}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
};
const newVisit = () => {
  const visitId = `stage-${randomUUID()}`;
  written.push(visitId);
  return visitId;
};

test("stage live handover uses a PIN, then SMS, then a browser session for the take-home", async () => {
  const visitId = newVisit();
  const request = { visitId, saveKey: randomUUID(), phone: "+1 (555) 010-0100", takeHome: TAKE_HOME };
  const created = await post("/api/takehome", request);
  assert.equal(created.status, 200);
  assert.ok(existsSync(new URL(`${visitId}.json`, DIR)));
  const { accessPin } = created.body;
  assert.match(accessPin, /^\d{6}$/);
  assert.notEqual(accessPin, "123456");
  assert.deepEqual((await post("/api/takehome", request)).body, { accessPin });
  assert.equal((await post("/api/takehome", { ...request, saveKey: randomUUID(), sample: true })).status, 403);

  for (const endpoint of ["/api/takehome/open", "/api/live/prompt", "/api/live/answer", "/api/live/summary", "/api/assistant"]) {
    assert.equal((await post(endpoint, { visitId, question: "What did the doctor say?" })).status, 403);
  }
  const messages = sent;
  assert.equal((await post("/api/verify/start", { visitId, accessPin: "123456" })).status, 403);
  assert.equal(sent, messages);
  const pending = await post("/api/verify/start", { visitId, accessPin });
  assert.deepEqual(pending.body, { sent: true });
  assert.equal(sent, messages + 1);
  assert.equal((await post("/api/takehome/open", { visitId }, pending.cookie)).status, 403);
  assert.equal((await post("/api/verify/check", { visitId, code: SMS })).status, 403);
  assert.deepEqual((await post("/api/verify/check", { visitId, code: "000000" }, pending.cookie)).body, { ok: false });
  const verified = await post("/api/verify/check", { visitId, code: SMS }, pending.cookie);
  assert.deepEqual(verified.body, { ok: true });
  assert.notEqual(verified.cookie, pending.cookie);
  assert.deepEqual((await post("/api/takehome/open", { visitId }, verified.cookie)).body, { takeHome: TAKE_HOME });
  assert.equal((await post("/api/takehome/open", { visitId }, pending.cookie)).status, 403);
});

test("a shared sample is disabled by default and the creating browser can open it when enabled", async (t) => {
  const visitId = newVisit();
  const messages = sent;
  const request = { visitId, saveKey: randomUUID(), sample: true, takeHome: TAKE_HOME };
  assert.equal((await post("/api/takehome", request)).body.error.code, "sample_disabled");
  process.env.STAGE_SAMPLE_TAKEHOME = "1";
  t.after(() => { delete process.env.STAGE_SAMPLE_TAKEHOME; });
  const saved = await post("/api/takehome", request);
  assert.equal(saved.body.accessPin, "123456");
  assert.equal((await post("/api/takehome/open", { visitId, code: "123456" })).status, 403);
  const unlocked = await post("/api/verify/start", { visitId, accessPin: saved.body.accessPin }, saved.cookie);
  assert.deepEqual(unlocked.body, { opened: true });
  assert.equal(sent, messages);
  assert.deepEqual((await post("/api/takehome/open", { visitId }, unlocked.cookie)).body, { takeHome: TAKE_HOME });
  assert.equal((await post("/api/live/prompt", { visitId, transcript: "Sample sentence.", region: "left-knee" }, unlocked.cookie)).status, 200);
  assert.equal((await post("/api/live/summary", { visitId }, unlocked.cookie)).body.error.code, "no_key");
  assert.equal((await post("/api/live/answer", { visitId, question: "What did the doctor say?" }, unlocked.cookie)).body.error.code, "no_key");

  delete process.env.STAGE_SAMPLE_TAKEHOME;
  assert.equal((await post("/api/verify/start", { visitId, accessPin: saved.body.accessPin })).body.error.code, "sample_disabled");
  assert.equal((await post("/api/takehome/open", { visitId }, unlocked.cookie)).status, 403);
});

test("invalid visit details cannot create a take-home", async () => {
  const input = { saveKey: randomUUID(), phone: "123", takeHome: TAKE_HOME };
  assert.equal((await post("/api/takehome", { ...input, visitId: "stage-x" })).status, 400);
  assert.equal((await post("/api/takehome", { ...input, visitId: newVisit() })).status, 400);
  assert.equal((await post("/api/takehome/open", { visitId: "../../etc/passwd" })).status, 400);
  assert.equal((await post("/api/verify/start", { visitId: newVisit(), accessPin: "123456" })).status, 404);
});
