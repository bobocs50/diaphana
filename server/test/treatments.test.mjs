import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chapter, library, loadLibraries, play } from "../routes/treatments.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const manifest = (pack) => new Set(JSON.parse(readFileSync(path.join(ROOT, "frontend", "public", "anatomy", `${pack}.manifest.json`), "utf8")).map((p) => p.id));
const libs = loadLibraries();
const knee = libs.knee;
const ids = manifest("knee");

// Every unit that carries a sentence: chapter steps, treatment steps, trade-offs, and their "varies" notes.
function sentences(lib) {
  const out = [];
  const add = (where, s) => { out.push({ where: `${where}/${s.id}`, s }); if (s.varies) out.push({ where: `${where}/${s.id}/varies`, s: s.varies }); };
  for (const c of lib.chapters) for (const s of c.steps) add(c.id, s);
  for (const t of lib.treatments) { for (const s of t.steps) add(t.id, s); for (const s of t.tradeoffs) add(t.id, s); }
  return out;
}

test("every sentence rests on at least one quote from a listed source", () => {
  for (const { where, s } of sentences(knee)) {
    assert.ok(s.text && s.text.trim(), `${where} has no text`);
    assert.ok(Array.isArray(s.claims) && s.claims.length > 0, `${where} has no source`);
    for (const c of s.claims) {
      assert.ok(knee.sources[c.source], `${where} cites unknown source ${c.source}`);
      assert.ok(c.quote && c.quote.trim().length >= 12, `${where} has an empty quote`);
    }
  }
});

