// F13 drawings. Lane: F13 to 3D (docs/LANES.md).
// POST /api/diagram  { request, labels?, language?, photo?, referenceUrl? }  ->  { svg, seconds, photo? }
import { send, readJson } from "../lib/http.mjs";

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
  // Doctors paste a link to the textbook diagram they already use; F13 gets it as a style reference
  if (typeof body.referenceUrl === "string" && body.referenceUrl) {
    try {
      const ref = await fetch(body.referenceUrl, { signal: AbortSignal.timeout(10_000) });
      payload.messages.unshift({ role: "system", content: `Reference diagram:\n${(await ref.text()).slice(0, 20_000)}` });
    } catch { /* draw without a reference */ }
  }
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
