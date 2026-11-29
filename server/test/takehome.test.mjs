import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIR = mkdtempSync(join(tmpdir(), "diaphana-takehome-"));
Object.assign(process.env, { TAKEHOME_DIR: DIR, TAKEHOME_MAX_ENTRIES: "5", TAKEHOME_MAX_BYTES: "4000", TAKEHOME_MAX_AGE_DAYS: "30", VERIFY_IP_MAX_WRONG: "1000" });
const { routes: takeHomeRoutes } = await import("../routes/takehome.mjs");
const { routes: visitRoutes } = await import("../routes/visits.mjs");
const { routes: liveRoutes } = await import("../routes/live.mjs");
const { routes: assistantRoutes } = await import("../routes/assistant.mjs");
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
  process.env.STAGE_TAKEHOME_2FA = "1";
});

after(() => {
  app.close();
  vonage.close();
  rmSync(DIR, { recursive: true, force: true });
});

const post = async (path, body, cookie) => {
  const response = await fetch(`http://127.0.0.1:${app.address().port}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
};
const newVisit = () => `stage-${randomUUID()}`;
const fileFor = (visitId) => join(DIR, `${visitId}.json`);

test("stage live handover uses a PIN, then SMS, then a browser session for the take-home", async () => {
  const visitId = newVisit();
  const request = { visitId, saveKey: randomUUID(), phone: "+1 (555) 010-0100", takeHome: TAKE_HOME };
  const created = await post("/api/takehome", request);
  assert.equal(created.status, 200);
  assert.ok(existsSync(fileFor(visitId)));
  const { accessPin, writeToken } = created.body;
  assert.match(accessPin, /^\d{6}$/);
  assert.notEqual(accessPin, "481729");
  assert.match(writeToken, /^[0-9a-f]{64}$/);
  // The same browser saves again with the token it was handed; the token is not handed out a second time.
  assert.deepEqual((await post("/api/takehome", { ...request, writeToken })).body, { accessPin });
  assert.equal((await post("/api/takehome", { ...request, saveKey: randomUUID(), sample: true })).status, 403);

  for (const endpoint of ["/api/takehome/open", "/api/live/prompt", "/api/live/answer", "/api/live/summary", "/api/assistant"]) {
    assert.equal((await post(endpoint, { visitId, question: "What did the doctor say?" })).status, 403);
  }
  const messages = sent;
  assert.equal((await post("/api/verify/start", { visitId, accessPin: "481729" })).status, 403);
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
  const updated = { ...TAKE_HOME, choice: { treatment: "acl-reconstruction" } };
  assert.equal((await post("/api/takehome", { ...request, saveKey: randomUUID(), takeHome: updated }, verified.cookie)).status, 403);
  assert.deepEqual((await post("/api/takehome", { ...request, writeToken, takeHome: updated })).body, { accessPin });
  assert.deepEqual((await post("/api/takehome/open", { visitId }, verified.cookie)).body, { takeHome: updated });
});

test("the default demo mode opens a sample without SMS and real mode disables sample links", async (t) => {
  const visitId = newVisit();
  const messages = sent;
  const request = { visitId, saveKey: randomUUID(), sample: true, takeHome: TAKE_HOME };
  assert.equal((await post("/api/takehome", request)).body.error.code, "sample_disabled");
  delete process.env.STAGE_TAKEHOME_2FA;
  t.after(() => { process.env.STAGE_TAKEHOME_2FA = "1"; });
  const live = await post("/api/takehome", { visitId, saveKey: request.saveKey, phone: "+15550100100", takeHome: TAKE_HOME });
  assert.equal(live.status, 403);
  assert.equal(live.body.error.code, "sms_disabled");
  const saved = await post("/api/takehome", request);
  assert.equal(saved.body.accessPin, "481729");
  assert.equal((await post("/api/verify/start", { visitId, accessPin: "123456" })).body.error.code, "wrong_pin");
  assert.equal((await post("/api/takehome/open", { visitId, code: "481729" })).status, 403);
  const unlocked = await post("/api/verify/start", { visitId, accessPin: saved.body.accessPin }, saved.cookie);
  assert.deepEqual(unlocked.body, { opened: true });
  assert.equal(sent, messages);
  assert.deepEqual((await post("/api/takehome/open", { visitId }, unlocked.cookie)).body, { takeHome: TAKE_HOME });
  assert.equal((await post("/api/live/prompt", { visitId, transcript: "Sample sentence.", region: "left-knee" }, unlocked.cookie)).status, 200);
  assert.equal((await post("/api/live/summary", { visitId }, unlocked.cookie)).body.error.code, "no_key");
  assert.equal((await post("/api/live/answer", { visitId, question: "What did the doctor say?" }, unlocked.cookie)).body.error.code, "no_key");

  process.env.STAGE_TAKEHOME_2FA = "1";
  assert.equal((await post("/api/verify/start", { visitId, accessPin: saved.body.accessPin })).body.error.code, "sample_disabled");
  assert.equal((await post("/api/takehome/open", { visitId }, unlocked.cookie)).status, 403);
});

test("invalid visit details cannot create a take-home", async () => {
  const input = { saveKey: randomUUID(), phone: "123", takeHome: TAKE_HOME };
  assert.equal((await post("/api/takehome", { ...input, visitId: "stage-x" })).status, 400);
  assert.equal((await post("/api/takehome", { ...input, visitId: newVisit() })).status, 400);
  assert.equal((await post("/api/takehome/open", { visitId: "../../etc/passwd" })).status, 400);
  assert.equal((await post("/api/verify/start", { visitId: newVisit(), accessPin: "481729" })).status, 404);
});

test("the size, age and count limits hold for stage take-homes and expiry clears live context", async () => {
  const save = (visitId, takeHome = TAKE_HOME) => post("/api/takehome", { visitId, saveKey: randomUUID(), phone: "+15550100100", takeHome });
  assert.equal((await save(newVisit(), { ...TAKE_HOME, text: "a".repeat(4000) })).status, 413);
  const expired = newVisit();
  assert.equal((await post("/api/live/prompt", { visitId: expired, transcript: "Sample sentence." })).status, 200);
  await save(expired);
  const entry = JSON.parse(readFileSync(fileFor(expired), "utf8"));
  entry.at = Date.now() - 31 * 86_400_000;
  writeFileSync(fileFor(expired), JSON.stringify(entry));
  assert.equal((await post("/api/takehome/open", { visitId: expired })).status, 404);
  assert.equal(existsSync(fileFor(expired)), false);
  assert.equal((await post("/api/live/answer", { visitId: expired, question: "What did the doctor say?" })).body.error.code, "no_visit");

  const evicted = newVisit();
  await save(evicted);
  const old = new Date(Date.now() - 86_400_000);
  utimesSync(fileFor(evicted), old, old);
  for (let i = 0; i < 5; i++) assert.equal((await save(newVisit())).status, 200);
  assert.equal(readdirSync(DIR).length, 5);
  assert.equal(existsSync(fileFor(evicted)), false);
});

test("only the write token the server issued saves a visit again; the PIN, the SMS session and the save key alone do not", async () => {
  const visitId = newVisit();
  const request = { visitId, saveKey: randomUUID(), phone: "+15550100100", takeHome: TAKE_HOME };
  const created = await post("/api/takehome", request);
  const { accessPin, writeToken } = created.body;
  assert.match(writeToken, /^[0-9a-f]{64}$/);
  // The server keeps a hash, never the token.
  const kept = readFileSync(fileFor(visitId), "utf8");
  assert.equal(kept.includes(writeToken), false);
  assert.match(JSON.parse(kept).writeTokenHash, /^[0-9a-f]{64}$/);

  const changed = { ...request, takeHome: { ...TAKE_HOME, choice: { treatment: "changed" } } };
  // The save key alone, as the patient's browser could replay it: refused.
  assert.equal((await post("/api/takehome", changed)).body.error.code, "locked");
  // The patient's own secrets in the token's place: refused.
  assert.equal((await post("/api/takehome", { ...changed, writeToken: accessPin })).status, 403);
  assert.equal((await post("/api/takehome", { ...changed, accessPin, code: SMS })).status, 403);
  // A token of the right shape that the server did not issue: refused.
  assert.equal((await post("/api/takehome", { ...changed, writeToken: "0".repeat(64) })).status, 403);
  // An unlocked patient session does not write either.
  const pending = await post("/api/verify/start", { visitId, accessPin });
  const verified = await post("/api/verify/check", { visitId, code: SMS }, pending.cookie);
  assert.deepEqual(verified.body, { ok: true });
  assert.equal((await post("/api/takehome", changed, verified.cookie)).status, 403);
  assert.deepEqual((await post("/api/takehome/open", { visitId }, verified.cookie)).body, { takeHome: TAKE_HOME });
  // The issued token with another save key: still refused, the save key is kept too.
  assert.equal((await post("/api/takehome", { ...changed, saveKey: randomUUID(), writeToken })).status, 403);
  // The doctor's browser, with both: saved.
  assert.deepEqual((await post("/api/takehome", { ...changed, writeToken })).body, { accessPin });
  assert.deepEqual((await post("/api/takehome/open", { visitId }, verified.cookie)).body, { takeHome: changed.takeHome });
});

test("a visit kept before there were write tokens cannot be saved over", async () => {
  const visitId = newVisit();
  const request = { visitId, saveKey: randomUUID(), phone: "+15550100100", takeHome: TAKE_HOME };
  const { writeToken } = (await post("/api/takehome", request)).body;
  const entry = JSON.parse(readFileSync(fileFor(visitId), "utf8"));
  delete entry.writeTokenHash;
  writeFileSync(fileFor(visitId), JSON.stringify(entry));
  assert.equal((await post("/api/takehome", { ...request, writeToken })).status, 403);
  assert.equal((await post("/api/takehome", request)).status, 403);
});
