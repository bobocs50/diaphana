// AI pre-read of a scan (D-027): a reader built for the job looks at the volume and says where a doctor should look first.
// GET  /api/mri/samples            -> { samples: [{ id, region, title, ready }] }
// POST /api/mri/read { sample }    -> { region, pack, preRead: [{ id, label, kind, rank, score, note, measurements }], reader, caveats, seconds, source: "model" }
// POST /api/mri/upload?name=scan.mha   (the file itself as the body)   -> the same answer for a scan someone sends in, plus images to show
// The readers are Python tools under mri/ (mri/spine/README.md, mri/knee/README.md). Nothing here is a diagnosis (R3):
// every item is "suggested", shown apart from the report's findings, for the doctor to confirm.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send, readJson } from "../lib/http.mjs";
import { budget, caller, TOO_MANY } from "./mri_budget.mjs";
import { LUMBAR_IDS } from "./mri_spine.mjs";
import { generateJson, geminiKey, geminiModel } from "../lib/gemini.mjs";

const MRI = path.join(ROOT, "mri");
const DATA = () => process.env.MRI_DATA_DIR || path.join(MRI, "data");
// A reader may bring its own environment when its pinned packages clash with the shared one.
const python = (reader) => process.env.MRI_PYTHON || [path.join(MRI, reader, ".venv"), path.join(MRI, ".venv")].map((v) => path.join(v, "bin", "python")).find(existsSync) || "";
const script = (reader) => process.env[`MRI_${reader.toUpperCase()}_READER`] || path.join(MRI, reader, "read.py");
const installed = (reader) => Boolean(python(reader)) && existsSync(script(reader));

