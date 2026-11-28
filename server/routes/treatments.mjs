// The treatment scripts: what happens next, as steps the 3D stage can play (D-029).
// The steps are written by hand from public sources and kept in server/treatments/; nothing here asks a model,
// because a model that writes a surgery invents medical facts (docs/CONTRACTS.md "Treatment scripts").
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../lib/env.mjs";
import { send } from "../lib/http.mjs";

const DIR = path.join(ROOT, "server", "treatments");

/** Every library on disk, by pack. Read once: the files only change with a commit. */
export function loadLibraries(dir = DIR) {
  const out = {};
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    const lib = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    out[lib.pack] = lib;
  }
  return out;
}
const LIBRARIES = loadLibraries();
/** The library of one pack as loaded above, or null: the take-home record reads the same copy the stage plays. */
export const library = (pack) => (Object.hasOwn(LIBRARIES, pack) ? LIBRARIES[pack] : null);

/**
 * One treatment as the stage plays it: the steps of the chosen variant in order, each with its sources spelled out.
 * A step with no `variant` belongs to every variant. Returns null for an unknown treatment or variant, so a caller
 * can never show a graft the doctor did not name (D-028).
 */
export function play(lib, treatmentId, variantId) {
  const t = lib.treatments.find((x) => x.id === treatmentId);
  if (!t) return null;
  const variant = variantId || t.variants[0]?.id || null;
  if (variant && !t.variants.some((v) => v.id === variant)) return null;
  const cite = (c) => ({ ...lib.sources[c.source], id: c.source, quote: c.quote, textUrl: undefined });
  const pick = (list) => list.filter((s) => !s.variant || s.variant === variant)
    .map((s) => ({ ...s, claims: s.claims.map(cite), ...(s.varies ? { varies: { ...s.varies, claims: s.varies.claims.map(cite) } } : {}) }));
  return { id: t.id, kind: t.kind, title: t.title, summary: t.summary, variant, review: lib.review, steps: pick(t.steps), tradeoffs: pick(t.tradeoffs) };
}

/**
 * One chapter of the visit with its sources spelled out. `how-it-happened` holds one step per trigger: only the
 * step of the trigger the doctor named comes back, and with none named only the steps that hold for every injury,
 * so the stage can never show a trigger nobody chose (D-032). Returns null for an unknown chapter or trigger.
 */
export function chapter(lib, chapterId, trigger) {
  const c = lib.chapters.find((x) => x.id === chapterId);
  if (!c) return null;
  if (trigger && !c.steps.some((s) => s.trigger === trigger)) return null;
  const cite = (k) => ({ ...lib.sources[k.source], id: k.source, quote: k.quote, textUrl: undefined });
  const steps = c.steps.filter((s) => !s.trigger || s.trigger === trigger).map((s) => ({ ...s, claims: s.claims.map(cite) }));
  const triggers = [...new Set(c.steps.map((s) => s.trigger).filter(Boolean))];
  return { id: c.id, title: c.title, review: lib.review, trigger: trigger || null, triggers, steps };
}

function treatments(req, res) {
  const q = new URL(req.url, "http://localhost").searchParams;
  const lib = LIBRARIES[q.get("pack") || "knee"];
  if (!lib) return send(res, 404, { error: { code: "no_pack", message: "No treatment scripts for this pack." } });
  const chapterId = q.get("chapter");
  if (chapterId) {
    const c = chapter(lib, chapterId, q.get("trigger"));
    return c ? send(res, 200, c) : send(res, 404, { error: { code: "no_chapter", message: "Unknown chapter or trigger." } });
  }
  const id = q.get("treatment");
  if (!id) return send(res, 200, { pack: lib.pack, review: lib.review, mechanisms: lib.mechanisms, treatments: lib.treatments.map((t) => ({ id: t.id, kind: t.kind, title: t.title, summary: t.summary, variants: t.variants })), chapters: lib.chapters.map((c) => ({ id: c.id, title: c.title })) });
  const played = play(lib, id, q.get("variant"));
  if (!played) return send(res, 404, { error: { code: "no_treatment", message: "Unknown treatment or variant." } });
  send(res, 200, played);
}

export const routes = { "GET /api/treatments": treatments };
export const health = () => ({ treatments: Object.keys(LIBRARIES) });
