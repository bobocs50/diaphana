// The stage's take-home, kept on the server so the patient opens it on any device (Artem's bug, 2026-11-29):
// the doctor's stage saves what the take-home is drawn from when the visit is finished, and the patient's
// address (`/?visit=<visitId>`) brings it back once the visit code is entered.
// POST /api/takehome        { visitId, code, takeHome }  ->  { saved: true }
// POST /api/takehome/open   { visitId, code }            ->  { takeHome }, or 403 for a wrong code
// The code travels in the body, never in the address. Stored in memory with a JSON copy under data/takehome/
// (git-ignored), so a server restart keeps the demo.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";

const DIR = path.join(ROOT, "data", "takehome");
// The stage names its visits `stage-<uuid>`; nothing else reaches the file system.
const VISIT_ID = /^stage-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE = /^\d{6}$/;
// Enough for a typo or two; past it the visit stays shut, so the six digits cannot be tried through.
const MAX_WRONG = 10;
const saved = new Map();
const wrong = new Map();

const bad = (res, message) => send(res, 400, { error: { code: "bad_request", message } });

function load(visitId) {
  if (saved.has(visitId)) return saved.get(visitId);
  const file = path.join(DIR, `${visitId}.json`);
  if (!existsSync(file)) return null;
  try { const s = JSON.parse(readFileSync(file, "utf8")); saved.set(visitId, s); return s; } catch { return null; }
}

function sameCode(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

async function save(req, res) {
  let b;
  try { b = await readJson(req, 2_000_000); } catch (e) { return bad(res, e.message); }
  if (!VISIT_ID.test(String(b.visitId || ""))) return bad(res, "visitId is missing.");
  if (!CODE.test(String(b.code || ""))) return bad(res, "code must be six digits.");
  if (!b.takeHome || typeof b.takeHome !== "object" || Array.isArray(b.takeHome)) return bad(res, "takeHome is missing.");
  // A visit saved once keeps its code: saving again (the doctor finishing a second time) cannot change who opens it.
  const before = load(b.visitId);
  if (before && !sameCode(before.code, b.code)) return send(res, 403, { error: { code: "locked", message: "This visit was saved with another code." } });
  const entry = { visitId: b.visitId, code: b.code, takeHome: b.takeHome, at: Date.now() };
  saved.set(b.visitId, entry);
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(path.join(DIR, `${b.visitId}.json`), JSON.stringify(entry)); } catch { /* memory copy still serves */ }
  send(res, 200, { saved: true });
}

async function open(req, res) {
  let b;
  try { b = await readJson(req, 2_000); } catch (e) { return bad(res, e.message); }
  const visitId = String(b.visitId || "");
  if (!VISIT_ID.test(visitId)) return bad(res, "visitId is missing.");
  if ((wrong.get(visitId) ?? 0) >= MAX_WRONG) return send(res, 429, { error: { code: "too_many", message: "Too many wrong codes. Ask your doctor." } });
  const entry = load(visitId);
  if (!entry) return send(res, 404, { error: { code: "no_visit", message: "Your doctor has not finished this visit yet." } });
  if (!sameCode(entry.code, b.code ?? "")) {
    wrong.set(visitId, (wrong.get(visitId) ?? 0) + 1);
    return send(res, 403, { error: { code: "wrong_code", message: "That code is not right." } });
  }
  send(res, 200, { takeHome: entry.takeHome });
}

export const routes = { "POST /api/takehome": save, "POST /api/takehome/open": open };
export const health = () => ({});
