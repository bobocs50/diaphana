// The patient's take-home record: everything from the visit, saved when the doctor ends it, opened by the
// patient only after the phone code passes. Shapes: docs/CONTRACTS.md ("Take-home record").
// POST /api/record          { visitId, doctor?, diagnosis, region, marks, facts?, summary?, diagrams?, sources?, cause?, discussedTreatments? }  ->  { saved: true }
// GET  /api/record?visitId= ->  the record plus happened, once isUnlocked(visitId); the sample visit opens without a code.
// Stored in memory with a JSON copy under data/records/ (git-ignored), so a server restart keeps the demo.
import { timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";
import { isUnlocked } from "./visits.mjs";
import { chapter, library, play } from "./treatments.mjs";

const DIR = path.join(ROOT, "data", "records");
const VISIT_ID = /^[\w-]{1,64}$/;
const KEBAB_OR_SNAKE = /^[a-z0-9]+([_-][a-z0-9]+)*$/;
const records = new Map();
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

// The triggers server/treatments/knee.json has a sentence for, as POST /api/live/prompt names them (D-032).
const TRIGGERS = ["turning", "landing", "contact"];
// "How it happened" is a chapter of the knee library only: on any other region its ACL sentences would be about
// a structure the visit is not about.
const KNEE_REGIONS = new Set(["left-knee", "right-knee"]);

// The cause is the sentence someone said in the room. A text that is too long is dropped, not cut, because a cut
// sentence is no longer what was said; a trigger outside the three becomes none, which shows the general step only.
function cleanCause(c) {
  if (!c || typeof c !== "object" || Array.isArray(c) || typeof c.text !== "string") return null;
  const text = c.text.replace(/\s+/g, " ").trim();
  if (!text || text.length > 1000) return null;
  return { trigger: TRIGGERS.includes(c.trigger) ? c.trigger : null, text };
}

// Only the doctor's choices are stored. A corrected script or citation then reaches an older visit (D-029).
function treatmentLibrary(region) {
  if (KNEE_REGIONS.has(region)) return library("knee");
  return region === "lumbar-spine" ? library("spine") : null;
}

function discussedChoices(items, lib) {
  if (items === undefined) return [];
  if (!Array.isArray(items)) return null;
  const choices = [];
  for (const item of items) {
    const treatment = lib?.treatments.find((t) => t.id === item?.treatment);
    if (!treatment) return null;
    const variant = item.variant ?? null;
    if (variant !== null && !treatment.variants.some((v) => v.id === variant)) return null;
    if (!choices.some((c) => c.treatment === treatment.id && c.variant === variant)) {
      choices.push({ treatment: treatment.id, variant });
    }
  }
  return choices;
}

function withScripts(r) {
  if (!r) return r;
  const cause = cleanCause(r.cause);
  const lib = cause && KNEE_REGIONS.has(r.region) ? library("knee") : null;
  const pack = treatmentLibrary(r.region);
  const discussedTreatments = [];
  for (const choice of Array.isArray(r.discussedTreatments) ? r.discussedTreatments : []) {
    const script = pack && choice && play(pack, choice.treatment, choice.variant);
    if (!script) continue;
    // play() defaults to the first graft. The take-home may identify one only when the doctor did (D-028).
    if (!choice.variant) {
      script.variant = null;
      script.steps = script.steps.filter((s) => !s.variant);
      script.tradeoffs = script.tradeoffs.filter((s) => !s.variant);
    }
    discussedTreatments.push(script);
  }
  return { ...r, cause, happened: (lib && chapter(lib, "how-it-happened", cause.trigger)?.steps) || [], discussedTreatments };
}

function clean(b) {
  const ids = (v) => list(v, 20).map((x) => clip(x, 80)).filter((x) => KEBAB_OR_SNAKE.test(x));
  return {
    visitId: b.visitId,
    savedAt: new Date().toISOString(),
    doctor: clip(b.doctor, 80),
    patientName: clip(b.patientName, 80),
    diagnosis: clip(b.diagnosis, 300),
    region: clip(b.region, 40),
    marks: list(b.marks, 20).map((m) => ({ id: clip(m?.id, 80), label: clip(m?.label, 80), kind: m?.kind === "noted" ? "noted" : "damaged", note: clip(m?.note, 160) })).filter((m) => KEBAB_OR_SNAKE.test(m.id)),
    facts: list(b.facts, 8).map((f) => ({ head: clip(f?.head, 120), body: clip(f?.body, 400) })).filter((f) => f.head),
    summary: {
      have: list(b.summary?.have, 6).map((s) => clip(s, 300)),
      next: list(b.summary?.next, 8).map((s) => clip(s, 300)),
      watch: list(b.summary?.watch, 6).map((s) => clip(s, 300)),
      sections: list(b.summary?.sections, 20).map((s) => ({ from: Number(s?.from) || 0, to: Number(s?.to) || 0, title: clip(s?.title, 120), said: clip(s?.said, 1200), partIds: ids(s?.partIds) })),
    },
    // F13 drawings are shown inline on the patient page; the page sanitises them before inserting
    diagrams: list(b.diagrams, 6).map((d) => ({ title: clip(d?.title, 120), request: clip(d?.request, 600), svg: String(d?.svg ?? "").slice(0, 900_000) })).filter((d) => d.svg.startsWith("<svg")),
    sources: list(b.sources, 8).map((s) => ({ title: clip(s?.title, 160), url: clip(s?.url, 400) })).filter((s) => /^https:\/\//.test(s.url)),
    cause: cleanCause(b.cause),
    sample: b.sample === true,
  };
}

function load(visitId) {
  if (records.has(visitId)) return records.get(visitId);
  const file = path.join(DIR, `${visitId}.json`);
  if (!existsSync(file)) return null;
  try { const r = JSON.parse(readFileSync(file, "utf8")); records.set(visitId, r); return r; } catch { return null; }
}

async function saveRecord(req, res) {
  const token = process.env.RECORD_WRITE_TOKEN;
  if (!token) return send(res, 503, { error: { code: "record_writes_disabled", message: "Legacy record writes are disabled." } });
  const expected = Buffer.from(token);
  const provided = Buffer.from(req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1] || "");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="Legacy record writes"');
    return send(res, 401, { error: { code: "record_writer_required", message: "Record writes require authorization." } });
  }
  let b;
  try { b = await readJson(req, 4_000_000); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  if (typeof b?.visitId !== "string" || !VISIT_ID.test(b.visitId)) return send(res, 400, { error: { code: "bad_request", message: "visitId is missing." } });
  if (b.visitId === "sample") return send(res, 403, { error: { code: "read_only", message: "The sample visit cannot be changed." } });
  const record = clean(b);
  if (!record.diagnosis) return send(res, 400, { error: { code: "bad_request", message: "diagnosis is missing." } });
  record.discussedTreatments = discussedChoices(b.discussedTreatments, treatmentLibrary(record.region));
  if (!record.discussedTreatments) return send(res, 400, { error: { code: "bad_request", message: "Invalid treatment or variant for this visit region." } });
  records.set(record.visitId, record);
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(path.join(DIR, `${record.visitId}.json`), JSON.stringify(record)); } catch { /* memory copy still serves */ }
  send(res, 200, { saved: true });
}

