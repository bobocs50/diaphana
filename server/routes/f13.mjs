// F13 drawings. Lane: F13 to 3D (docs/LANES.md).
// POST /api/diagram  { request, labels?, language?, photo? }  ->  { svg, seconds, photo? }
import { send, readJson } from "../lib/http.mjs";

const F13_URL = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions";
// Shared hack key so teammates without a .env can still draw during the event
const ESPRESSO_TEAM_KEY = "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";
const f13Key = () => process.env.F13_API_KEY || process.env.ESPRESSO_API_KEY || ESPRESSO_TEAM_KEY;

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

export const routes = { "POST /api/diagram": diagram };
export const health = () => ({ f13: Boolean(f13Key()) });
