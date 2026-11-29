// The lumbar visit's named options ride along in the stage's take-home (web/src/body3d/spine/useSpineVisit.ts):
// the route keeps the take-home as it was sent, so `choices` comes back in its order, and a save without it
// still opens.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIR = mkdtempSync(join(tmpdir(), "diaphana-takehome-choices-"));
process.env.TAKEHOME_DIR = DIR;
process.env.STAGE_SAMPLE_TAKEHOME = "1";
const { routes: takeHome } = await import("../routes/takehome.mjs");
const { routes: visits } = await import("../routes/visits.mjs");
const routes = { ...takeHome, ...visits };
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

const post = async (path, body, cookie) => {
  const r = await fetch(`http://localhost:${app.address().port}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie")?.split(";")[0] };
};

const saveAndOpen = async (takeHome) => {
  const visitId = `stage-${randomUUID()}`;
  const saved = await post("/api/takehome", { visitId, saveKey: randomUUID(), sample: true, takeHome });
  assert.equal(saved.status, 200);
  const verified = await post("/api/verify/start", { visitId, accessPin: saved.body.accessPin });
  assert.deepEqual(verified.body, { opened: true });
  return post("/api/takehome/open", { visitId }, verified.cookie);
};
// SAMPLE data about the form of a take-home, not anyone's visit.
const visit = { bubbles: [{ id: 1, at: 0, text: "Sample sentence." }], findings: [], facts: [], asked: [] };
const exercise = { treatment: "lumbar-exercise", variant: null, heard: "Sample: staying active." };
const operation = { treatment: "lumbar-microdiscectomy", variant: null, heard: "Sample: a microdiscectomy." };

test("the options named in a lumbar visit come back in the order discussed, the last one as the choice", async () => {
  const takeHome = { visit, route: null, choice: operation, choices: [exercise, operation], turns: [], mriRead: null, trigger: null };
  const opened = await saveAndOpen(takeHome);
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.body.takeHome.choices, [exercise, operation]);
  assert.deepEqual(opened.body.takeHome.choice, operation);
});

test("a take-home saved without the list still opens, with its one choice", async () => {
  const takeHome = { visit, route: null, choice: exercise, turns: [], mriRead: null, trigger: null };
  const opened = await saveAndOpen(takeHome);
  assert.equal(opened.status, 200);
  assert.equal(opened.body.takeHome.choices, undefined);
  assert.deepEqual(opened.body.takeHome.choice, exercise);
});
