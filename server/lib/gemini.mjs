// Gemini over REST with fetch: no SDK, so the server stays dependency-free.
// Verified on 28 Nov 2026 against the generateContent API reference (aistudio.google.com/api-reference/generate-content)
// and with real calls to gemini-3.8-flash:
//   generationConfig.responseMimeType "application/json" + generationConfig.responseJsonSchema (plain JSON Schema) -> 200
//   generationConfig.thinkingConfig.thinkingLevel "LOW" -> 200 in about 2 s; "MINIMAL" -> 400 for this model
//   generationConfig.seed (integer) is accepted; temperature is documented as ignored from Gemini 3.6 Flash on,
//   so the fixed seed is what keeps one transcript giving one set of marks.
//   The answer text is candidates[0].content.parts[].text; parts with thought: true are reasoning, not the answer.
const DEFAULT_BASE = "https://generativelanguage.googleapis.com/v1beta";
const SEED = 1234;
const MAX_BODY = 1_000_000;

export class GeminiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const key = () => process.env.GEMINI_API_KEY || "";
export const hasGemini = () => Boolean(key());
// Names the first version of this file exported; kept so nothing importing them breaks.
export const geminiKey = key;
export const geminiModel = () => process.env.GEMINI_MODEL || "";

// One attempt. Throws GeminiError; `retry` marks the failures a second attempt can fix.
async function attempt({ system, user, schema, images, temperature, thinkingLevel, ms, model: chosen }) {
  const model = chosen || process.env.GEMINI_MODEL || "";
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(model)) throw new GeminiError(503, "no_model", "GEMINI_MODEL is not set on the server.");
  const base = (process.env.GEMINI_BASE_URL || DEFAULT_BASE).replace(/\/+$/, "");
  // A schema written with Gemini's own type names ("OBJECT") goes in responseSchema; plain JSON Schema in responseJsonSchema.
  const schemaField = /^[A-Z]+$/.test(String(schema?.type || "")) ? "responseSchema" : "responseJsonSchema";
  const generationConfig = { responseMimeType: "application/json", [schemaField]: schema, temperature, seed: SEED, maxOutputTokens: 4096 };
  if (thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel };
  let r, raw;
  try {
    r = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key(), "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [...images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.data } })), { text: user }] }], generationConfig }),
      signal: AbortSignal.timeout(ms),
    });
    raw = await r.text();
  } catch (e) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") throw new GeminiError(504, "timeout", "The language model did not answer in time.");
    throw Object.assign(new GeminiError(502, "llm_error", "The language model could not be reached."), { retry: true });
  }
  // Vendor error text is not passed on: it can echo request details back (Aikido side track, D-002).
  if (r.status === 429 || r.status >= 500) throw Object.assign(new GeminiError(502, "llm_error", `The language model failed (${r.status}).`), { retry: true });
  if (!r.ok) throw new GeminiError(502, "llm_error", `The language model refused the request (${r.status}).`);
  if (raw.length > MAX_BODY) throw new GeminiError(502, "llm_error", "The language model answer was too large.");
  try {
    const parts = JSON.parse(raw)?.candidates?.[0]?.content?.parts;
    const text = (Array.isArray(parts) ? parts : []).filter((p) => p && !p.thought && typeof p.text === "string").map((p) => p.text).join("");
    const out = JSON.parse(text);
    if (!out || typeof out !== "object" || Array.isArray(out)) throw new Error("not an object");
    return out;
  } catch {
    throw Object.assign(new GeminiError(502, "llm_error", "The language model did not return valid JSON."), { retry: true });
  }
}

// Parsed JSON object, or throws GeminiError { status, code, message } safe to show a client.
// One retry for 429, 5xx, network failures and unreadable JSON; both tries share one deadline.
// images: [{ mime, data }] with data as base64; they are shown to the model before the text.
// model: a model id for this call only; without it, GEMINI_MODEL.
export async function generateJson({ system, user, schema, images = [], temperature = 0, timeoutMs = 30_000, thinkingLevel = "LOW", model }) {
  if (!hasGemini()) throw new GeminiError(503, "no_key", "GEMINI_API_KEY is not set on the server.");
  const deadline = Date.now() + timeoutMs;
  for (let i = 0; ; i++) {
    const ms = deadline - Date.now();
    if (ms <= 0) throw new GeminiError(504, "timeout", "The language model did not answer in time.");
    try { return await attempt({ system, user, schema, images, temperature, thinkingLevel, ms, model }); }
    catch (e) { if (!(e instanceof GeminiError) || !e.retry || i >= 1) throw e; }
  }
}
