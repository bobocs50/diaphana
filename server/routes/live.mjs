// Live mode: what the doctor says becomes the F13 request (D-010). Lane: transcript to F13 request (docs/LANES.md).
// POST /api/live/prompt  { transcript, level?, language? }
//   ->  { f13Prompt, marks: [{ partId, kind, note }], facts: [{ head, body }], atlasNames: { partId: name }, source }
// source is "gemini", or "sample" when no Gemini key is set: then a small fixed table covers the demo cases.
import { send, readJson } from "../lib/http.mjs";
import { generateJson, geminiKey, geminiModel } from "../lib/gemini.mjs";

const LEVELS = new Set(["kid", "adult", "senior"]);
const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

const SYSTEM = `You turn what a doctor says to a patient into one request for F13, a model that draws labelled textbook diagrams as SVG.
Rules:
- f13Prompt names the diagram the way a textbook does, starts with "labelled", and lists every part to label in plain anatomical English, e.g. "labelled front view of a left knee joint: femur, tibia, fibula, patella, anterior cruciate ligament, medial meniscus".
- F13 names each drawn part after the words of the request in kebab-case, so every partId in marks must be the kebab-case of a part listed in f13Prompt (e.g. "anterior-cruciate-ligament").
- marks: only parts the doctor said are affected. kind is "damaged" for the problem itself, "important" for a part worth pointing at. note is at most 8 words.
- facts: two or three short points in plain words for the patient at the given level (kid, adult, senior). No dosages, no promises, nothing the doctor did not say.
- atlasNames maps each marked partId to its standard anatomical name.
- If the transcript does not yet say which body part or problem it is about, return f13Prompt "" and empty lists.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    f13Prompt: { type: "STRING" },
    marks: { type: "ARRAY", items: { type: "OBJECT", properties: { partId: { type: "STRING" }, kind: { type: "STRING", enum: ["damaged", "important"] }, note: { type: "STRING" } }, required: ["partId", "kind"] } },
    facts: { type: "ARRAY", items: { type: "OBJECT", properties: { head: { type: "STRING" }, body: { type: "STRING" } }, required: ["head", "body"] } },
    atlasNames: { type: "OBJECT", properties: {}, nullable: true },
  },
  required: ["f13Prompt", "marks", "facts"],
};

// Sample answers for the demo cases, used only without a Gemini key. Marked as sample in the response.
const SAMPLES = [
  { when: /\b(acl|cruciate|knee)\b/i,
    f13Prompt: "labelled front view of a left knee joint: femur, tibia, fibula, patella, anterior cruciate ligament, posterior cruciate ligament, medial meniscus, lateral meniscus",
    marks: [{ partId: "anterior-cruciate-ligament", kind: "damaged", note: "partly torn" }],
    facts: [{ head: "A ligament inside the knee is torn", body: "The anterior cruciate ligament holds the shin bone in place under the thigh bone." }],
    atlasNames: { "anterior-cruciate-ligament": "Anterior cruciate ligament" } },
  { when: /\b(heart attack|blocked|blockage|coronary|clot)\b/i,
    f13Prompt: "labelled diagram of the coronary arteries of the human heart: aorta, right coronary artery, left coronary artery, heart muscle",
    marks: [{ partId: "left-coronary-artery", kind: "damaged", note: "blocked by a clot" }],
    facts: [{ head: "An artery feeding the heart is blocked", body: "Part of the heart muscle gets too little oxygen until the artery is opened again." }],
    atlasNames: { "left-coronary-artery": "Left coronary artery" } },
  { when: /\b(fibrillation|irregular|flutter|arrhythmia)\b/i,
    f13Prompt: "labelled front view of the human heart: right atrium, left atrium, right ventricle, left ventricle, aorta, pulmonary artery, superior vena cava",
    marks: [{ partId: "left-atrium", kind: "damaged", note: "quivering instead of beating" }, { partId: "right-atrium", kind: "damaged", note: "quivering instead of beating" }],
    facts: [{ head: "The top of the heart beats out of rhythm", body: "The two upper chambers quiver instead of squeezing, so the pulse is uneven." }],
    atlasNames: { "left-atrium": "Left atrium", "right-atrium": "Right atrium" } },
  { when: /\b(mitral|leaky valve|valve leak|regurgitation)\b/i,
    f13Prompt: "labelled front view of the human heart: left atrium, left ventricle, mitral valve, aorta, right atrium, right ventricle",
    marks: [{ partId: "mitral-valve", kind: "damaged", note: "does not close fully" }],
    facts: [{ head: "A heart valve is leaking", body: "The mitral valve lets some blood flow backwards, so the heart works harder." }],
    atlasNames: { "mitral-valve": "Mitral valve" } },
];

const clip = (v, n) => String(v ?? "").trim().slice(0, n);
function clean(raw) {
  const f13Prompt = clip(raw?.f13Prompt, 600);
  const marks = (Array.isArray(raw?.marks) ? raw.marks : []).slice(0, 8)
    .map((m) => ({ partId: clip(m?.partId, 60).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), kind: m?.kind === "important" ? "important" : "damaged", note: clip(m?.note, 80) }))
    .filter((m) => KEBAB.test(m.partId));
  const facts = (Array.isArray(raw?.facts) ? raw.facts : []).slice(0, 4).map((f) => ({ head: clip(f?.head, 100), body: clip(f?.body, 300) })).filter((f) => f.head);
  const atlasNames = {};
  if (raw?.atlasNames && typeof raw.atlasNames === "object") for (const m of marks) if (raw.atlasNames[m.partId]) atlasNames[m.partId] = clip(raw.atlasNames[m.partId], 80);
  return { f13Prompt, marks, facts, atlasNames };
}

async function livePrompt(req, res) {
  let body;
  try { body = await readJson(req, 40_000); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const transcript = clip(body.transcript, 12_000);
  if (!transcript) return send(res, 400, { error: { code: "bad_request", message: "transcript is empty." } });
  const level = LEVELS.has(body.level) ? body.level : "adult";
  if (geminiKey() && geminiModel()) {
    try {
      const raw = await generateJson({ system: SYSTEM, user: `Patient level: ${level}\nTranscript so far:\n${transcript}`, schema: SCHEMA });
      return send(res, 200, { ...clean(raw), source: "gemini" });
    } catch (e) {
      // The reason goes to the server log only: a Gemini error message can echo the request URL or key, and the stack maps our files
      console.error("live prompt: Gemini failed:", e.message);
      return send(res, 502, { error: { code: "gemini_error", message: "Gemini could not read the transcript." } });
    }
  }
  const hit = SAMPLES.find((s) => s.when.test(transcript));
  if (!hit) return send(res, 200, { f13Prompt: "", marks: [], facts: [], atlasNames: {}, source: "sample" });
  const { when, ...answer } = hit;
  send(res, 200, { ...answer, source: "sample" });
}

export const routes = { "POST /api/live/prompt": livePrompt };
export const health = () => ({ gemini: Boolean(geminiKey() && geminiModel()) });
