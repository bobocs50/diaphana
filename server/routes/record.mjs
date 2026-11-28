// The patient's take-home record: everything from the visit, saved when the doctor ends it, opened by the
// patient only after the phone code passes. Shapes: docs/CONTRACTS.md ("Take-home record").
// POST /api/record          { visitId, doctor?, diagnosis, region, marks, facts?, summary?, diagrams?, sources? }  ->  { saved: true }
// GET  /api/record?visitId= ->  the record, once isUnlocked(visitId); the sample visit opens without a code.
// Stored in memory with a JSON copy under data/records/ (git-ignored), so a server restart keeps the demo.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";
import { isUnlocked } from "./visits.mjs";

const DIR = path.join(ROOT, "data", "records");
const VISIT_ID = /^[\w-]{1,64}$/;
const KEBAB_OR_SNAKE = /^[a-z0-9]+([_-][a-z0-9]+)*$/;
const records = new Map();
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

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
  let b;
  try { b = await readJson(req, 4_000_000); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  if (!VISIT_ID.test(String(b.visitId || ""))) return send(res, 400, { error: { code: "bad_request", message: "visitId is missing." } });
  if (b.visitId === "sample") return send(res, 403, { error: { code: "read_only", message: "The sample visit cannot be changed." } });
  const record = clean(b);
  if (!record.diagnosis) return send(res, 400, { error: { code: "bad_request", message: "diagnosis is missing." } });
  records.set(record.visitId, record);
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(path.join(DIR, `${record.visitId}.json`), JSON.stringify(record)); } catch { /* memory copy still serves */ }
  send(res, 200, { saved: true });
}

async function getRecord(req, res) {
  const visitId = new URL(req.url, "http://x").searchParams.get("visitId") || "";
  if (!VISIT_ID.test(visitId)) return send(res, 400, { error: { code: "bad_request", message: "visitId is missing." } });
  // never hand out a record before the phone code has passed
  if (visitId !== "sample" && !isUnlocked(visitId)) return send(res, 403, { error: { code: "locked", message: "Enter the code from the text message first." } });
  const record = visitId === "sample" ? sampleRecord() : load(visitId);
  if (!record) return send(res, 404, { error: { code: "no_record", message: "Your doctor has not finished this visit yet." } });
  send(res, 200, record);
}

// For /api/live/answer (server/routes/live.mjs), which answers the patient's questions from this record: the same
// gate as GET /api/record, so a guessed visitId never has a locked patient's record read out.
export function recordFor(visitId) {
  if (visitId === "sample") return sampleRecord();
  return VISIT_ID.test(String(visitId)) && isUnlocked(visitId) ? load(visitId) : null;
}

// The sample visit: a knee case built from real assets in the repo (an F13 drawing in samples/). Its texts are
// sample wording for the demo, marked as such on the page, not a medical statement about a real patient.
let sample = null;
function sampleRecord() {
  if (sample) return sample;
  let svg = "";
  try { svg = readFileSync(path.join(ROOT, "samples", "knee-labelled.svg"), "utf8"); } catch { /* page shows the 3D only */ }
  sample = clean({
    visitId: "sample", sample: true, doctor: "Dr. Weber, orthopaedics", patientName: "Sam",
    diagnosis: "Complete tear of the anterior cruciate ligament (ACL) and a small tear of the medial meniscus, right knee",
    region: "right-knee",
    marks: [
      { id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "damaged", note: "complete tear" },
      { id: "medial_meniscus", label: "Medial meniscus", kind: "damaged", note: "small tear" },
    ],
    facts: [
      { head: "The ACL holds the shin bone in place", body: "It runs inside the knee from the thigh bone to the shin bone and stops the shin bone sliding forward." },
      { head: "The meniscus is a cushion", body: "Two C-shaped pads of cartilage sit between the thigh bone and the shin bone. Yours has a small tear on the inner side." },
    ],
    summary: {
      have: ["A complete tear of the ACL in your right knee.", "A small tear of the inner (medial) meniscus."],
      next: ["See the physiotherapist this week to start exercises.", "Come back in two weeks to decide together about surgery."],
      watch: ["Call us if the knee locks, gives way, or swells a lot."],
      sections: [
        { from: 0, to: 35, title: "What the MRI shows", said: "Your MRI shows that the anterior cruciate ligament in your right knee is completely torn.", partIds: ["anterior_cruciate_ligament"] },
        { from: 35, to: 70, title: "The meniscus", said: "There is also a small tear in the medial meniscus, the cushion on the inner side of the knee.", partIds: ["medial_meniscus"] },
        { from: 70, to: 110, title: "Why the knee feels unstable", said: "Without the ACL the shin bone can slide forward under the femur, so the knee can give way when you turn.", partIds: ["anterior_cruciate_ligament", "tibia", "femur"] },
      ],
    },
    diagrams: svg ? [{ title: "Your knee, front view (drawn by F13)", request: "labelled front view of a left knee joint", svg }] : [],
  });
  return sample;
}

export const routes = { "POST /api/record": saveRecord, "GET /api/record": getRecord };
export const health = () => ({});
