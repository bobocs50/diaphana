// Gradium voice: speech to text for live mode, text to speech for reading explanations aloud.
// POST /api/transcribe  body: raw 16-bit mono PCM at 24 kHz (Content-Type: audio/pcm)  ->  { text }
// POST /api/speak       { text, level? }  ->  audio/wav (macOS `say` reads it when there is no Gradium key, so the demo still talks offline)
// The key stays on the server. Docs: docs.gradium.ai (speech/asr and speech/tts REST endpoints).
import { exec } from "node:child_process";
import { readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { send, readJson } from "../lib/http.mjs";

const BASE = "https://api.gradium.ai/api";
const key = () => process.env.GRADIUM_API_KEY || "";
// Marlowe (English) from Gradium's examples; GRADIUM_VOICE_ID overrides it
const voice = () => process.env.GRADIUM_VOICE_ID || "Bla6SbVMczYnOhfK";
const MAX_AUDIO = 24_000 * 2 * 15; // 15 s of 24 kHz 16-bit mono per request
const MAX_TTS_CHARS = 1500;        // Gradium's free plan caps one TTS session at 1,500 characters

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function transcribe(req, res) {
  if (!key()) return send(res, 503, { error: { code: "no_key", message: "GRADIUM_API_KEY is not set on the server." } });
  let audio;
  try { audio = await readBody(req, MAX_AUDIO); } catch (e) { return send(res, 413, { error: { code: "too_large", message: "Send at most 15 seconds of audio." } }); }
  if (audio.length < 4800) return send(res, 200, { text: "" }); // under 0.1 s: nothing to hear
  const q = new URLSearchParams({ input_format: "pcm", json_config: JSON.stringify({ language: "en" }) });
  try {
    const r = await fetch(`${BASE}/speech/asr?${q}`, {
      method: "POST",
      // Gradium reads one 80 ms frame and stops when this says audio/pcm (tried live, 28/11)
      headers: { "x-api-key": key(), "Content-Type": "application/octet-stream" },
      body: audio,
      signal: AbortSignal.timeout(30_000),
    });
    const body = await r.text();
    if (!r.ok) return send(res, 502, { error: { code: "gradium_error", message: "Gradium could not transcribe this." } });
    const words = [];
    for (const line of body.split("\n")) {
      if (!line.trim()) continue;
      try { const m = JSON.parse(line); if (m.type === "text" && m.text) words.push(m.text.trim()); } catch { /* skip a broken line */ }
    }
    send(res, 200, { text: words.join(" ").replace(/\s+/g, " ").trim() });
  } catch { send(res, 504, { error: { code: "timeout", message: "Gradium did not answer in time." } }); }
}

function sayLocally(text) {
  const out = join(tmpdir(), `speak-${Date.now()}.wav`);
  return new Promise((resolve, reject) => {
    exec(`say -o ${out} --file-format=WAVE --data-format=LEI16@22050 "${text}"`, { timeout: 30_000 }, async (err) => {
      if (err) return reject(err);
      try { resolve(await readFile(out)); } catch (e) { reject(e); } finally { unlink(out).catch(() => {}); }
    });
  });
}

async function speak(req, res) {
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const text = String(body.text || "").trim().slice(0, MAX_TTS_CHARS);
  if (!text) return send(res, 400, { error: { code: "bad_request", message: "text is empty." } });
  if (!key()) {
    if (process.platform !== "darwin") return send(res, 503, { error: { code: "no_key", message: "GRADIUM_API_KEY is not set on the server." } });
    try { return send(res, 200, await sayLocally(text), "audio/wav"); }
    catch { return send(res, 502, { error: { code: "say_error", message: "The offline voice could not read this aloud." } }); }
  }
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

export const routes = { "POST /api/transcribe": transcribe, "POST /api/speak": speak };
export const health = () => ({ gradium: Boolean(key()) });
