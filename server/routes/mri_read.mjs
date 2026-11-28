// AI pre-read of a scan (D-027): a reader built for the job looks at the volume and says where a doctor should look first.
// GET  /api/mri/samples            -> { samples: [{ id, region, title, ready }] }
// POST /api/mri/read { sample }    -> { region, pack, preRead: [{ id, label, kind, rank, score, note, measurements }], reader, caveats, seconds, source: "model" }
// The readers are Python tools under mri/ (mri/spine/README.md, mri/knee/README.md). Nothing here is a diagnosis (R3):
// every item is "suggested", shown apart from the report's findings, for the doctor to confirm.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";
import { LUMBAR_IDS } from "./mri_spine.mjs";

const MRI = path.join(ROOT, "mri");
const DATA = () => process.env.MRI_DATA_DIR || path.join(MRI, "data");
// A reader may bring its own environment when its pinned packages clash with the shared one.
const python = (reader) => process.env.MRI_PYTHON || [path.join(MRI, reader, ".venv"), path.join(MRI, ".venv")].map((v) => path.join(v, "bin", "python")).find(existsSync) || "";
const script = (reader) => process.env[`MRI_${reader.toUpperCase()}_READER`] || path.join(MRI, reader, "read.py");

const ORD = { 1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth" };
// BodyParts3D names a disc after the vertebra above it; T12-L1 is its one unnamed "intervertebral_disk".
export function discId(level) {
  const m = /^L([1-5])-(?:L[2-5]|S1)$/.exec(level);
  return m ? `intervertebral_disk_of_${ORD[m[1]]}_lumbar_vertebra` : level === "T12-L1" ? "intervertebral_disk" : null;
}
const CONTEXT = { body: LUMBAR_IDS, knee: ["femur", "tibia", "fibula", "patella"] }; // kept visible, faded, around what is marked
const round = (v, n = 2) => (Number.isFinite(v) ? Number(v.toFixed(n)) : null);

// Reader output -> what the dashboard shows. Kept apart from the Python so the wording and the ids are checked in one place.
export function spinePreRead(out) {
  const levels = (Array.isArray(out?.levels) ? out.levels : []).filter((l) => discId(l.level) && Number.isFinite(l.herniation));
  // The reader ranks levels; it cannot say that nothing is wrong. So the top level is always shown, never a clean bill.
  return levels.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).slice(0, 3).map((l, i) => {
    const mm = l.measurements?.protrusion_mm;
    return {
      id: discId(l.level), label: `${l.level} disc`, kind: "suggested", rank: i + 1, score: round(l.herniation),
      note: i === 0 ? (Number.isFinite(mm) ? `look here first: disc reaches ${round(mm, 1)} mm behind the vertebral line` : "look here first") : "next to check",
      flagged: Boolean(l.flag), measurements: l.measurements || {},
    };
  });
}
export function kneePreRead(out) {
  const acl = out?.acl;
  if (!acl || !Number.isFinite(acl.score) || acl.band === "none") return [];
  return [{ id: "anterior_cruciate_ligament", label: "Anterior cruciate ligament", kind: "suggested", rank: 1, score: round(acl.score),
    note: acl.band === "likely" ? "likely injured" : "possibly injured", flagged: acl.band === "likely", measurements: {} }];
}

// Demo scans fetched by mri/*/setup.sh into mri/data (never committed: licences in docs/PLATFORM_CONSTRAINTS.md).
export function samples() {
  const out = [], dir = DATA();
  const spider = path.join(dir, "spider");
  if (existsSync(spider)) for (const f of readdirSync(spider).sort()) {
    const m = /^(\d+)_t2\.mha$/.exec(f); if (!m) continue;
    const mask = [`${m[1]}_t2_mask.mha`, path.join("masks", f)].map((p) => path.join(spider, p)).find(existsSync);
    out.push({ id: `spider-${m[1]}`, region: "lumbar-spine", reader: "spine", title: `Lumbar spine, SPIDER patient ${m[1]}`, file: path.join(spider, f), mask, side: null });
  }
  const knee = path.join(dir, "kneemri"), cases = path.join(knee, "cases.json");
  if (existsSync(cases)) for (const c of JSON.parse(readFileSync(cases, "utf8"))) {
    const file = path.join(knee, c.file || c.name); if (!existsSync(file)) continue;
    const side = c.side === "left" || c.side === "right" ? c.side : null; // the dataset's kneeLR flag does not say which value is left: no side is claimed from it
    out.push({ id: `kneemri-${path.parse(file).name}`, region: side ? `${side}-knee` : "right-knee", reader: "knee", title: `Knee, KneeMRI ${path.parse(file).name}`, file, mask: null, side });
  }
  return out;
}

function run(reader, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const py = python(reader), sc = script(reader);
    if (!py || !existsSync(sc)) return reject(Object.assign(new Error(`The ${reader} reader is not installed: run mri/${reader}/setup.sh.`), { code: "not_installed" }));
    execFile(py, [sc, ...args], { timeout: timeoutMs, maxBuffer: 4_000_000, cwd: ROOT }, (err, stdout) => {
      let out = null; try { out = JSON.parse(stdout); } catch {}
      if (out?.error) return reject(Object.assign(new Error(String(out.error.message || "The reader failed.").slice(0, 300)), { code: "reader_error" }));
      if (err || !out) return reject(Object.assign(new Error(err?.killed ? "The reader took too long." : "The reader failed."), { code: err?.killed ? "timeout" : "reader_error" }));
      resolve(out);
    });
  });
}

const cache = new Map(); // a scan reads the same every time; the knee model takes seconds to load
async function read(req, res) {
  let body;
  try { body = await readJson(req, 2_000); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const s = samples().find((x) => x.id === String(body.sample || ""));
  if (!s) return send(res, 404, { error: { code: "no_sample", message: "No such sample scan on this machine. GET /api/mri/samples lists them." } });
  if (cache.has(s.id)) return send(res, 200, cache.get(s.id));
  try {
    const args = s.reader === "spine" ? [s.file, ...(s.mask ? ["--mask", s.mask, "--mask-kind", "spider"] : [])] : [s.file];
    const out = await run(s.reader, args, s.reader === "spine" && !s.mask ? 300_000 : 120_000);
    const spine = s.reader === "spine";
    const answer = {
      sample: s.id, region: s.region, pack: spine ? "body" : "knee", preRead: spine ? spinePreRead(out) : kneePreRead(out), context: CONTEXT[spine ? "body" : "knee"],
      reader: String(out.reader || s.reader), maskSource: out.mask_source || null, seconds: round(out.seconds, 1),
      caveats: (Array.isArray(out.caveats) ? out.caveats : []).slice(0, 8).map((c) => String(c).slice(0, 240)),
      notice: "AI pre-read for the doctor to confirm. Not a diagnosis and not medical advice.", source: "model",
    };
    cache.set(s.id, answer);
    send(res, 200, answer);
  } catch (e) {
    send(res, e.code === "not_installed" ? 503 : e.code === "timeout" ? 504 : 502, { error: { code: e.code || "reader_error", message: e.message } });
  }
}

const listSamples = (req, res) => send(res, 200, { samples: samples().map(({ id, region, title, reader }) => ({ id, region, title, ready: Boolean(python(reader)) && existsSync(script(reader)) })) });

export const routes = { "GET /api/mri/samples": listSamples, "POST /api/mri/read": read };
export const health = () => ({ mriReaders: ["spine", "knee"].some((r) => Boolean(python(r)) && existsSync(script(r))) });
