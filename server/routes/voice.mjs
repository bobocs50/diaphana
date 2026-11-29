// POST /api/speak { text, level? } reads an explanation aloud through Gradium.
import { send, readJson } from "../lib/http.mjs";
import { budget, caller } from "./mri_budget.mjs";

const BASE = "https://api.gradium.ai/api";
const key = () => process.env.GRADIUM_API_KEY || "";
// Marlowe (English) from Gradium's examples; GRADIUM_VOICE_ID overrides it
const voice = () => process.env.GRADIUM_VOICE_ID || "Bla6SbVMczYnOhfK";
const MAX_TTS_CHARS = 1500;        // Gradium's free plan caps one TTS session at 1,500 characters
const readingsOver = budget(120);
const TOO_MANY = { error: { code: "too_many_voice_requests", message: "Too many voice requests from this address. Try again in a few minutes." } };

async function speak(req, res) {
  if (!key()) return send(res, 503, { error: { code: "no_key", message: "GRADIUM_API_KEY is not set on the server." } });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const text = String(body.text || "").trim().slice(0, MAX_TTS_CHARS);
  if (!text) return send(res, 400, { error: { code: "bad_request", message: "text is empty." } });
  if (readingsOver(caller(req))) return send(res, 429, TOO_MANY);
  try {
    const r = await fetch(`${BASE}/speech/tts`, {
      method: "POST",
      headers: { "x-api-key": key(), "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice_id: voice(), output_format: "wav", only_audio: true }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) return send(res, 502, { error: { code: "gradium_error", message: "Gradium could not read this aloud." } });
    send(res, 200, Buffer.from(await r.arrayBuffer()), "audio/wav");
  } catch { send(res, 504, { error: { code: "timeout", message: "Gradium did not answer in time." } }); }
}

export const routes = { "POST /api/speak": speak };
export const health = () => ({ gradium: Boolean(key()) });
