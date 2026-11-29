import { createHash, randomInt } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";
import { isUnlocked, normalizePhone } from "./visits.mjs";

const DIR = path.join(ROOT, "data", "takehome");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validVisit = (id) => typeof id === "string" && id.startsWith("stage-") && UUID.test(id.slice(6));
const fileFor = (id) => path.join(DIR, `${id}.json`);
const SAMPLE_PIN = "123456";

export const sampleTakeHomeEnabled = () => process.env.STAGE_SAMPLE_TAKEHOME === "1";

function load(visitId) {
  if (!validVisit(visitId)) return null;
  try {
    return JSON.parse(readFileSync(fileFor(visitId), "utf8"));
  } catch {
    return null;
  }
}

export function stageAccessFor(visitId) {
  const entry = load(visitId);
  if (!entry) return null;
  return { mode: entry.mode, accessPin: entry.accessPin, phone: entry.phone };
}

const bad = (res, message) => send(res, 400, { error: { code: "bad_request", message } });
const locked = (res) => send(res, 403, { error: { code: "locked", message: "Open this visit with the PIN from your doctor first." } });

async function save(req, res) {
  let body;
  try { body = await readJson(req, 2_000_000); } catch (error) { return bad(res, error.message); }
  const { visitId, saveKey, takeHome } = body ?? {};
  if (!validVisit(visitId)) return bad(res, "Visit ID is missing.");
  if (typeof saveKey !== "string" || !UUID.test(saveKey)) return bad(res, "Visit save key is missing.");
  if (!takeHome?.visit || !Array.isArray(takeHome.turns)) return bad(res, "Take-home is missing.");
  const mode = body.sample === true ? "sample" : "sms";
  if (mode === "sample" && !sampleTakeHomeEnabled()) {
    return send(res, 403, { error: { code: "sample_disabled", message: "Shared sample visits are disabled on this server." } });
  }
  const phone = mode === "sample" ? "" : normalizePhone(body.phone);
  if (mode === "sms" && !phone) return bad(res, "Enter the mobile number with its country code.");

  const saveKeyHash = createHash("sha256").update(saveKey).digest("hex");
  const draw = randomInt(999_999);
  const accessPin = mode === "sample" ? SAMPLE_PIN : String(draw + Number(draw >= Number(SAMPLE_PIN))).padStart(6, "0");
  try {
    mkdirSync(DIR, { recursive: true, mode: 0o700 });
    writeFileSync(fileFor(visitId), JSON.stringify({ mode, phone, saveKeyHash, accessPin, takeHome }), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code === "EEXIST") {
      const before = load(visitId);
      if (before?.saveKeyHash === saveKeyHash && before.mode === mode && before.phone === phone) {
        return send(res, 200, { accessPin: before.accessPin });
      }
      return locked(res);
    }
    return send(res, 500, { error: { code: "save_failed", message: "The visit could not be saved. Try again." } });
  }
  send(res, 200, { accessPin });
}

async function open(req, res) {
  let body;
  try { body = await readJson(req, 2_000); } catch (error) { return bad(res, error.message); }
  const visitId = body?.visitId;
  if (!validVisit(visitId)) return bad(res, "Visit ID is missing.");
  if (!isUnlocked(visitId, req)) return locked(res);
  const entry = load(visitId);
  if (!entry) return send(res, 404, { error: { code: "no_visit", message: "Your doctor has not finished this visit yet." } });
  send(res, 200, { takeHome: entry.takeHome });
}

export const routes = { "POST /api/takehome": save, "POST /api/takehome/open": open };
export const health = () => ({ sampleTakeHome: sampleTakeHomeEnabled() });
