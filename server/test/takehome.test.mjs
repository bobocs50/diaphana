import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { existsSync, rmSync } from "node:fs";

const { routes } = await import("../routes/takehome.mjs");

// takehome.mjs keeps a JSON copy of each saved visit under data/takehome/; the tests remove theirs when they end.
const DIR = new URL("../../data/takehome/", import.meta.url);
const written = [];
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
  for (const id of written) rmSync(new URL(`${id}.json`, DIR), { force: true });
});

const post = async (path, body) => {
  const r = await fetch(`http://localhost:${app.address().port}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const newVisit = () => { const id = `stage-${randomUUID()}`; written.push(id); return id; };
// SAMPLE data about the form of a take-home, not anyone's visit.
const TAKE_HOME = { visit: { bubbles: [{ id: 1, at: 0, text: "Sample sentence." }], findings: [], facts: [], asked: [] }, choice: null };

test("a saved take-home opens on any device with the visit's code, and only with it", async () => {
  const visitId = newVisit();
  assert.deepEqual((await post("/api/takehome", { visitId, code: "123456", takeHome: TAKE_HOME })).body, { saved: true });
  assert.ok(existsSync(new URL(`${visitId}.json`, DIR)));
  const opened = await post("/api/takehome/open", { visitId, code: "123456" });
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.body.takeHome, TAKE_HOME);
  assert.equal((await post("/api/takehome/open", { visitId, code: "654321" })).status, 403);
});

test("an unknown visit, a bad id and a second code are refused", async () => {
  assert.equal((await post("/api/takehome/open", { visitId: newVisit(), code: "123456" })).status, 404);
  assert.equal((await post("/api/takehome/open", { visitId: "../../etc/passwd", code: "123456" })).status, 400);
  assert.equal((await post("/api/takehome", { visitId: "stage-x", code: "123456", takeHome: TAKE_HOME })).status, 400);
  const visitId = newVisit();
  await post("/api/takehome", { visitId, code: "123456", takeHome: TAKE_HOME });
  assert.equal((await post("/api/takehome", { visitId, code: "111111", takeHome: {} })).status, 403);
});

test("past ten wrong codes the visit stays shut, even to the right one", async () => {
  const visitId = newVisit();
  await post("/api/takehome", { visitId, code: "123456", takeHome: TAKE_HOME });
  for (let i = 0; i < 10; i++) assert.equal((await post("/api/takehome/open", { visitId, code: "000000" })).status, 403);
  assert.equal((await post("/api/takehome/open", { visitId, code: "123456" })).status, 429);
});
