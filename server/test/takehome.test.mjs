import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A folder of its own and small bounds, set before the route loads, so nothing of a running stage is touched.
const DIR = mkdtempSync(path.join(tmpdir(), "takehome-test-"));
Object.assign(process.env, { TAKEHOME_DIR: DIR, TAKEHOME_MAX_ENTRIES: "3", TAKEHOME_MAX_BYTES: "4000", TAKEHOME_MAX_AGE_DAYS: "30" });
const { routes } = await import("../routes/takehome.mjs");

let app;
before(async () => {
  app = http.createServer((req, res) => {
    const handler = routes[`${req.method} ${new URL(req.url, "http://x").pathname}`];
    if (handler) return handler(req, res);
    res.writeHead(404).end();
  });
  await new Promise((ok) => app.listen(0, ok));
});
after(() => {
  app.close();
  rmSync(DIR, { recursive: true, force: true });
});

const post = async (route, body) => {
  const r = await fetch(`http://localhost:${app.address().port}${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const newVisit = () => `stage-${randomUUID()}`;
const file = (id) => path.join(DIR, `${id}.json`);
// SAMPLE data about the form of a take-home, not anyone's visit.
const TAKE_HOME = { visit: { bubbles: [{ id: 1, at: 0, text: "Sample sentence." }], findings: [], facts: [], asked: [] }, choice: null };
const OTHER = { visit: { bubbles: [{ id: 1, at: 0, text: "Another sample sentence." }], findings: [], facts: [], asked: [] }, choice: null };

test("a saved take-home opens on any device with the visit's code, and only with it", async () => {
  const visitId = newVisit();
  const first = await post("/api/takehome", { visitId, code: "123456", takeHome: TAKE_HOME });
  assert.equal(first.body.saved, true);
  assert.match(first.body.writeToken, /^[0-9a-f]{64}$/);
  assert.ok(existsSync(file(visitId)));
  const opened = await post("/api/takehome/open", { visitId, code: "123456" });
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.body.takeHome, TAKE_HOME);
  assert.equal((await post("/api/takehome/open", { visitId, code: "654321" })).status, 403);
});

test("the patient's code never writes: a saved visit is saved again only with its write token", async () => {
  const visitId = newVisit();
  const { writeToken } = (await post("/api/takehome", { visitId, code: "123456", takeHome: TAKE_HOME })).body;
  // The code alone, or the code with a made-up token, changes nothing.
  assert.equal((await post("/api/takehome", { visitId, code: "123456", takeHome: OTHER })).status, 403);
  assert.equal((await post("/api/takehome", { visitId, code: "123456", takeHome: OTHER, writeToken: "0".repeat(64) })).status, 403);
  assert.deepEqual((await post("/api/takehome/open", { visitId, code: "123456" })).body.takeHome, TAKE_HOME);
  // The token saves it again, and the visit keeps its code.
  const again = await post("/api/takehome", { visitId, code: "999999", takeHome: OTHER, writeToken });
  assert.deepEqual(again.body, { saved: true });
  assert.deepEqual((await post("/api/takehome/open", { visitId, code: "123456" })).body.takeHome, OTHER);
  // Only a hash of the token is kept.
  const { readFileSync } = await import("node:fs");
  assert.ok(!readFileSync(file(visitId), "utf8").includes(writeToken));
});

test("an unknown visit, a bad id and a body past the size limit are refused", async () => {
  assert.equal((await post("/api/takehome/open", { visitId: newVisit(), code: "123456" })).status, 404);
  assert.equal((await post("/api/takehome/open", { visitId: "../../etc/passwd", code: "123456" })).status, 400);
  assert.equal((await post("/api/takehome", { visitId: "stage-x", code: "123456", takeHome: TAKE_HOME })).status, 400);
  const big = { visit: { bubbles: [{ id: 1, at: 0, text: "x".repeat(5000) }], findings: [], facts: [], asked: [] } };
  const visitId = newVisit();
  assert.equal((await post("/api/takehome", { visitId, code: "123456", takeHome: big })).status, 413);
  assert.ok(!existsSync(file(visitId)));
});

test("past ten wrong codes the visit stays shut, even to the right one", async () => {
  const visitId = newVisit();
  await post("/api/takehome", { visitId, code: "123456", takeHome: TAKE_HOME });
  for (let i = 0; i < 10; i++) assert.equal((await post("/api/takehome/open", { visitId, code: "000000" })).status, 403);
  assert.equal((await post("/api/takehome/open", { visitId, code: "123456" })).status, 429);
});

test("an entry older than its age is gone, file and all", async () => {
  const visitId = newVisit();
  const old = Date.now() - 31 * 24 * 3600 * 1000;
  writeFileSync(file(visitId), JSON.stringify({ visitId, code: "123456", writeHash: "x", takeHome: TAKE_HOME, at: old }));
  assert.equal((await post("/api/takehome/open", { visitId, code: "123456" })).status, 404);
  assert.ok(!existsSync(file(visitId)));
});

test("no more than the cap is kept: the oldest visits go first", async () => {
  const ids = [];
  for (let i = 0; i < 5; i++) {
    const visitId = newVisit();
    ids.push(visitId);
    await post("/api/takehome", { visitId, code: "123456", takeHome: TAKE_HOME });
    await new Promise((ok) => setTimeout(ok, 5));
  }
  const kept = ids.filter((id) => existsSync(file(id)));
  assert.deepEqual(kept, ids.slice(-3));
  assert.equal((await post("/api/takehome/open", { visitId: ids[0], code: "123456" })).status, 404);
  assert.equal((await post("/api/takehome/open", { visitId: ids[4], code: "123456" })).status, 200);
});
