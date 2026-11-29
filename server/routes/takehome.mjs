// The stage's take-home, kept on the server so the patient opens it on any device (Artem's bug, 2026-11-29):
// the doctor's stage saves what the take-home is drawn from when the visit is finished, and the patient's
// address (`/?visit=<visitId>`) brings it back once the visit code is entered.
// POST /api/takehome        { visitId, code, takeHome, writeToken? }  ->  { saved: true, writeToken? }
// POST /api/takehome/open   { visitId, code }                         ->  { takeHome }, or 403 for a wrong code
//
// Who may write (Aikido blue review, 2026-11-29): the visit code only reads. The first save of a visit hands
// the doctor's browser a write token of its own, and only that token saves the visit again; the server keeps
// a hash of it, never the token. Doctor logins stay out of scope while the phone code is parked.
// What is kept is bounded: an entry is at most MAX_BYTES, there are at most MAX_ENTRIES (the oldest go first,
// file and all), and an entry is gone after MAX_AGE_DAYS. The code travels in a body, never in the address.
// Stored in memory with a JSON copy under data/takehome/ (git-ignored), so a server restart keeps the demo.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync, rmSync } from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";

// TAKEHOME_DIR moves it, so the tests never touch the entries of a running stage.
const DIR = process.env.TAKEHOME_DIR || path.join(ROOT, "data", "takehome");
// The stage names its visits `stage-<uuid>`; nothing else reaches the file system.
const VISIT_ID = /^stage-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE = /^\d{6}$/;
const TOKEN = /^[0-9a-f]{64}$/;
// Enough for a typo or two; past it the visit stays shut, so the six digits cannot be tried through.
const MAX_WRONG = 10;
const num = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);
const MAX_ENTRIES = num(process.env.TAKEHOME_MAX_ENTRIES, 500);
const MAX_BYTES = num(process.env.TAKEHOME_MAX_BYTES, 512_000);
const MAX_AGE_MS = num(process.env.TAKEHOME_MAX_AGE_DAYS, 30) * 24 * 3600 * 1000;
const saved = new Map();
const wrong = new Map();

const bad = (res, message) => send(res, 400, { error: { code: "bad_request", message } });
const hash = (token) => createHash("sha256").update(String(token)).digest("hex");
const fileOf = (visitId) => path.join(DIR, `${visitId}.json`);

function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

function forget(visitId) {
  saved.delete(visitId);
  wrong.delete(visitId);
  try { rmSync(fileOf(visitId), { force: true }); } catch { /* nothing to remove */ }
}

/** The entry of a visit, or null; an entry past its age is forgotten here, file and all. */
function load(visitId) {
  let entry = saved.get(visitId) ?? null;
  if (!entry && existsSync(fileOf(visitId))) {
    try { entry = JSON.parse(readFileSync(fileOf(visitId), "utf8")); } catch { entry = null; }
  }
  if (!entry) return null;
  if (!(Date.now() - Number(entry.at) < MAX_AGE_MS)) {
    forget(visitId);
    return null;
  }
  saved.set(visitId, entry);
  return entry;
}

/** Keeps at most MAX_ENTRIES visits, counting the ones on disk: the oldest go first. */
function trim() {
  let files = [];
  try { files = readdirSync(DIR).filter((f) => VISIT_ID.test(f.replace(/\.json$/, ""))); } catch { /* no folder yet */ }
  const ids = new Set([...saved.keys(), ...files.map((f) => f.replace(/\.json$/, ""))]);
  if (ids.size <= MAX_ENTRIES) return;
  const age = (id) => saved.get(id)?.at ?? (() => { try { return statSync(fileOf(id)).mtimeMs; } catch { return 0; } })();
  const oldest = [...ids].sort((a, b) => age(a) - age(b));
  for (const id of oldest.slice(0, ids.size - MAX_ENTRIES)) forget(id);
}

async function save(req, res) {
  if (Number(req.headers["content-length"] || 0) > MAX_BYTES) return send(res, 413, { error: { code: "too_large", message: "The take-home is too large." } });
  let b;
  try { b = await readJson(req, MAX_BYTES); } catch (e) { return bad(res, e.message); }
  if (!VISIT_ID.test(String(b.visitId || ""))) return bad(res, "visitId is missing.");
  if (!CODE.test(String(b.code || ""))) return bad(res, "code must be six digits.");
  if (!b.takeHome || typeof b.takeHome !== "object" || Array.isArray(b.takeHome)) return bad(res, "takeHome is missing.");
  const before = load(b.visitId);
  // A visit saved before is saved again only with its write token: never with the code the patient holds.
  if (before) {
    if (!TOKEN.test(String(b.writeToken || "")) || !same(before.writeHash, hash(b.writeToken))) {
      return send(res, 403, { error: { code: "locked", message: "This visit can only be saved again from where it was finished." } });
    }
    const entry = { ...before, code: before.code, takeHome: b.takeHome, at: Date.now() };
    saved.set(b.visitId, entry);
    try { writeFileSync(fileOf(b.visitId), JSON.stringify(entry)); } catch { /* memory copy still serves */ }
    return send(res, 200, { saved: true });
  }
  const writeToken = randomBytes(32).toString("hex");
  const entry = { visitId: b.visitId, code: b.code, writeHash: hash(writeToken), takeHome: b.takeHome, at: Date.now() };
  saved.set(b.visitId, entry);
  try { mkdirSync(DIR, { recursive: true }); writeFileSync(fileOf(b.visitId), JSON.stringify(entry)); } catch { /* memory copy still serves */ }
  trim();
  send(res, 200, { saved: true, writeToken });
}

async function open(req, res) {
  let b;
  try { b = await readJson(req, 2_000); } catch (e) { return bad(res, e.message); }
  const visitId = String(b.visitId || "");
  if (!VISIT_ID.test(visitId)) return bad(res, "visitId is missing.");
  const entry = load(visitId);
  if (!entry) return send(res, 404, { error: { code: "no_visit", message: "Your doctor has not finished this visit yet." } });
  if ((wrong.get(visitId) ?? 0) >= MAX_WRONG) return send(res, 429, { error: { code: "too_many", message: "Too many wrong codes. Ask your doctor." } });
  if (!same(entry.code, b.code ?? "")) {
    wrong.set(visitId, (wrong.get(visitId) ?? 0) + 1);
    return send(res, 403, { error: { code: "wrong_code", message: "That code is not right." } });
  }
  send(res, 200, { takeHome: entry.takeHome });
}

export const routes = { "POST /api/takehome": save, "POST /api/takehome/open": open };
export const health = () => ({});
