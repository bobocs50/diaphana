import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Stand-ins for the Python readers: the route is tested without models, weights or a network.
const dir = mkdtempSync(path.join(tmpdir(), "mri-read-"));
mkdirSync(path.join(dir, "spider")); mkdirSync(path.join(dir, "kneemri"));
writeFileSync(path.join(dir, "spider", "4_t2.mha"), "x"); writeFileSync(path.join(dir, "spider", "4_t2_mask.mha"), "x");
writeFileSync(path.join(dir, "kneemri", "k1.npy"), "x"); writeFileSync(path.join(dir, "kneemri", "bad.npy"), "x");
writeFileSync(path.join(dir, "kneemri", "cases.json"), JSON.stringify([{ file: "k1.npy" }, { file: "bad.npy" }]));
const spine = path.join(dir, "spine.mjs"), knee = path.join(dir, "knee.mjs");
writeFileSync(spine, `console.log(JSON.stringify({ region: "lumbar-spine", reader: "fake-spine", mask_source: process.argv.includes("--mask") ? "expert" : "totalspineseg", seconds: 1.234, caveats: ["ranking only"], levels: [
  { level: "L5-S1", rank: 2, herniation: 0.4, flag: false, measurements: { protrusion_mm: 1.1 } },
  { level: "L4-L5", rank: 1, herniation: 0.83, flag: true, measurements: { protrusion_mm: 3.94 } },
  { level: "L9-L10", rank: 3, herniation: 0.9, flag: true, measurements: {} } ] }));`);
writeFileSync(knee, `if (process.argv[2].endsWith("bad.npy")) { console.log(JSON.stringify({ error: { code: "bad_volume", message: "not a knee volume" } })); process.exit(2); }
console.log(JSON.stringify({ region: "knee", reader: "fake-knee", seconds: 8, acl: { score: 0.941, band: "likely" }, unvalidated: { medial_meniscus: 0.9 }, caveats: [] }));`);
const preview = path.join(dir, "preview.mjs");
writeFileSync(preview, `console.log(JSON.stringify({ images: ["data:image/png;base64,AAAA", "javascript:alert(1)"] }));`);
process.env.MRI_PREVIEW = preview;
process.env.GEMINI_API_KEY = ""; process.env.GEMINI_MODEL = ""; // no key: the body-part check is skipped and nothing is called
process.env.MRI_DATA_DIR = dir; process.env.MRI_PYTHON = process.execPath; process.env.MRI_SPINE_READER = spine; process.env.MRI_KNEE_READER = knee;
const { routes, discId, spinePreRead, kneePreRead } = await import("../routes/mri_read.mjs");

let app, base;
before(async () => {
  app = http.createServer((req, res) => routes[`${req.method} ${new URL(req.url, "http://x").pathname}`](req, res));
  await new Promise((ok) => app.listen(0, "127.0.0.1", ok)); base = `http://127.0.0.1:${app.address().port}`;
});
after(async () => { await new Promise((ok) => app.close(ok)); rmSync(dir, { recursive: true, force: true }); });
const post = (body) => fetch(`${base}/api/mri/read`, { method: "POST", body: JSON.stringify(body) }).then(async (r) => [r.status, await r.json()]);

test("a level maps to the disc named after the vertebra above it, and unknown levels map to nothing", () => {
  assert.equal(discId("L4-L5"), "intervertebral_disk_of_fourth_lumbar_vertebra");
  assert.equal(discId("L5-S1"), "intervertebral_disk_of_fifth_lumbar_vertebra");
  assert.equal(discId("L9-L10"), null);
});

test("the spine pre-read is ranked, carries the measurement, and never invents a level", async () => {
  const [status, a] = await post({ sample: "spider-4" });
  assert.equal(status, 200);
  assert.equal(a.region, "lumbar-spine"); assert.equal(a.pack, "body"); assert.equal(a.source, "model"); assert.equal(a.maskSource, "expert");
  assert.deepEqual(a.preRead.map((p) => [p.id, p.rank, p.kind, p.flagged]), [
    ["intervertebral_disk_of_fourth_lumbar_vertebra", 1, "suggested", true], ["intervertebral_disk_of_fifth_lumbar_vertebra", 2, "suggested", false]]);
  assert.match(a.preRead[0].note, /3\.9 mm/);
  assert.match(a.notice, /doctor to confirm/);
});

test("the knee pre-read marks only the validated structure", async () => {
  const [status, a] = await post({ sample: "kneemri-k1" });
  assert.equal(status, 200); assert.equal(a.pack, "knee");
  assert.deepEqual(a.preRead.map((p) => [p.id, p.note]), [["anterior_cruciate_ligament", "likely injured"]]); // the meniscus score has no ground truth: not shown
  assert.deepEqual(kneePreRead({ acl: { score: 0.2, band: "none" } }), []);
  assert.deepEqual(spinePreRead({}), []);
});

test("an unknown sample is 404 and a reader's own error is passed on as 502", async () => {
  assert.equal((await post({ sample: "nope" }))[0], 404);
  const [status, a] = await post({ sample: "kneemri-bad" });
  assert.equal(status, 502); assert.equal(a.error.code, "reader_error"); assert.match(a.error.message, /not a knee volume/);
});

test("samples are listed with whether their reader is installed", async () => {
  const a = await fetch(`${base}/api/mri/samples`).then((r) => r.json());
  assert.deepEqual(a.samples.map((s) => [s.id, s.region, s.ready]), [["spider-4", "lumbar-spine", true], ["kneemri-k1", "right-knee", true], ["kneemri-bad", "right-knee", true]]);
});

const send = (name, body) => fetch(`${base}/api/mri/upload?name=${encodeURIComponent(name)}`, { method: "POST", body }).then(async (r) => [r.status, await r.json()]);

test("a sent-in knee scan is read by the knee reader and comes back with pictures to show", async () => {
  const [status, a] = await send("my knee.npy", "volume-bytes");
  assert.equal(status, 200);
  assert.equal(a.region, "right-knee"); assert.equal(a.pack, "knee"); assert.equal(a.source, "model");
  assert.deepEqual(a.preRead.map((p) => p.id), ["anterior_cruciate_ligament"]);
  assert.deepEqual(a.images, ["data:image/png;base64,AAAA"]); // anything that is not a PNG data URL is dropped
  assert.match(a.notice, /doctor to confirm/);
});

test("a sent-in spine scan uses the dataset's outline only when it is byte for byte a demo scan", async () => {
  const [, same] = await send("anything.mha", "x"); // the demo file written above holds "x"
  assert.equal(same.region, "lumbar-spine"); assert.equal(same.maskSource, "expert");
  const [, other] = await send("other.nii.gz", "y");
  assert.equal(other.maskSource, "totalspineseg");
});

test("a file of another kind, or an empty one, is refused before any reader runs", async () => {
  assert.equal((await send("scan.dcm", "x"))[0], 415);
  assert.equal((await send("../../etc/passwd", "x"))[0], 415);
  assert.equal((await send("scan.npy", ""))[0], 400);
});

