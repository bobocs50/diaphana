import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The readers lent by another machine (D-046), tested with stand-ins: no models, no weights, nothing outside this process.
const dir = mkdtempSync(path.join(tmpdir(), "mri-lend-"));
mkdirSync(path.join(dir, "spider")); mkdirSync(path.join(dir, "kneemri"));
writeFileSync(path.join(dir, "spider", "4_t2.mha"), "x"); writeFileSync(path.join(dir, "spider", "4_t2_mask.mha"), "x");
for (const k of ["k1", "k2", "k3", "k4", "k5"]) writeFileSync(path.join(dir, "kneemri", `${k}.npy`), "x");
writeFileSync(path.join(dir, "kneemri", "cases.json"), JSON.stringify(["k1", "k2", "k3", "k4", "k5"].map((k) => ({ file: `${k}.npy` }))));
const spine = path.join(dir, "spine.mjs"), knee = path.join(dir, "knee.mjs"), preview = path.join(dir, "preview.mjs");
writeFileSync(spine, `console.log(JSON.stringify({ region: "lumbar-spine", reader: "here-spine", seconds: 1, caveats: [], levels: [{ level: "L4-L5", rank: 1, herniation: 0.8, flag: true, measurements: {} }] }));`);
writeFileSync(knee, `console.log(JSON.stringify({ region: "knee", reader: "here-knee", seconds: 8, acl: { score: 0.9, band: "likely" }, caveats: [] }));`);
writeFileSync(preview, `console.log(JSON.stringify({ images: ["data:image/png;base64,AAAA"] }));`);
process.env.MRI_PREVIEW = preview;
process.env.GEMINI_API_KEY = ""; process.env.GEMINI_MODEL = ""; // no key: nothing paid is called
process.env.MRI_DATA_DIR = dir; process.env.MRI_PYTHON = process.execPath; process.env.MRI_SPINE_READER = spine; process.env.MRI_KNEE_READER = knee;
delete process.env.MRI_REMOTE_URL; delete process.env.MRI_REMOTE_READERS;
const { routes } = await import("../routes/mri_read.mjs");
const { handler } = await import("../../mri/serve/server.mjs");

