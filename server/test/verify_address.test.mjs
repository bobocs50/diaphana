// The limit on wrong PINs and wrong SMS codes for one address, over all visits (routes/visits.mjs).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIR = mkdtempSync(join(tmpdir(), "diaphana-address-"));
Object.assign(process.env, { TAKEHOME_DIR: DIR, VERIFY_IP_MAX_WRONG: "4", VERIFY_IP_WINDOW_MINUTES: "10", VERIFY_IP_LOCK_MINUTES: "15", GEMINI_API_KEY: "" });
delete process.env.STAGE_TAKEHOME_2FA;
delete process.env.TRUST_PROXY;
const { routes: takeHomeRoutes } = await import("../routes/takehome.mjs");
const { routes: visitRoutes } = await import("../routes/visits.mjs");
const routes = { ...takeHomeRoutes, ...visitRoutes };
const TAKE_HOME = { visit: { bubbles: [], findings: [], facts: [], asked: [] }, choice: null, choices: [], turns: [] };
const SAMPLE_PIN = "481729";
const SMS = "398271";
let app, vonage;

before(async () => {
  app = http.createServer((req, res) => {
    const handler = routes[`${req.method} ${new URL(req.url, "http://x").pathname}`];
    if (handler) return handler(req, res);
    res.writeHead(404).end();
  });
  // A stand-in for Vonage Verify that knows one code.
  vonage = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (req.url === "/v2/verify") return res.writeHead(202).end(JSON.stringify({ request_id: `r-${randomUUID()}` }));
    if (req.method === "DELETE") return res.writeHead(204).end();
    res.writeHead(JSON.parse(body).code === SMS ? 200 : 400).end("{}");
  });
  await new Promise((ready) => app.listen(0, "127.0.0.1", ready));
  await new Promise((ready) => vonage.listen(0, "127.0.0.1", ready));
  Object.assign(process.env, { VONAGE_API_KEY: "mock", VONAGE_API_SECRET: "mock", VONAGE_BASE_URL: `http://127.0.0.1:${vonage.address().port}` });
});
after(() => {
  app.close();
  vonage.close();
  rmSync(DIR, { recursive: true, force: true });
});

const post = async (path, body, headers = {}) => {
  const response = await fetch(`http://127.0.0.1:${app.address().port}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
};
const sample = async () => {
  const visitId = `stage-${randomUUID()}`;
  assert.equal((await post("/api/takehome", { visitId, saveKey: randomUUID(), sample: true, takeHome: TAKE_HOME })).status, 200);
  return visitId;
};
// Each test stands at an address of its own, as a proxy would name it, so one test's wrong tries are not another's.
const from = (address) => ({ "X-Forwarded-For": address });

test("wrong PINs spread over several visits lock the address, the right PIN included, and the lock ends", async (t) => {
  process.env.TRUST_PROXY = "1";
  t.after(() => { delete process.env.TRUST_PROXY; });
  const here = from("203.0.113.10"), [a, b, c] = [await sample(), await sample(), await sample()];
  // Two wrong tries on each of two visits: neither visit reaches its own limit of five.
  for (const visitId of [a, a, b]) assert.equal((await post("/api/verify/start", { visitId, accessPin: "000000" }, here)).body.error.code, "wrong_pin");
  assert.equal((await post("/api/verify/start", { visitId: b, accessPin: "999999" }, here)).body.error.code, "wrong_pin");
  // The fourth wrong try was the last one allowed: a third visit, never tried, is shut for this address, and so is the right PIN.
  const shut = await post("/api/verify/start", { visitId: c, accessPin: SAMPLE_PIN }, here);
  assert.equal(shut.status, 429);
  assert.equal(shut.body.error.code, "address_locked");
  assert.match(shut.body.error.message, /Wait 15 minutes/);
  assert.equal((await post("/api/verify/start", { visitId: a, accessPin: SAMPLE_PIN }, here)).status, 429);
  // Another address is not touched by it.
  assert.deepEqual((await post("/api/verify/start", { visitId: c, accessPin: SAMPLE_PIN }, from("203.0.113.11"))).body, { opened: true });
  // After the lock the address is let in again, and its count starts over.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  t.mock.timers.tick(15 * 60_000 + 1);
  assert.deepEqual((await post("/api/verify/start", { visitId: a, accessPin: SAMPLE_PIN }, here)).body, { opened: true });
  assert.equal((await post("/api/verify/start", { visitId: b, accessPin: "000000" }, here)).body.error.code, "wrong_pin");
  assert.deepEqual((await post("/api/verify/start", { visitId: b, accessPin: SAMPLE_PIN }, here)).body, { opened: true });
});

test("wrong tries that lie further apart than the window do not add up", async (t) => {
  process.env.TRUST_PROXY = "1";
  t.after(() => { delete process.env.TRUST_PROXY; });
  const here = from("203.0.113.20"), visits = [await sample(), await sample()];
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  for (let i = 0; i < 6; i++) {
    assert.equal((await post("/api/verify/start", { visitId: visits[i % 2], accessPin: "000000" }, here)).body.error.code, "wrong_pin");
    if (i === 2) t.mock.timers.tick(10 * 60_000 + 1);
  }
  // Three before the window ended and three after: never four within one window, so the address is still let in.
  assert.equal((await post("/api/verify/start", { visitId: await sample(), accessPin: SAMPLE_PIN }, here)).status, 200);
});

test("wrong SMS codes count for the address too, over several visits", async (t) => {
  process.env.TRUST_PROXY = "1";
  process.env.STAGE_TAKEHOME_2FA = "1";
  t.after(() => { delete process.env.TRUST_PROXY; delete process.env.STAGE_TAKEHOME_2FA; });
  const here = from("203.0.113.30");
  const protectedVisit = async (phone) => {
    const visitId = `stage-${randomUUID()}`;
    const { accessPin } = (await post("/api/takehome", { visitId, saveKey: randomUUID(), phone, takeHome: TAKE_HOME })).body;
    const started = await post("/api/verify/start", { visitId, accessPin }, here);
    assert.deepEqual(started.body, { sent: true });
    return { visitId, cookie: started.cookie };
  };
  const one = await protectedVisit("+15550100101"), two = await protectedVisit("+15550100102");
  for (const v of [one, one, two, two]) assert.deepEqual((await post("/api/verify/check", { visitId: v.visitId, code: "000000" }, { ...here, Cookie: v.cookie })).body, { ok: false });
  const shut = await post("/api/verify/check", { visitId: two.visitId, code: SMS }, { ...here, Cookie: two.cookie });
  assert.equal(shut.status, 429);
  assert.equal(shut.body.error.code, "address_locked");
  assert.equal(shut.body.ok, false);
  // From another address the right code still opens the visit.
  assert.deepEqual((await post("/api/verify/check", { visitId: two.visitId, code: SMS }, { ...from("203.0.113.31"), Cookie: two.cookie })).body, { ok: true });
});

test("without TRUST_PROXY the address a request names for itself is not believed", async () => {
  const visits = [await sample(), await sample()];
  // Every request claims a new address; they all come over the one connection address and are counted together.
  for (let i = 0; i < 4; i++) assert.equal((await post("/api/verify/start", { visitId: visits[i % 2], accessPin: "000000" }, from(`198.51.100.${i}`))).body.error.code, "wrong_pin");
  assert.equal((await post("/api/verify/start", { visitId: await sample(), accessPin: SAMPLE_PIN }, from("198.51.100.99"))).status, 429);
});
