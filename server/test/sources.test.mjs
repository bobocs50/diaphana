import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

// A local stand-in for Tavily Search. It answers with whatever `fakeTavily.results` holds,
// or with `fakeTavily.status`, or not at all for `fakeTavily.hangMs`.
const calls = [];
const fakeTavily = { results: [], status: 200, hangMs: 0 };
let fake;
let instance = 0;

const page = (url, title = "A page") => ({ title, url, content: "…", score: 0.5 });

before(async () => {
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: JSON.parse(raw || "{}") });
      setTimeout(() => {
        res.writeHead(fakeTavily.status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(fakeTavily.status === 200 ? { results: fakeTavily.results, response_time: 0.1 } : { detail: { error: "no" } }));
      }, fakeTavily.hangMs);
    });
  });
  await new Promise((ok) => fake.listen(0, ok));
  process.env.TAVILY_BASE_URL = `http://localhost:${fake.address().port}`;
  process.env.TAVILY_TIMEOUT_MS = "200";
});

after(() => fake.close());

beforeEach(() => {
  calls.length = 0;
  fakeTavily.results = [];
  fakeTavily.status = 200;
  fakeTavily.hangMs = 0;
  process.env.TAVILY_API_KEY = "tvly-test";
});

// Each test gets a fresh copy of the route, so its cache and its warm-up start empty.
async function startApp() {
  const mod = await import(`../routes/sources.mjs?instance=${++instance}`);
  const app = http.createServer((req, res) => {
    const handler = mod.routes[`${req.method} ${new URL(req.url, "http://x").pathname}`];
    if (handler) return handler(req, res);
    res.writeHead(404); res.end("{}");
  });
  await new Promise((ok) => app.listen(0, ok));
  const request = (path, options) => fetch(`http://localhost:${app.address().port}${path}`, options);
  const get = async (diagnosis, accept = "application/json") => {
    const q = diagnosis === undefined ? "" : `?diagnosis=${encodeURIComponent(diagnosis)}`;
    const res = await request(`/api/sources${q}`, { headers: { Accept: accept } });
    const body = res.headers.get("content-type").startsWith("text/html") ? await res.text() : await res.json();
    return { status: res.status, body };
  };
  return { mod, get, request, close: () => app.close() };
}
const settle = () => new Promise((ok) => setTimeout(ok, 300));

test("warms both demo cases at start with one basic search each, limited to the agreed sites", async () => {
  const { mod, close } = await startApp();
  await settle();
  close();
  assert.deepEqual(calls.map((c) => c.body.query).sort(), ["lumbar disc herniation", "partial acl tear"]);
  for (const c of calls) {
    assert.equal(c.method, "POST");
    assert.equal(c.url, "/search");
    assert.equal(c.auth, "Bearer tvly-test");
    assert.equal(c.body.search_depth, "basic");
    assert.deepEqual(c.body.include_domains, mod.SITES);
  }
});

test("returns only https pages on the exact agreed hosts, no PDFs, patient sections only on Mayo and Cleveland Clinic, one per site and five in all", async () => {
  const { get, close } = await startApp();
  await settle();
  fakeTavily.results = [
    page("https://www.mayoclinic.org/diseases-conditions/a", "Mayo A"),
    page("https://www.mayoclinic.org/medical-professionals/news/x"),
    page("https://www.mayoclinic.org/tests-procedures/b"),
    page("https://www.mayoclinic.org/diseases-conditions/c"),
    page("https://newsnetwork.mayoclinic.org/x"),
    page("https://www.nth.nhs.uk/leaflet"),
    page("http://medlineplus.gov/plain-http"),
    page("https://www.nhs.uk/leaflet.pdf"),
    page("https://example.com/spam"),
    page("not a url"),
    page("https://medlineplus.gov/m"),
    page("https://www.nhs.uk/conditions/x"),
    page("https://orthoinfo.aaos.org/o"),
    page("https://my.clevelandclinic.org/c"),
  ];
  const r0 = await get("meniscus tear");
  fakeTavily.results = [page("https://my.clevelandclinic.org/services/book"), page("https://my.clevelandclinic.org/health/diseases/1-x")];
  assert.deepEqual((await get("knee pain")).body, [{ title: "A page", url: "https://my.clevelandclinic.org/health/diseases/1-x" }]);
  const r = r0;
  close();
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, [
    { title: "Mayo A", url: "https://www.mayoclinic.org/diseases-conditions/a" },
    { title: "A page", url: "https://medlineplus.gov/m" },
    { title: "A page", url: "https://www.nhs.uk/conditions/x" },
    { title: "A page", url: "https://orthoinfo.aaos.org/o" },
  ]);
});

