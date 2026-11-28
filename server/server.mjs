// Body Explained: one small server with no dependencies.
// It serves the app from prototype/ and keeps the partner keys on the server side.
//   node server/server.mjs        then open http://localhost:8787
// Keys are read from .env in the repository root (see .env.example). They are never sent to the browser or logged.
import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "prototype");
const envFile = path.join(ROOT, ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[2] && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const F13_URL = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions";
const f13Key = () => process.env.F13_API_KEY || process.env.ESPRESSO_API_KEY || "";
const VONAGE_URL = "https://api.nexmo.com/v2/verify";
const vonageAuth = () => (process.env.VONAGE_API_KEY && process.env.VONAGE_API_SECRET)
  ? "Basic " + Buffer.from(`${process.env.VONAGE_API_KEY}:${process.env.VONAGE_API_SECRET}`).toString("base64") : "";
// Visits live in memory for now; ClickHouse takes them over (see docs/CONTRACTS.md).
const visits = new Map();
const MAX_VISITS = 500, MAX_CODE_TRIES = 5, RESEND_WAIT_MS = 30_000;
const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readJson(req, limit = 20_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch { reject(new Error("invalid json")); } });
    req.on("error", reject);
  });
}

// POST /api/diagram  { request, labels?, language?, photo? }  ->  { svg, seconds }
async function diagram(req, res) {
  if (!f13Key()) return send(res, 503, { error: { code: "no_key", message: "F13_API_KEY is not set on the server." } });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const request = typeof body.request === "string" ? body.request.trim() : "";
  if (!request || request.length > 8000) return send(res, 400, { error: { code: "bad_request", message: "request must be 1 to 8000 characters." } });
  const payload = { model: "espresso", messages: [{ role: "user", content: request }] };
  if (body.labels === true) payload.labels = true;
  if (body.photo === true) payload.photo = true;
  if (typeof body.language === "string" && /^[A-Za-z-]{2,8}$/.test(body.language)) payload.language = body.language;
  const started = Date.now();
  try {
    const r = await fetch(F13_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${f13Key()}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(300_000),
    });
    const json = await r.json();
    const seconds = Number(((Date.now() - started) / 1000).toFixed(1));
    if (!r.ok) return send(res, r.status, { error: { code: json?.error?.code || "f13_error", message: json?.error?.message || "F13 could not draw this." }, seconds });
    const out = { svg: json.choices?.[0]?.message?.content || "", seconds };
    if (json.generated_image?.image?.b64_json) out.photo = "data:image/png;base64," + json.generated_image.image.b64_json;
    return send(res, 200, out);
  } catch (e) {
    return send(res, 504, { error: { code: "timeout", message: "F13 did not answer in time." } });
  }
}