test("every source has a publisher, a title and an https address", () => {
  for (const [id, s] of Object.entries(knee.sources)) {
    assert.ok(s.publisher && s.title, `${id} lacks publisher or title`);
    for (const u of [s.url, s.textUrl].filter(Boolean)) assert.match(u, /^https:\/\//, `${id}: ${u}`);
  }
});

test("no source is listed without being cited", () => {
  const used = new Set(sentences(knee).flatMap(({ s }) => s.claims.map((c) => c.source)));
  for (const g of Object.values(knee.groups)) for (const c of g.claims) used.add(c.source);
  assert.deepEqual(Object.keys(knee.sources).filter((id) => !used.has(id)), []);
});

test("every structure a step names is in the knee pack", () => {
  for (const g of Object.values(knee.groups)) for (const id of g.partIds) assert.ok(ids.has(id), `group names ${id}`);
  for (const { where, s } of sentences(knee)) {
    for (const id of s.partIds || []) assert.ok(ids.has(id), `${where} names ${id}`);
    for (const a of s.actions || []) {
      assert.ok(knee.mechanisms.includes(a.do), `${where} uses unknown mechanism ${a.do}`);
      for (const key of ["partId", "in", "along"]) if (a[key]) assert.ok(ids.has(a[key]), `${where}: ${a.do}.${key} = ${a[key]}`);
      if (a.group) assert.ok(knee.groups[a.group] || a.group === "muscle", `${where}: unknown group ${a.group}`);
    }
  }
});

test("a step tied to a variant names a variant its treatment has", () => {
  for (const t of knee.treatments) {
    const known = new Set(t.variants.map((v) => v.id));
    for (const s of [...t.steps, ...t.tradeoffs]) if (s.variant) assert.ok(known.has(s.variant), `${t.id}/${s.id}: ${s.variant}`);
  }
});

test("no sentence shows millimetres, degrees or percentages (D-028): numbers stay inside the quotes", () => {
  for (const { where, s } of sentences(knee)) assert.doesNotMatch(s.text, /\d\s?(mm|°|%|degrees|percent)/i, where);
});

test("the library says it has not been reviewed by a clinician until someone records that it has", () => {
  assert.ok(["unreviewed", "reviewed"].includes(knee.review.status));
  if (knee.review.status === "reviewed") assert.ok(knee.review.by && knee.review.date, "a review needs a name and a date");
});

test("play() returns one graft's steps in order and never mixes variants", () => {
  const ham = play(knee, "acl-reconstruction", "hamstring");
  const pat = play(knee, "acl-reconstruction", "patellar-tendon");
  assert.ok(ham.steps.some((s) => s.id === "harvest-hamstring") && !ham.steps.some((s) => s.id === "harvest-patellar"));
  assert.ok(pat.steps.some((s) => s.id === "harvest-patellar") && !pat.steps.some((s) => s.id === "harvest-hamstring"));
  const order = ham.steps.map((s) => s.id);
  assert.ok(order.indexOf("harvest-hamstring") < order.indexOf("tunnels") && order.indexOf("tunnels") < order.indexOf("pass-graft") && order.indexOf("pass-graft") < order.indexOf("fix-hamstring"));
  assert.equal(ham.steps[0].claims[0].publisher, knee.sources[knee.treatments[0].steps[0].claims[0].source].publisher);
  assert.equal(ham.steps[0].claims[0].textUrl, undefined);
  assert.equal(ham.review.status, knee.review.status);
});

test("play() refuses a treatment or a graft it does not have", () => {
  assert.equal(play(knee, "meniscus-repair"), null);
  assert.equal(play(knee, "acl-reconstruction", "quadriceps-tendon"), null);
  assert.equal(play(knee, "acl-rehabilitation").variant, null);
});

test("chapter() gives the trigger the doctor named and never one nobody chose (D-032)", () => {
  const lib = loadLibraries().knee;
  const none = chapter(lib, "how-it-happened");
  assert.deepEqual(none.triggers, ["turning", "landing", "contact"]);
  assert.equal(none.trigger, null);
  assert.ok(none.steps.length > 0 && none.steps.every((s) => !s.trigger));
  const turning = chapter(lib, "how-it-happened", "turning");
  assert.deepEqual(turning.steps.map((s) => s.trigger).filter(Boolean), ["turning"]);
  assert.equal(turning.steps.length, none.steps.length + 1);
  for (const s of turning.steps) for (const c of s.claims) assert.match(c.url, /^https:\/\//);
  assert.ok(turning.steps.some((s) => s.actions.some((a) => a.do === "flex" && a.state === "injury")));
});

test("chapter() refuses a chapter or a trigger it does not have", () => {
  const lib = loadLibraries().knee;
  assert.equal(chapter(lib, "nope"), null);
  assert.equal(chapter(lib, "how-it-happened", "falling"), null);
  assert.equal(chapter(lib, "why-it-gives-way", "turning"), null);
});

test("a pack named like an object's own property is no pack, not a crash", () => {
  assert.equal(library("constructor"), null);
  assert.equal(library("__proto__"), null);
  assert.equal(library("knee").pack, "knee");
});

test("the spine pack holds the lumbar demo's two steps, each on a quote, with ids of the body model", () => {
  const spine = library("spine"), body = manifest("body");
  assert.equal(spine.review.status, "unreviewed");
  const played = play(spine, "lumbar-exercise", null);
  assert.deepEqual(played.steps.map((s) => s.id), ["activity", "exercise"]);
  for (const s of played.steps) {
    assert.ok(s.claims.length > 0 && s.claims.every((c) => c.quote && /^https:\/\//.test(c.url) && c.publisher), s.id);
    for (const id of s.partIds) assert.ok(body.has(id), id);
    assert.doesNotMatch(s.text, /\d\s*(mm|°|%|degrees|percent)/i);
  }
});

test("the spine pack's operation is a second, named option: fragment removal and the same bend, on quotes", () => {
  const spine = library("spine"), body = manifest("body");
  // Exercise stays first; the operation is only ever played by its name (D-028: the doctor picks).
  assert.deepEqual(spine.treatments.map((t) => t.id), ["lumbar-exercise", "lumbar-microdiscectomy"]);
  assert.equal(play(spine, "unknown-treatment", null), null);
  const played = play(spine, "lumbar-microdiscectomy", null);
  assert.equal(played.kind, "surgical");
  assert.deepEqual(played.steps.map((s) => s.actions[0].motion), ["remove", "bend"]);
  for (const s of played.steps) {
    assert.ok(s.partIds.length && s.partIds.every((id) => body.has(id)), s.id);
    assert.ok(s.claims.length > 0 && s.claims.every((c) => c.quote && c.publisher && /^https:\/\//.test(c.url)), s.id);
    // What the operation does to pain, nerves or movement is not ours to say without a quote for it (D-029).
    assert.doesNotMatch(s.text, /\b(restor|recover|better|improv|reliev|heal|cure|pressing|press(es)? on)\w*/i, s.id);
    assert.doesNotMatch(s.text, /\d\s*(mm|°|%|degrees|percent)/i);
  }
});

