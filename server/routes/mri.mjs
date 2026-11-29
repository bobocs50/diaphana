// MRI intake: the patient's scan opens the dashboard on the part of the body it shows (D-022).
// POST /api/mri  { images: [data URL], report? }
//   ->  { region, pack, findings: [{ id, label, kind, note, source }], context: [id], source }
// Gemini names the region from the images. What is wrong comes only from the written report (Q-014, R3).
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";
import { budget, caller, TOO_MANY } from "./mri_budget.mjs";
import { generateJson, geminiKey, geminiModel } from "../lib/gemini.mjs";
import { spineFindings, LUMBAR_IDS } from "./mri_spine.mjs";
import { findingsFromText } from "../../web/src/body3d/findings.js";

const ANATOMY = path.join(ROOT, "frontend", "public", "anatomy");
const manifest = (name) => new Map(JSON.parse(readFileSync(path.join(ANATOMY, `${name}.manifest.json`), "utf8")).map((p) => [p.id, p]));
const PACKS = { knee: manifest("knee"), body: manifest("body") };
// Shown faded around a knee finding so the joint reads as a knee.
const KNEE_CONTEXT = ["femur", "tibia", "fibula", "patella"];

const SYSTEM = `You are shown one to six slices of one MRI scan. Say which body part the scan shows.
- part is "knee", "lumbar-spine" or "other". Choose "other" when you are not sure or the images are not an MRI.
- Do not describe findings, diagnoses or anything that looks abnormal.`;
const SCHEMA = { type: "OBJECT", properties: { part: { type: "STRING", enum: ["knee", "lumbar-spine", "other"] } }, required: ["part"] };

const DATA_URL = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/;
const clip = (v, n) => String(v ?? "").trim().slice(0, n);

// The report's own words name the part: used for the knee's side, and for the region when there is no Gemini key.
export function partFromReport(report) {
  const spine = /\b(lumbar|spine|spinal|disc|disk|vertebra\w*|L[1-5]\b|sacr\w+)/i.test(report), knee = /\b(knee|menisc\w+|cruciate|acl|pcl|patell\w+)\b/i.test(report);
  return knee && !spine ? "knee" : spine && !knee ? "lumbar-spine" : null;
}
export function kneeSide(report) {
  const l = /\bleft\b/i.test(report), r = /\bright\b/i.test(report);
  return l && !r ? "left" : "right"; // same default as the focus view
}

// part + report -> the answer. No network: everything a wrong Gemini answer could add is checked against the manifests here.
export function describe(part, report) {
  if (part === "knee") {
    const pack = PACKS.knee;
    const findings = findingsFromText(report, new Set(pack.keys())).map((f) => ({ id: f.id, label: pack.get(f.id).label, kind: f.kind, note: clip(f.phrase, 80), source: "report" }));
    return { region: `${kneeSide(report)}-knee`, pack: "knee", findings, context: KNEE_CONTEXT.filter((id) => pack.has(id)) };
  }
  if (part === "lumbar-spine") {
    const pack = PACKS.body;
    const findings = spineFindings(report, new Set(pack.keys())).map((f) => ({ id: f.id, label: f.label, kind: f.kind, note: clip(f.phrase, 80), source: "report" }));
    return { region: "lumbar-spine", pack: "body", findings, context: LUMBAR_IDS.filter((id) => pack.has(id)) };
  }
  return { region: null, pack: null, findings: [], context: [] };
}

const intakesOver = budget(30);
async function intake(req, res) {
  if (intakesOver(caller(req))) return send(res, 429, TOO_MANY);
  let body;
  try { body = await readJson(req, 8_000_000); } catch (e) { return send(res, e.message === "too large" ? 413 : 400, { error: { code: "bad_request", message: e.message } }); }
  const images = (Array.isArray(body.images) ? body.images : []).slice(0, 6).map((u) => DATA_URL.exec(String(u))).filter(Boolean).map((m) => ({ mime: m[1], data: m[2] }));
  const report = clip(body.report, 6_000);
  if (!images.length && !report) return send(res, 400, { error: { code: "bad_request", message: "Send images of the scan (PNG or JPEG data URLs) or the report text." } });
  if (images.length && geminiKey() && geminiModel()) {
    try {
      const raw = await generateJson({ system: SYSTEM, user: "Which body part does this scan show?", schema: SCHEMA, images });
      return send(res, 200, { ...describe(SCHEMA.properties.part.enum.includes(raw?.part) ? raw.part : "other", report), source: "gemini" });
    } catch (e) {
      // The cause and trace stay in the server log: they name internal paths and the upstream answer (aikido round 19)
      console.error(`POST /api/mri: Gemini failed: ${e.message}`);
      return send(res, 502, { error: { code: "gemini_error", message: "Gemini could not read the scan." } });
    }
  }
  send(res, 200, { ...describe(partFromReport(report), report), source: "sample" });
}

export const routes = { "POST /api/mri": intake };
export const health = () => ({ gemini: Boolean(geminiKey() && geminiModel()) });
