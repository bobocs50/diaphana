// F13 drawings. Lane: F13 to 3D (docs/LANES.md).
// GET  /api/diagram/sample?file=f13_knee_front_view.svg  ->  a saved F13 drawing, for the stage when the venue wifi drops
// POST /api/diagram  { request, labels?, language?, photo? }  ->  { svg, seconds, photo? }
import { readFile } from "node:fs/promises";
import path from "node:path";
import { send, readJson } from "../lib/http.mjs";
import { ROOT } from "../lib/env.mjs";

const F13_URL = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions";
const f13Key = () => process.env.F13_API_KEY || process.env.ESPRESSO_API_KEY;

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
  } catch {
    return send(res, 504, { error: { code: "timeout", message: "F13 did not answer in time." } });
  }
}

const SAMPLES = path.join(ROOT, "backend", "tests", "fixtures");
async function sample(req, res) {
  const file = new URL(req.url, "http://localhost").searchParams.get("file") || "f13_knee_front_view.svg";
  try { send(res, 200, await readFile(path.join(SAMPLES, file)), "image/svg+xml"); }
  catch { send(res, 404, { error: { code: "not_found", message: "No saved drawing with that name." } }); }
}

export const routes = { "POST /api/diagram": diagram, "GET /api/diagram/sample": sample };
export const health = () => ({ f13: Boolean(f13Key()) });