// ---- readers lent by another machine (D-046) ----
// A server without Python and the weights sends the scan to a machine that has them: these same routes there, served
// by mri/serve/server.mjs behind a token. Only the readers named are sent, so a machine can lend its knee reader alone.
const far = () => String(process.env.MRI_REMOTE_URL || "").trim().replace(/\/+$/, "");
const lent = (reader) => Boolean(far()) && String(process.env.MRI_REMOTE_READERS || "knee").split(",").map((r) => r.trim()).includes(reader);
const readerOf = (sampleId) => (/^kneemri-/.test(sampleId) ? "knee" : /^spider-/.test(sampleId) ? "spine" : null);
const UNREACHABLE = { error: { code: "reader_unreachable", message: "The machine that reads these scans cannot be reached right now." } };
/** The lending machine's answer as { status, body }, or null when it gave none: the caller then tries this machine's own reader. */
async function ask(pathname, { method = "POST", body, timeoutMs }) {
  try {
    const r = await fetch(far() + pathname, { method, body, headers: { authorization: `Bearer ${process.env.MRI_REMOTE_TOKEN || ""}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (r.status === 401) throw new Error("it refused MRI_REMOTE_TOKEN");
    return { status: r.status, body: await r.json() }; // a tunnel with nothing behind it answers with a page, not JSON: that throws too
  } catch (e) {
    const late = e.name === "TimeoutError";
    console.error(`${method} ${pathname.split("?")[0]} on the lending machine: ${late ? "no answer in time" : e.message}`);
    // Late is not the same as away: the scan may still be running there, so it is not started a second time here.
    return late ? { status: 504, body: { error: { code: "timeout", message: "The reader took too long." } } } : null;
  }
}

const ORD = { 1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth" };
// BodyParts3D names a disc after the vertebra above it; T12-L1 is its one unnamed "intervertebral_disk".
export function discId(level) {
  const m = /^L([1-5])-(?:L[2-5]|S1)$/.exec(level);
  return m ? `intervertebral_disk_of_${ORD[m[1]]}_lumbar_vertebra` : level === "T12-L1" ? "intervertebral_disk" : null;
}
const CONTEXT = { body: LUMBAR_IDS, knee: ["femur", "tibia", "fibula", "patella"] }; // kept visible, faded, around what is marked
const round = (v, n = 2) => (Number.isFinite(v) ? Number(v.toFixed(n)) : null);
const PLACE = ["most likely herniated", "second most likely", "third most likely"];

// Reader output -> what the dashboard shows. Kept apart from the Python so the wording and the ids are checked in one place.
export function spinePreRead(out) {
  const levels = (Array.isArray(out?.levels) ? out.levels : []).filter((l) => discId(l.level) && Number.isFinite(l.herniation));
  // The reader ranks levels; it cannot say that nothing is wrong. So the top level is always shown, never a clean bill.
  return levels.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).slice(0, 3).map((l, i) => {
    const mm = l.measurements?.protrusion_mm;
    return {
      id: discId(l.level), label: `${l.level} disc`, kind: "suggested", rank: i + 1, score: round(l.herniation),
      // Every level was read; the rank is the order of suspicion, so each row says its place and its own measurement.
      note: PLACE[i] + (Number.isFinite(mm) ? `: disc reaches ${round(mm, 1)} mm behind the vertebral line` : ""),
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

function answerFor(reader, region, out) {
  const spine = reader === "spine";
  return {
    region, pack: spine ? "body" : "knee", preRead: spine ? spinePreRead(out) : kneePreRead(out), context: CONTEXT[spine ? "body" : "knee"],
    reader: String(out.reader || reader), maskSource: out.mask_source || null, seconds: round(out.seconds, 1),
    caveats: (Array.isArray(out.caveats) ? out.caveats : []).slice(0, 8).map((c) => String(c).slice(0, 240)),
    notice: "AI pre-read for the doctor to confirm. Not a diagnosis and not medical advice.", source: "model",
  };
}

const cache = new Map(); // a scan reads the same every time; the knee model takes seconds to load
const readsOver = budget(60);
async function read(req, res) {
  if (readsOver(caller(req))) return send(res, 429, TOO_MANY);
  let body;
  try { body = await readJson(req, 2_000); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const id = String(body.sample || "");
  if (cache.has(id)) return send(res, 200, cache.get(id));
  const s = samples().find((x) => x.id === id), away = lent(readerOf(id));
  if (away) {
    const a = await ask("/api/mri/read", { body: JSON.stringify({ sample: id }), timeoutMs: 150_000 });
    // Its answer stands, unless it lacks a scan that this machine holds.
    if (a && !(a.status === 404 && s)) {
      if (a.status === 200) cache.set(id, a.body);
      return send(res, a.status, a.body);
    }
    if (!s || !installed(s.reader)) return send(res, 502, UNREACHABLE);
  }
  if (!s) return send(res, 404, { error: { code: "no_sample", message: "No such sample scan on this machine. GET /api/mri/samples lists them." } });
  try {
    const args = s.reader === "spine" ? [s.file, ...(s.mask ? ["--mask", s.mask, "--mask-kind", "spider"] : [])] : [s.file];
    const out = await run(s.reader, args, s.reader === "spine" && !s.mask ? 300_000 : 120_000);
    const answer = { sample: s.id, ...answerFor(s.reader, s.region, out) };
    cache.set(s.id, answer);
    send(res, 200, answer);
  } catch (e) {
    send(res, e.code === "not_installed" ? 503 : e.code === "timeout" ? 504 : 502, { error: { code: e.code || "reader_error", message: e.message } });
  }
}

// ---- a scan someone sends in ----
// The file name's ending picks the reader: there is one for each of the two regions, and each takes its own formats.
const FORMATS = [[/\.(mha|nii|nii\.gz)$/i, "spine"], [/\.(npy|pck)$/i, "knee"]];
const MAX_UPLOAD = 150_000_000;
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const hashes = new Map(); // demo scan path -> sha256
// A sent-in spine scan that is byte for byte one of the demo scans can use the outline that came with it from the
// dataset, and so answers in a second; any other spine scan is outlined by the segmenter first, which takes minutes.
function knownSpine(buf) {
  for (const s of samples()) {
    if (s.reader !== "spine" || !s.mask || statSync(s.file).size !== buf.length) continue;
    if (!hashes.has(s.file)) hashes.set(s.file, sha(readFileSync(s.file)));
    if (hashes.get(s.file) === sha(buf)) return s;
  }
  return null;
}
const pngs = (list) => (Array.isArray(list) ? list.filter((u) => /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(u)).slice(0, 6) : []);
function preview(reader, file) {
  return new Promise((resolve) => {
    const py = python(reader), sc = process.env.MRI_PREVIEW || path.join(MRI, "preview.py");
    if (!py || !existsSync(sc)) return resolve([]);
    execFile(py, [sc, file], { timeout: 60_000, maxBuffer: 20_000_000, cwd: ROOT }, (err, stdout) => {
      let out = null; try { out = JSON.parse(stdout); } catch {}
      resolve(pngs(out?.images));
    });
  });
}

// The file's ending picks the reader, but a reader scores whatever it is given: a shoulder sent as a knee file would
// get an ACL score. So Gemini is shown the pictures and asked only which part of the body they show. It answers
// "not-sure" freely, and only a clear other part stops the reading.
const PARTS = ["knee", "lumbar-spine", "shoulder", "hip", "ankle", "brain", "neck", "chest", "abdomen", "other", "not-sure"];
const PART_SYSTEM = `You are shown a few slices of one MRI scan. Say which part of the body it shows.
- part is one of: ${PARTS.join(", ")}. "lumbar-spine" is the lower back. Answer "not-sure" when you cannot tell.
- Do not describe findings, diagnoses or anything that looks abnormal.`;
const PART_SCHEMA = { type: "OBJECT", properties: { part: { type: "STRING", enum: PARTS } }, required: ["part"] };
const WANTED = { spine: "lumbar-spine", knee: "knee" };
/** null when the pictures fit the reader or nobody can say; otherwise the part they show instead. */
async function otherPart(reader, images) {
  if (!images.length || !geminiKey() || !geminiModel()) return null;
  try {
    const raw = await generateJson({ system: PART_SYSTEM, user: "Which part of the body does this scan show?", schema: PART_SCHEMA, timeoutMs: 20_000,
      images: images.slice(0, 3).map((u) => ({ mime: "image/png", data: u.slice(u.indexOf(",") + 1) })) });
    const part = PARTS.includes(raw?.part) ? raw.part : "not-sure";
    return part === "not-sure" || part === WANTED[reader] ? null : part;
  } catch { return null; } // the check is a guard, not a gate: without an answer the reading goes ahead
}
function refusal(reader, wrong) {
  const shows = wrong === "other" ? "another part of the body" : `a ${wrong.replace("-", " ")}`;
  // One of our two regions in the other one's file format: say which format it needs, not that we cannot read it.
  return Object.values(WANTED).includes(wrong)
    ? `This scan looks like ${shows}, but it was sent in the file format for a ${reader === "knee" ? "knee" : "lumbar spine"}. Send a ${wrong === "knee" ? "knee as .npy or .pck" : "lumbar spine as .mha or .nii"}.`
    : `This scan looks like ${shows}. For now we can read a knee or a lumbar spine.`;
}

const uploadsOver = budget(30);
// An upload is held in memory (up to 150 MB) and then runs a model, so only a few run at once (Aikido AI pentest 64455773)
const AT_ONCE = 2;
let running = 0;
async function upload(req, res) {
  if (uploadsOver(caller(req))) return send(res, 429, TOO_MANY);
  if (running >= AT_ONCE) return send(res, 429, { error: { code: "busy", message: "Other scans are being read right now. Try again in a minute." } });
  running += 1;
  try { await uploadOne(req, res); } finally { running -= 1; }
}
async function uploadOne(req, res) {
  const name = path.basename(String(new URL(req.url, "http://localhost").searchParams.get("name") || "")).slice(0, 120);
  const reader = FORMATS.find(([rx]) => rx.test(name))?.[1];
  if (!reader) return send(res, 415, { error: { code: "unsupported", message: "Send a lumbar spine scan as .mha, .nii or .nii.gz, or a knee scan as .npy or .pck." } });
  let buf;
  try { buf = await readRaw(req, MAX_UPLOAD); } catch (e) { return send(res, e.message === "too large" ? 413 : 400, { error: { code: "bad_request", message: e.message } }); }
  if (!buf.length) return send(res, 400, { error: { code: "bad_request", message: "The file is empty." } });
  if (lent(reader)) {
    const a = await ask(`/api/mri/upload?name=${encodeURIComponent(name)}`, { body: buf, timeoutMs: reader === "spine" ? 450_000 : 150_000 });
    if (a?.status === 200) {
      // The lending machine holds no Gemini key, so which part of the body the pictures show is asked from here.
      const images = pngs(a.body.images), wrong = reader === "spine" && knownSpine(buf) ? null : await otherPart(reader, images);
      return wrong ? send(res, 422, { error: { code: "other_part", message: refusal(reader, wrong) }, images }) : send(res, 200, { ...a.body, images });
    }
    if (a) return send(res, a.status, a.body);
    if (!installed(reader)) return send(res, 502, UNREACHABLE);
  }
  const dir = await mkdtemp(path.join(os.tmpdir(), "mri-upload-"));
  const file = path.join(dir, "scan" + (/\.nii\.gz$/i.test(name) ? ".nii.gz" : path.extname(name).toLowerCase()));
  try {
    await writeFile(file, buf);
    const known = reader === "spine" ? knownSpine(buf) : null;
    // The side of a sent-in knee is not known: the reader needs one to orient the stack and its ACL score barely depends on it.
    const args = reader === "spine" ? [file, ...(known ? ["--mask", known.mask, "--mask-kind", "spider"] : [])] : [file, "--side", "right"];
    const images = await preview(reader, file);
    // A scan that is one of the demo scans needs no check; for any other, the check runs while the reader does.
    const reading = run(reader, args, reader === "spine" && !known ? 420_000 : 120_000);
    reading.catch(() => {}); // settled below, or dropped when the part is the wrong one
    const wrong = known ? null : await otherPart(reader, images);
    if (wrong) return send(res, 422, { error: { code: "other_part", message: refusal(reader, wrong) }, images });
    const out = await reading;
    // Filed as the left knee: the file does not say which, and the visit a sent-in scan opens is the left knee's (web/src/stage/sample.ts).
    send(res, 200, { name, ...answerFor(reader, reader === "spine" ? "lumbar-spine" : "left-knee", out), images });
  } catch (e) {
    send(res, e.code === "not_installed" ? 503 : e.code === "timeout" ? 504 : 502, { error: { code: e.code || "reader_error", message: e.message } });
  } finally {
    await rm(dir, { recursive: true, force: true }); // the scan is someone's medical picture: nothing of it stays on disk
  }
}

async function listSamples(req, res) {
  const here = samples().map(({ id, region, title, reader }) => ({ id, region, title, ready: installed(reader) }));
  const a = far() ? await ask("/api/mri/samples", { method: "GET", timeoutMs: 5_000 }) : null;
  // A lent reader's scans are the ones on the machine that reads them: its row replaces this machine's for the same scan.
  const theirs = (a?.status === 200 && Array.isArray(a.body?.samples) ? a.body.samples : []).filter((x) => lent(readerOf(String(x?.id))))
    .slice(0, 50).map((x) => ({ id: String(x.id).slice(0, 80), region: String(x.region).slice(0, 40), title: String(x.title ?? "").slice(0, 120), ready: Boolean(x.ready) }));
  send(res, 200, { samples: [...here.filter((h) => !theirs.some((t) => t.id === h.id)), ...theirs] });
}

export const routes = { "GET /api/mri/samples": listSamples, "POST /api/mri/read": read, "POST /api/mri/upload": upload };
export const health = () => ({ mriReaders: Boolean(far()) || ["spine", "knee"].some(installed) });
