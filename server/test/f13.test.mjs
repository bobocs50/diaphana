import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http from "node:http";

// F13 is stubbed in place of the real fetch, so the test never calls the paid service and needs only a fake key
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>';
const realFetch = globalThis.fetch;
const upstream = randomBytes(24).toString("hex"), operator = randomBytes(24).toString("hex");
let app, base, sent;

before(async () => {
  process.env.F13_API_KEY = upstream;
  process.env.F13_OPERATOR_TOKEN = operator;
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("ls-espresso")) {
      assert.equal(options.headers.Authorization, `Bearer ${upstream}`);
      sent = JSON.parse(options.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: SVG } }] }), { status: 200 });
    }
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

const body = JSON.stringify({ request: "a knee" });
const post = (headers, payload = body) => realFetch(`${base}/api/diagram`, {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: payload,
});
const authorized = { Authorization: `Bearer ${operator}` };
const draw = () => post(authorized).then((r) => r.json());

test("new drawings stay disabled without a separate operator credential", async () => {
  const { health } = await import("../routes/f13.mjs");
  const prior = sent;
  try {
    delete process.env.F13_OPERATOR_TOKEN;
    assert.equal(health().f13, false);
    const unconfigured = await post(authorized);
    assert.equal(unconfigured.status, 503);
    assert.equal((await unconfigured.json()).error.code, "diagram_disabled");
    process.env.F13_OPERATOR_TOKEN = upstream;
    assert.equal(health().f13, false);
    const reused = await post({ Authorization: `Bearer ${upstream}` });
    assert.equal(reused.status, 503);
    await reused.text();
    assert.equal(sent, prior);
  } finally {
    process.env.F13_OPERATOR_TOKEN = operator;
  }
});

test("missing or wrong operator credentials are rejected before F13 is called", async () => {
  const { health } = await import("../routes/f13.mjs");
  assert.equal(health().f13, true);
  const prior = sent;
  for (const headers of [{}, { Authorization: `Bearer ${upstream}` }]) {
    const res = await post(headers);
    assert.equal(res.status, 401);
    assert.match(res.headers.get("www-authenticate"), /^Bearer /);
    assert.equal((await res.json()).error.code, "operator_required");
  }
  assert.equal(sent, prior);
});

test("share ids are 128 random bits, so a drawing link cannot be guessed (round 13)", async () => {
  const ids = new Set();
  for (let i = 0; i < 18; i++) ids.add((await draw()).shareId);
  assert.equal(ids.size, 18);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{22}$/);
});

test("options in the body neither reach Object.prototype nor change the F13 payload (round 22)", async () => {
  const payload = '{"request":"a knee","options":{"__proto__":{"polluted":"yes"},"model":"other","messages":[]}}';
  const res = await post(authorized, payload);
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
  const res = await post(authorized);
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error.code, "too_many_drawings");
});

test("the drawing route sends no CORS headers and has no preflight route, so another site cannot call it with the visitor's cookies (round 18)", async () => {
  const { routes } = await import("../routes/f13.mjs");
  assert.equal(routes["OPTIONS /api/diagram"], undefined);
  const res = await post({ Origin: "https://evil.example" });
  await res.text();
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  assert.equal(res.headers.get("access-control-allow-credentials"), null);
});