test("a second ask for the same diagnosis, in any case or spacing, comes from the cache", async () => {
  const { get, close } = await startApp();
  await settle();
  fakeTavily.results = [page("https://medlineplus.gov/m")];
  const first = await get("Meniscus tear");
  const n = calls.length;
  fakeTavily.hangMs = 1_000;
  const second = await get("  meniscus   TEAR ");
  close();
  assert.equal(calls.length, n);
  assert.deepEqual(second, first);
});

test("escapes diagnosis, source title and link in HTML while preserving their JSON values", async () => {
  const diagnosis = `<ACL> & "rehab" 'plan'`;
  const url = "https://medlineplus.gov/acl?view=overview&lang=en";
  const title = `<ACL> & "rehab" 'guide'`;
  const { get, close } = await startApp();
  try {
    await settle();
    fakeTavily.results = [page(url, title)];

    const html = await get(diagnosis, "text/html");
    assert.equal(html.status, 200);
    assert.ok(html.body.includes("<h1>Sources for &lt;acl&gt; &amp; &quot;rehab&quot; &#39;plan&#39;</h1>"));
    assert.ok(html.body.includes('<a href="https://medlineplus.gov/acl?view=overview&amp;lang=en">&lt;ACL&gt; &amp; &quot;rehab&quot; &#39;guide&#39;</a>'));
    assert.deepEqual(await get(diagnosis), { status: 200, body: [{ title, url }] });

    const invalid = await get(diagnosis.repeat(12), "text/html");
    assert.equal(invalid.status, 400);
    assert.ok(invalid.body.includes("Sources for &lt;acl&gt;"));
    assert.ok(!invalid.body.includes("<acl>"));
  } finally {
    close();
  }
});

test("the retired sources click-through returns 404 and the source page links directly", async () => {
  delete process.env.TAVILY_API_KEY;
  const { get, request, close } = await startApp();
  try {
    const response = await request("/api/sources/open", { redirect: "manual" });
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("location"), null);
    await response.text();

    const html = await get("partial ACL tear", "text/html");
    assert.equal(html.status, 200);
    assert.ok(html.body.includes('<a href="https://orthoinfo.aaos.org/en/diseases--conditions/anterior-cruciate-ligament-acl-injuries">'));
  } finally {
    close();
  }
});

test("the warmed demo case is served from the cache while Tavily hangs", async () => {
  fakeTavily.results = [page("https://orthoinfo.aaos.org/acl", "ACL")];
  const { get, close } = await startApp();
  await settle();
  fakeTavily.hangMs = 1_000;
  const n = calls.length;
  const r = await get("partial ACL tear");
  close();
  assert.equal(calls.length, n);
  assert.deepEqual(r, { status: 200, body: [{ title: "ACL", url: "https://orthoinfo.aaos.org/acl" }] });
});

test("a timeout before the first answer serves the demo pages marked as sample, and 502 for anything else", async () => {
  fakeTavily.hangMs = 1_000;
  const { get, close } = await startApp();
  const demo = await get("lumbar disc herniation");
  const other = await get("tennis elbow");
  close();
  assert.equal(demo.status, 200);
  assert.ok(demo.body.length >= 3);
  assert.ok(demo.body.every((s) => s.sample === true && s.url.startsWith("https://")));
  assert.equal(other.status, 502);
  assert.equal(other.body.error.code, "tavily_error");
});

test("a refused key gives 502 and is not cached", async () => {
  const { get, close } = await startApp();
  await settle();
  fakeTavily.status = 401;
  const refused = await get("tennis elbow");
  fakeTavily.status = 200;
  fakeTavily.results = [page("https://www.nhs.uk/conditions/tennis-elbow/")];
  const later = await get("tennis elbow");
  close();
  assert.equal(refused.status, 502);
  assert.deepEqual(later.body, [{ title: "A page", url: "https://www.nhs.uk/conditions/tennis-elbow/" }]);
});

test("without a key: the demo cases get sample pages, other diagnoses 503, and Tavily is never called", async () => {
  delete process.env.TAVILY_API_KEY;
  const { mod, get, close } = await startApp();
  const acl = await get("partial ACL tear");
  const other = await get("tennis elbow");
  close();
  assert.equal(calls.length, 0);
  assert.deepEqual(mod.health(), { tavily: false });
  assert.equal(acl.status, 200);
  assert.ok(acl.body.every((s) => s.sample === true && Object.keys(s).join() === "title,url,sample"));
  assert.equal(other.status, 503);
  assert.equal(other.body.error.code, "no_key");
});

test("a missing or overlong diagnosis is a 400", async () => {
  const { get, close } = await startApp();
  const none = await get(undefined);
  const blank = await get("   ");
  const long = await get("x".repeat(201));
  close();
  for (const r of [none, blank, long]) {
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, "bad_diagnosis");
  }
});
