import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

// F13 is stubbed in place of the real fetch, so the test never calls the paid service and needs only a fake key
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>';
const realFetch = globalThis.fetch;
let app, base, sent;

before(async () => {
  process.env.F13_API_KEY = "f13-test";
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("ls-espresso")) { sent = JSON.parse(options.body); return new Response(JSON.stringify({ choices: [{ message: { content: SVG } }] }), { status: 200 }); }
    return realFetch(url, options);
  };
  const { routes } = await import("../routes/f13.mjs");
  app = http.createServer((req, res) => {
    const handler = routes[`${req.method} ${new URL(req.url, "http://x").pathname}`];
    if (handler) return handler(req, res);
    res.writeHead(404); res.end("{}");
  });
  await new Promise((ok) => app.listen(0, ok));
  base = `http://localhost:${app.address().port}`;
});

after(() => { app.close(); globalThis.fetch = realFetch; });

const draw = () => realFetch(`${base}/api/diagram`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request: "a knee" }) }).then((r) => r.json());

test("share ids are 128 random bits, so a drawing link cannot be guessed (round 13)", async () => {
  const ids = new Set();
  for (let i = 0; i < 18; i++) ids.add((await draw()).shareId);
  assert.equal(ids.size, 18);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{22}$/);
});

test("options in the body neither reach Object.prototype nor change the F13 payload (round 22)", async () => {
  const body = '{"request":"a knee","options":{"__proto__":{"polluted":"yes"},"model":"other","messages":[]}}';
  const res = await realFetch(`${base}/api/diagram`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  assert.equal(res.status, 200);
  assert.equal({}.polluted, undefined);
  assert.deepEqual(sent, { model: "espresso", messages: [{ role: "user", content: "a knee" }] });
});

test("a shared drawing comes back as SVG under a CSP that blocks scripts, and an unknown id is a 404", async () => {
  const { shareId } = await draw();
  const res = await realFetch(`${base}/api/diagram/shared?id=${shareId}`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), SVG);
  assert.equal(res.headers.get("content-type"), "image/svg+xml");
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  assert.match(res.headers.get("content-security-policy"), /sandbox/);
  assert.equal((await realFetch(`${base}/api/diagram/shared?id=abcde`)).status, 404);
});

test("the 21st drawing from one address within ten minutes is a 429, so a caller cannot run up the F13 bill (AI pentest 64455773)", async () => {
  const res = await realFetch(`${base}/api/diagram`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request: "a knee" }) });
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error.code, "too_many_drawings");
});

test("the drawing route sends no CORS headers and has no preflight route, so another site cannot call it with the visitor's cookies (round 18)", async () => {
  const { routes } = await import("../routes/f13.mjs");
  assert.equal(routes["OPTIONS /api/diagram"], undefined);
  const res = await realFetch(`${base}/api/diagram`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: JSON.stringify({ request: "a knee" }) });
  await res.text();
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  assert.equal(res.headers.get("access-control-allow-credentials"), null);
});
