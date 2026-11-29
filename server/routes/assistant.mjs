// Voice assistant: one spoken question in, one short answer to read aloud plus a few trusted sources out.
// POST /api/assistant  (docs/CONTRACTS.md "Ask out loud")
// The answer comes from /api/live/answer and the sources from /api/sources, asked over HTTP on this same
// server so this file never holds the answer logic or the Tavily key.
import { send, readJson } from "../lib/http.mjs";
import { isUnlocked, visitCookie } from "./visits.mjs";
import { stageAccessFor } from "./takehome.mjs";

const upstream = () => process.env.ASSISTANT_UPSTREAM || `http://127.0.0.1:${process.env.PORT || 8787}`;
const MAX_QUESTION = 500;
const MAX_SPEECH = 400; // Gradium bills one credit a character; the free plan has about 20,000
const MAX_SOURCES = 3;
const ASK_DOCTOR = "Please ask your doctor at your next visit.";

async function getJson(url, init, ms) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function clean(list) {
  return (Array.isArray(list) ? list : [])
    .filter((s) => s && typeof s.url === "string" && /^https:\/\//.test(s.url))
    .map((s) => ({ title: String(s.title || s.url), url: s.url, ...(s.sample ? { sample: true } : {}) }));
}

export function mergeSources(...lists) {
  const seen = new Set(), out = [];
  for (const s of lists.flatMap(clean)) {
    if (seen.has(s.url)) continue;
    seen.add(s.url); out.push(s);
    if (out.length === MAX_SOURCES) break;
  }
  return out;
}

// A head without a sentence end is a title ("ACL healing"): shown, not read. The doctor line is added only
// when the answer does not already send the patient to their doctor.
export function speechFor(head, body, askDoctor) {
  head = String(head || "").trim(); body = String(body || "").trim();
  let text = [/[.!?]$/.test(head) ? head : "", body].filter(Boolean)
    .map((s) => (/[.!?]$/.test(s) ? s : s + ".")).join(" ") || (head ? head + "." : "");
  const tail = askDoctor && !/doctor/i.test(text) ? " " + ASK_DOCTOR : "";
  const room = MAX_SPEECH - tail.length;
  if (text.length > room) {
    const cut = text.slice(0, room);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    text = end > 0 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + ".";
  }
  return (text + tail).trim();
}

async function assistant(req, res) {
  let b;
  try { b = await readJson(req); } catch (e) { return send(res, 400, { error: { code: "bad_request", message: e.message } }); }
  const question = String(b.question || "").trim();
  if (!question) return send(res, 400, { error: { code: "bad_request", message: "question is empty." } });
  if (question.length > MAX_QUESTION) return send(res, 400, { error: { code: "bad_request", message: `question is longer than ${MAX_QUESTION} characters.` } });
  const ask = {
    visitId: String(b.visitId || ""), question, partId: b.partId || null,
    level: b.level || "adult", language: "en", // Gradium has no Polish (D-019)
  };
  const diagnosis = String(b.diagnosis || "").trim();
  if (stageAccessFor(ask.visitId) && !isUnlocked(ask.visitId, req)) {
    return send(res, 403, { error: { code: "locked", message: "Open the visit first." } });
  }
  // Only the server's own setting picks where these calls go; a caller-chosen base would let anyone aim them at internal hosts (aikido round 20)
  const base = upstream().replace(/\/+$/, "");
  const cookie = visitCookie(req, ask.visitId);
  const [answer, found] = await Promise.allSettled([
    getJson(`${base}/api/live/answer`, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(ask) }, 20_000),
    diagnosis ? getJson(`${base}/api/sources?diagnosis=${encodeURIComponent(diagnosis)}`, {}, 8_000) : Promise.resolve([]),
  ]);
  if (answer.status !== "fulfilled") return send(res, 502, { error: { code: "no_answer", message: "The answer service did not answer." } });
  const a = answer.value || {};
  send(res, 200, {
    question,
    head: String(a.head || ""),
    body: String(a.body || ""),
    partId: a.partId ?? null,
    askDoctor: Boolean(a.askDoctor),
    sources: mergeSources(a.sources, found.status === "fulfilled" ? found.value : []),
    speech: speechFor(a.head, a.body, a.askDoctor),
    ...(a.board ? { board: a.board } : {}),
  });
}

export const routes = { "POST /api/assistant": assistant };
export const health = () => ({ assistant: true });