// POST /api/visits  { patientName, phone, diagnosis, level, marked }  ->  { visitId }
async function createVisit(req, res) {
  let body;
  try { body = await readJson(req, 600_000); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const phone = String(body.phone || "").replace(/[\s()+-]/g, "");
  if (!/^[1-9]\d{7,14}$/.test(phone)) return send(res, 400, { error: { code: "bad_phone", message: "Enter the mobile number with its country code." } });
  const text = (v, max) => String(v ?? "").slice(0, max);
  const visit = {
    patientName: text(body.patientName, 80), diagnosis: text(body.diagnosis, 200), level: text(body.level, 12),
    marked: Array.isArray(body.marked) ? body.marked.slice(0, 40).map((m) => text(m, 80)) : [],
  };
  if (visits.size >= MAX_VISITS) visits.delete(visits.keys().next().value);
  const visitId = randomBytes(12).toString("hex");
  visits.set(visitId, { visit, phone, requestId: "", verified: false, tries: 0, sentAt: 0 });
  send(res, 200, { visitId });
}

// POST /api/verify/start  { visitId }  ->  { sent: true }   (Vonage Verify sends the code by SMS)
async function verifyStart(req, res) {
  if (!vonageAuth()) return send(res, 503, { error: { code: "no_key", message: "Vonage keys are not set on the server." } });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const entry = visits.get(String(body.visitId || ""));
  if (!entry) return send(res, 404, { error: { code: "no_visit", message: "This visit does not exist." } });
  if (Date.now() - entry.sentAt < RESEND_WAIT_MS) return send(res, 429, { error: { code: "too_soon", message: "A code was just sent. Wait half a minute before sending another." } });
  try {
    const r = await fetch(VONAGE_URL, {
      method: "POST",
      headers: { Authorization: vonageAuth(), "Content-Type": "application/json" },
      body: JSON.stringify({ brand: "Body Explained", code_length: 6, locale: "en-gb", workflow: [{ channel: "sms", to: entry.phone }] }),
      signal: AbortSignal.timeout(20_000),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok || !json.request_id) return send(res, 502, { error: { code: "vonage_error", message: json.detail || json.title || "The code could not be sent." } });
    entry.requestId = json.request_id; entry.sentAt = Date.now(); entry.tries = 0;
    send(res, 200, { sent: true });
  } catch { send(res, 504, { error: { code: "timeout", message: "The text message service did not answer." } }); }
}

// POST /api/verify/check  { visitId, code }  ->  { ok: true, visit } | { ok: false }
// The visit is never returned before the code has been checked.
async function verifyCheck(req, res) {
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const entry = visits.get(String(body.visitId || ""));
  const code = String(body.code || "");
  if (!entry || !entry.requestId) return send(res, 409, { ok: false, error: { code: "not_started", message: "No code has been sent for this visit." } });
  if (!/^\d{4,10}$/.test(code)) return send(res, 400, { ok: false, error: { code: "bad_code", message: "The code is digits only." } });
  if (entry.verified) return send(res, 200, { ok: true, visit: entry.visit });
  if (entry.tries >= MAX_CODE_TRIES) return send(res, 429, { ok: false, error: { code: "too_many_tries", message: "Too many wrong codes. Send a new one." } });
  entry.tries += 1;
  try {
    const r = await fetch(`${VONAGE_URL}/${encodeURIComponent(entry.requestId)}`, {
      method: "POST",
      headers: { Authorization: vonageAuth(), "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(20_000),
    });
    if (r.ok) { entry.verified = true; return send(res, 200, { ok: true, visit: entry.visit }); }
    send(res, 200, { ok: false });
  } catch { send(res, 504, { ok: false, error: { code: "timeout", message: "The code could not be checked." } }); }
}

async function staticFile(req, res, pathname) {
  const rel = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  const file = path.resolve(WEB, rel);
  if (file !== WEB && !file.startsWith(WEB + path.sep)) return send(res, 403, "Forbidden", "text/plain");
  try { send(res, 200, await readFile(file), TYPES[path.extname(file)] || "application/octet-stream"); }
  catch { send(res, 404, "Not found", "text/plain"); }
}

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (req.method === "GET" && pathname === "/api/health") return send(res, 200, { ok: true, f13: Boolean(f13Key()), vonage: Boolean(vonageAuth()) });
  if (req.method === "POST" && pathname === "/api/diagram") return diagram(req, res);
  if (req.method === "POST" && pathname === "/api/visits") return createVisit(req, res);
  if (req.method === "POST" && pathname === "/api/verify/start") return verifyStart(req, res);
  if (req.method === "POST" && pathname === "/api/verify/check") return verifyCheck(req, res);
  if (req.method === "GET") return staticFile(req, res, pathname);
  send(res, 405, "Method not allowed", "text/plain");
}).listen(PORT, HOST, () => console.log(`Body Explained is running at http://${HOST === "127.0.0.1" ? "localhost" : HOST}:${PORT}  (F13 key ${f13Key() ? "found" : "missing"}, Vonage keys ${vonageAuth() ? "found" : "missing"})`));
