// Live mode: the transcript becomes the F13 request (D-010). Lane: transcript to F13 prompt (docs/LANES.md).
// POST /api/live/prompt  { visitId, transcript, level, language }
//   ->  { f13Prompt, marks: [{ partId, kind, note }], facts: [{ head, body }], atlasNames: { partId: name } }
// Not built yet: this file is the place for it. Shape and example: docs/CONTRACTS.md.
import { send } from "../lib/http.mjs";

const geminiKey = () => process.env.GEMINI_API_KEY || "";

async function livePrompt(req, res) {
  send(res, 501, { error: { code: "not_built", message: "The transcript step is not built yet." } });
}

export const routes = { "POST /api/live/prompt": livePrompt };
export const health = () => ({ gemini: Boolean(geminiKey()) });
