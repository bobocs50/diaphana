// F13 drawings. Lane: F13 to 3D (docs/LANES.md).
// POST /api/diagram  { request, labels?, language?, photo? }  ->  { svg, seconds, photo?, shareId }
// GET  /api/diagram/shared?id=<shareId>  ->  that drawing as SVG, for the "send this drawing" link
import { randomBytes, timingSafeEqual } from "node:crypto";
import { send, readJson } from "../lib/http.mjs";

const F13_URL = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions";
const f13Key = () => process.env.F13_API_KEY || process.env.ESPRESSO_API_KEY;
const operatorToken = (key) => {
  const token = process.env.F13_OPERATOR_TOKEN;
  return token && token !== key ? token : "";
};

// Drawings made this session, so a doctor can send one as a short link (kept in memory, newest 200)
const saved = new Map();
// The link is the only key to a patient drawing, so it must not be guessable: 128 random bits, not Math.random
const shareId = () => randomBytes(16).toString("base64url");
function keep(svg) {
  const id = shareId();
  saved.set(id, svg);
  if (saved.size > 200) saved.delete(saved.keys().next().value);
  return id;
}

// Each authorized call is a paid F13 drawing, so one caller gets a fixed budget (Aikido AI pentest 64455773).
const DRAWINGS_PER_IP = 20, WINDOW_MS = 10 * 60_000;
const drawingsBy = new Map();
function overBudget(ip, now = Date.now()) {
  const recent = (drawingsBy.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= DRAWINGS_PER_IP) { drawingsBy.set(ip, recent); return true; }
  recent.push(now); drawingsBy.set(ip, recent);
  return false;
}

async function diagram(req, res) {
  const key = f13Key();
  const operator = operatorToken(key);
  if (!operator) return send(res, 503, { error: { code: "diagram_disabled", message: "New diagrams are disabled on this server." } });
  const supplied = Buffer.from(req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1] || "");
  const expected = Buffer.from(operator);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="F13 diagrams"');
    return send(res, 401, { error: { code: "operator_required", message: "New diagrams require operator authorization." } });
  }
  if (!key) return send(res, 503, { error: { code: "no_key", message: "F13_API_KEY is not set on the server." } });
  if (overBudget(req.socket?.remoteAddress || "unknown")) return send(res, 429, { error: { code: "too_many_drawings", message: "Too many drawings from this address. Try again in a few minutes." } });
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
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(300_000),
    });
    const json = await r.json();
    const seconds = Number(((Date.now() - started) / 1000).toFixed(1));
    if (!r.ok) return send(res, r.status, { error: { code: json?.error?.code || "f13_error", message: json?.error?.message || "F13 could not draw this." }, seconds });
    const out = { svg: json.choices?.[0]?.message?.content || "", seconds };
    if (json.generated_image?.image?.b64_json) out.photo = "data:image/png;base64," + json.generated_image.image.b64_json;
    if (out.svg) out.shareId = keep(out.svg);
    return send(res, 200, out);
  } catch {
    return send(res, 504, { error: { code: "timeout", message: "F13 did not answer in time." } });
  }
}

function shared(req, res) {
  const svg = saved.get(new URL(req.url, "http://localhost").searchParams.get("id") || "");
  if (!svg) return send(res, 404, { error: { code: "not_found", message: "No drawing with that link." } });
  // The SVG is model output served from our own origin; the CSP stops any script or outside load inside it from running
  res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
  res.end(svg);
}

export const routes = { "POST /api/diagram": diagram, "GET /api/diagram/shared": shared };
export const health = () => {
  const key = f13Key();
  return { f13: Boolean(key && operatorToken(key)) };
};
