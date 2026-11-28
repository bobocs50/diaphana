// The lumbar visit's named options ride along in the stage's take-home (web/src/body3d/spine/useSpineVisit.ts):
// the route keeps the take-home as it was sent, so `choices` comes back in its order, and a save without it
// still opens.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";

const { routes } = await import("../routes/takehome.mjs");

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
const visit = { bubbles: [{ id: 1, at: 0, text: "Sample sentence." }], findings: [], facts: [], asked: [] };
const exercise = { treatment: "lumbar-exercise", variant: null, heard: "Sample: staying active." };
const operation = { treatment: "lumbar-microdiscectomy", variant: null, heard: "Sample: a microdiscectomy." };

test("the options named in a lumbar visit come back in the order discussed, the last one as the choice", async () => {
  const visitId = newVisit();
  const takeHome = { visit, route: null, choice: operation, choices: [exercise, operation], turns: [], mriRead: null, trigger: null };
  assert.deepEqual((await post("/api/takehome", { visitId, code: "123456", takeHome })).body, { saved: true });
  const opened = await post("/api/takehome/open", { visitId, code: "123456" });
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.body.takeHome.choices, [exercise, operation]);
  assert.deepEqual(opened.body.takeHome.choice, operation);
});

test("a take-home saved without the list still opens, with its one choice", async () => {
  const visitId = newVisit();
  const takeHome = { visit, route: null, choice: exercise, turns: [], mriRead: null, trigger: null };
  await post("/api/takehome", { visitId, code: "123456", takeHome });
  const opened = await post("/api/takehome/open", { visitId, code: "123456" });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.takeHome.choices, undefined);
  assert.deepEqual(opened.body.takeHome.choice, exercise);
});