const TOKEN = "t".repeat(40);
const lentAnswer = (extra) => ({ region: "left-knee", pack: "knee", preRead: [{ id: "anterior_cruciate_ligament" }], reader: "lent-knee", source: "model", ...extra });
let app, base, lender, far, service, lendBase, seen = [];
const listen = (server) => new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${server.address().port}`)));
before(async () => {
  app = http.createServer((req, res) => routes[`${req.method} ${new URL(req.url, "http://x").pathname}`](req, res));
  base = await listen(app);
  // A stand-in for the lending machine: it answers as mri/serve/server.mjs would, and notes what it was sent.
  lender = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const url = new URL(req.url, "http://x"), body = Buffer.concat(chunks).toString();
    seen.push({ call: `${req.method} ${url.pathname}`, name: url.searchParams.get("name"), auth: req.headers.authorization, body });
    const answer = (status, out) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(out)); };
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return answer(401, { error: { code: "no_token" } });
    if (url.pathname === "/api/mri/samples") return answer(200, { samples: [{ id: "kneemri-far", region: "right-knee", title: "Knee there", ready: true }, { id: "kneemri-k1", region: "right-knee", title: "Knee, both", ready: true }, { id: "spider-99", region: "lumbar-spine", title: "not lent", ready: true }] });
    if (url.pathname === "/api/mri/read") return JSON.parse(body).sample === "kneemri-k4" ? answer(404, { error: { code: "no_sample" } }) : answer(200, lentAnswer({ sample: JSON.parse(body).sample }));
    answer(200, lentAnswer({ name: url.searchParams.get("name"), images: ["data:image/png;base64,BBBB", "javascript:alert(1)"] }));
  });
  far = await listen(lender);
  service = http.createServer(handler(TOKEN));
  lendBase = await listen(service);
});
after(async () => { for (const s of [app, lender, service]) await new Promise((ok) => s.close(ok)); rmSync(dir, { recursive: true, force: true }); });
const borrow = (url = far, token = TOKEN) => { process.env.MRI_REMOTE_URL = url; process.env.MRI_REMOTE_TOKEN = token; seen = []; };
const read = (sample) => fetch(`${base}/api/mri/read`, { method: "POST", body: JSON.stringify({ sample }) }).then(async (r) => [r.status, await r.json()]);
const upload = (name, body) => fetch(`${base}/api/mri/upload?name=${encodeURIComponent(name)}`, { method: "POST", body }).then(async (r) => [r.status, await r.json()]);

test("a knee sample is read on the lending machine, with the token; a spine sample is read here", async () => {
  borrow();
  const [status, a] = await read("kneemri-k1");
  assert.equal(status, 200); assert.equal(a.reader, "lent-knee");
  assert.deepEqual(seen.map((s) => [s.call, s.auth, s.body]), [["POST /api/mri/read", `Bearer ${TOKEN}`, `{"sample":"kneemri-k1"}`]]);
  const [, s] = await read("spider-4");
  assert.equal(s.reader, "here-spine"); assert.equal(seen.length, 1); // nothing more went out
});

test("a sent-in knee scan goes to the lending machine whole, and only its PNG pictures come back", async () => {
  borrow();
  const [status, a] = await upload("my knee.npy", "volume-bytes");
  assert.equal(status, 200); assert.equal(a.reader, "lent-knee");
  assert.deepEqual(a.images, ["data:image/png;base64,BBBB"]);
  assert.deepEqual(seen.map((s) => [s.call, s.name, s.body]), [["POST /api/mri/upload", "my knee.npy", "volume-bytes"]]);
});

test("when the lending machine is away or refuses the token, this machine's own reader answers", async () => {
  borrow("http://127.0.0.1:1"); // nothing listens there
  assert.equal((await read("kneemri-k2"))[1].reader, "here-knee");
  assert.equal((await upload("k.npy", "bytes"))[1].reader, "here-knee");
  borrow(far, "wrong");
  assert.equal((await read("kneemri-k3"))[1].reader, "here-knee");
  borrow(); // it has the token but not this scan, which this machine holds
  assert.equal((await read("kneemri-k4"))[1].reader, "here-knee");
});

test("with no reader here either, the answer says the reading machine cannot be reached", async () => {
  borrow("http://127.0.0.1:1");
  process.env.MRI_KNEE_READER = path.join(dir, "missing.py");
  try {
    for (const [status, a] of [await read("kneemri-nowhere"), await read("kneemri-k5"), await upload("k.npy", "bytes")]) { assert.equal(status, 502); assert.equal(a.error.code, "reader_unreachable"); }
  } finally { process.env.MRI_KNEE_READER = knee; }
});

test("the sample list adds the lent reader's scans and leaves the other machine's other scans out", async () => {
  borrow();
  const a = await fetch(`${base}/api/mri/samples`).then((r) => r.json());
  assert.deepEqual(a.samples.map((s) => [s.id, s.title]), [["spider-4", "Lumbar spine, SPIDER patient 4"], ["kneemri-k2", "Knee, KneeMRI k2"], ["kneemri-k3", "Knee, KneeMRI k3"], ["kneemri-k4", "Knee, KneeMRI k4"], ["kneemri-k5", "Knee, KneeMRI k5"], ["kneemri-far", "Knee there"], ["kneemri-k1", "Knee, both"]]);
  borrow("http://127.0.0.1:1");
  assert.equal((await fetch(`${base}/api/mri/samples`).then((r) => r.json())).samples.length, 6); // away: this machine's own list
});

test("the lending service answers only a caller with its token, and serves nothing but the readers", async () => {
  delete process.env.MRI_REMOTE_URL; // as on the lending machine
  const call = (p, init = {}, token = TOKEN) => fetch(lendBase + p, { ...init, headers: token ? { authorization: `Bearer ${token}` } : {} }).then(async (r) => [r.status, await r.json()]);
  assert.deepEqual(await fetch(`${lendBase}/api/health`).then((r) => r.json()), { ok: true, mriReaders: true });
  for (const token of ["", "wrong", TOKEN + "x", TOKEN.slice(1)]) {
    const [status, a] = await call("/api/mri/upload?name=k.npy", { method: "POST", body: "bytes" }, token);
    assert.equal(status, 401); assert.equal(a.error.code, "no_token");
  }
  assert.equal((await call("/api/live/prompt", { method: "POST", body: "{}" }))[0], 404);
  assert.equal((await call("/", {}))[0], 404);
  const [status, a] = await call("/api/mri/upload?name=k.npy", { method: "POST", body: "bytes" });
  assert.equal(status, 200); assert.equal(a.reader, "here-knee"); assert.equal(a.region, "left-knee");
});
