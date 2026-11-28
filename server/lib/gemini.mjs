// Minimal Gemini client over REST, no SDK. The key stays on the server.
// Model id comes from GEMINI_MODEL (see .env.example); the call asks for JSON that matches a schema.
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export const geminiKey = () => process.env.GEMINI_API_KEY || "";
export const geminiModel = () => process.env.GEMINI_MODEL || "";

// images: [{ mime, data }] with data as base64; they are shown to the model before the text.
export async function generateJson({ system, user, schema, images = [], timeoutMs = 30_000 }) {
  if (!geminiKey() || !geminiModel()) throw new Error("no_key");
  const r = await fetch(`${BASE}/${encodeURIComponent(geminiModel())}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [...images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.data } })), { text: user }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`gemini ${r.status}: ${json?.error?.message || "request failed"}`);
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return JSON.parse(text);
}
