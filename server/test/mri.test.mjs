import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spineFindings } from "../routes/mri_spine.mjs";

// No key: the route must answer from the report alone and never call out.
process.env.GEMINI_API_KEY = ""; process.env.GEMINI_MODEL = "";
const { routes, describe, partFromReport, kneeSide } = await import("../routes/mri.mjs");

const ids = (fs) => fs.map((f) => [f.id, f.kind]);

test("a herniated disc is marked on the disc named after the vertebra above it", () => {
  assert.deepEqual(ids(spineFindings("Disc herniation at L4-L5. L3-L4 is normal.")), [["intervertebral_disk_of_fourth_lumbar_vertebra", "damaged"]]);
  assert.deepEqual(ids(spineFindings("L5/S1: broad-based disc bulge")), [["intervertebral_disk_of_fifth_lumbar_vertebra", "noted"]]);
  assert.deepEqual(ids(spineFindings("Disc narrowing L4-5")), [["intervertebral_disk_of_fourth_lumbar_vertebra", "noted"]]);
  assert.deepEqual(ids(spineFindings("L3-L4: disc herniation, disc narrowing")), [["intervertebral_disk_of_third_lumbar_vertebra", "damaged"]]);
});

test("a vertebra on its own is the vertebra, and a range of levels marks nothing", () => {
  assert.deepEqual(ids(spineFindings("Compression fracture of L2")), [["second_lumbar_vertebra", "damaged"]]);
  assert.deepEqual(ids(spineFindings("Sagittal T2 from L1-L5")), []);
  assert.deepEqual(ids(spineFindings("No herniation at L4-L5")), []);
  assert.deepEqual(ids(spineFindings("L4-L5 herniation without stenosis")), [["intervertebral_disk_of_fourth_lumbar_vertebra", "damaged"]]);
});

test("the report names the part and the knee's side", () => {
  assert.equal(partFromReport("MRI lumbar spine: herniation at L4-L5"), "lumbar-spine");
  assert.equal(partFromReport("MRI left knee: ACL tear"), "knee");
  assert.equal(partFromReport("MRI"), null);
  assert.equal(kneeSide("MRI left knee"), "left");
  assert.equal(kneeSide("knee"), "right");
});

test("every id in an answer is in that region's manifest, with a label", () => {
  const knee = describe("knee", "MRI left knee: partial tear of the anterior cruciate ligament. PCL intact.");
  assert.equal(knee.region, "left-knee"); assert.equal(knee.pack, "knee");
  assert.deepEqual(knee.findings.map((f) => [f.id, f.label, f.kind, f.source]), [["anterior_cruciate_ligament", "Anterior cruciate ligament", "damaged", "report"]]);
  const spine = describe("lumbar-spine", "Disc herniation at L3-L4");
  assert.equal(spine.region, "lumbar-spine"); assert.equal(spine.pack, "body");
  assert.deepEqual(spine.findings.map((f) => [f.id, f.label]), [["intervertebral_disk_of_third_lumbar_vertebra", "L3-L4 disc"]]);
  assert.equal(spine.context.length, 11);
  assert.deepEqual(describe("other", "tear of the ACL"), { region: null, pack: null, findings: [], context: [] });
  assert.deepEqual(describe("lumbar-spine", "").findings, []);
});

test("POST /api/mri without a key answers from the report and says so", async () => {
  const app = http.createServer((req, res) => routes["POST /api/mri"](req, res));
  await new Promise((ok) => app.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${app.address().port}/api/mri`;
  const post = (body) => fetch(url, { method: "POST", body: JSON.stringify(body) }).then(async (r) => [r.status, await r.json()]);
  const [s1, a] = await post({ report: "MRI lumbar spine. Disc herniation at L5-S1." });
  assert.equal(s1, 200); assert.equal(a.source, "sample"); assert.equal(a.region, "lumbar-spine");
  assert.equal(a.findings[0].id, "intervertebral_disk_of_fifth_lumbar_vertebra");
  const [s2] = await post({});
  assert.equal(s2, 400);
  const [s3, c] = await post({ images: ["data:text/html;base64,AAAA"], report: "" });
  assert.equal(s3, 400); assert.equal(c.error.code, "bad_request");
  await new Promise((ok) => app.close(ok));
});

test("one address gets a fixed number of scans in a window, so a caller cannot run up the bill (AI pentest 64455773)", async () => {
  const { budget } = await import("../routes/mri_budget.mjs");
  const over = budget(2, 1_000);
  assert.deepEqual([over("a", 0), over("a", 1), over("a", 2), over("b", 2), over("a", 1_500)], [false, false, true, false, false]);
  const app = http.createServer((req, res) => routes["POST /api/mri"](req, res));
  await new Promise((ok) => app.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${app.address().port}/api/mri`;
  let last = 0;
  for (let i = 0; i < 31 && last !== 429; i += 1) last = (await fetch(url, { method: "POST", body: "{}" })).status;
  assert.equal(last, 429);
  await new Promise((ok) => app.close(ok));
});