async function getRecord(req, res) {
  const visitId = new URL(req.url, "http://x").searchParams.get("visitId") || "";
  if (!VISIT_ID.test(visitId)) return send(res, 400, { error: { code: "bad_request", message: "visitId is missing." } });
  // never hand out a record before the phone code has passed
  if (visitId !== "sample" && !isUnlocked(visitId, req)) return send(res, 403, { error: { code: "locked", message: "Enter the code from the text message first." } });
  const record = visitId === "sample" ? sampleRecord() : load(visitId);
  if (!record) return send(res, 404, { error: { code: "no_record", message: "Your doctor has not finished this visit yet." } });
  send(res, 200, withScripts(record));
}

// For /api/live/answer (server/routes/live.mjs), which answers the patient's questions from this record: the same
// gate as GET /api/record, so a guessed visitId never has a locked patient's record read out.
export function recordFor(visitId, req) {
  if (visitId === "sample") return withScripts(sampleRecord());
  return VISIT_ID.test(String(visitId)) && isUnlocked(visitId, req) ? withScripts(load(visitId)) : null;
}

// The sample visit: a knee case built from real assets in the repo (an F13 drawing in samples/). Its texts are
// sample wording for the demo, marked as such on the page, not a medical statement about a real patient.
let sample = null;
function sampleRecord() {
  if (sample) return sample;
  let svg = "";
  try { svg = readFileSync(path.join(ROOT, "samples", "knee-labelled.svg"), "utf8"); } catch { /* page shows the 3D only */ }
  sample = clean({
    visitId: "sample", sample: true, doctor: "Dr. Weber, orthopaedics", patientName: "Lukas",
    diagnosis: "Complete tear of the anterior cruciate ligament (ACL), left knee",
    region: "left-knee",
    marks: [
      { id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "damaged", note: "complete tear" },
    ],
    facts: [
      { head: "What you noticed", body: "You described your left knee giving way on stairs." },
      { head: "What the ACL does", body: "The ACL helps keep the shin bone from sliding forward under the thigh bone." },
    ],
    summary: {
      have: ["A complete tear of the ACL in your left knee.", "Both menisci look intact."],
      next: ["You and your doctor will decide together about surgery at your next visit in two weeks."],
      watch: [],
      sections: [
        { from: 8, to: 15, title: "What the scan shows", said: "Your left knee has a complete tear of the anterior cruciate ligament, the ACL.", partIds: ["anterior_cruciate_ligament"] },
        { from: 15, to: 22, title: "Why your knee can give way", said: "That is the band inside the knee that keeps the shin bone from sliding forward.", partIds: ["anterior_cruciate_ligament", "tibia"] },
        { from: 22, to: 22, title: "The menisci", said: "The menisci look fine.", partIds: ["medial_meniscus", "lateral_meniscus"] },
      ],
    },
    diagrams: svg ? [{ title: "Left knee, front view (adapted from the F13 drawing)", request: "labelled front view of a right knee joint", svg }] : [],
  });
  return sample;
}

export const routes = { "POST /api/record": saveRecord, "GET /api/record": getRecord };
export const health = () => ({});
