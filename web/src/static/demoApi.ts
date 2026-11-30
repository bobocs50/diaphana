// The static demo on GitHub Pages has no server: this answers /api/* in the browser with what the server says when no
// partner key is set. Recorded answers of that server play back; every route that would ask a model answers 503
// "no_key", exactly as the server does without a key, so the app falls back to its labelled samples. Nothing here
// calls Gemini, Gradium, Tavily or Vonage.
import fixtures from "./fixtures.json";
import knee from "../../../server/treatments/knee.json";
import spine from "../../../server/treatments/spine.json";

type Json = Record<string, unknown>;
type Prompt = { region: string; transcript: string; body: Json };
type Lib = Json & { pack: string; review: unknown; mechanisms?: unknown; sources: Record<string, Json>; treatments: Json[]; chapters: Json[] };

const BASE = import.meta.env.BASE_URL;
const LIBS: Record<string, Lib> = { knee: knee as unknown as Lib, spine: spine as unknown as Lib };
const FIX = fixtures as unknown as { prompt: Prompt[]; mri: Record<string, Json>; get: Record<string, Json>; post: Record<string, Json> };
const AI_ROUTES = /^\/api\/(live\/(answer|summary|transcribe|translate)|transcribe|speak|assistant|diagram|takehome\/suggest|mri\/(read|upload))/;
const takeHomes = new Map<string, unknown>();

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const noKey = (what: string) => json(503, { error: { code: "no_key", message: `${what} is off in the static demo: no AI service is called here.` } });
const off = (what: string) => json(503, { error: { code: "static_demo", message: `${what} needs the Diaphana server and is off in the static demo.` } });

async function sha16(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

// A sentence the recorded script did not say gets the answer for the longest recorded start of it, so the stage keeps
// what it already showed instead of guessing marks for words it never heard.
function prompt(q: Json) {
  const region = String(q.region ?? ""), said = String(q.transcript ?? "");
  let best: Prompt | null = null;
  for (const p of FIX.prompt) {
    if (p.region !== region || !said.startsWith(p.transcript)) continue;
    if (!best || p.transcript.length > best.transcript.length) best = p;
  }
  if (best) return json(200, best.body);
  const any = FIX.prompt.find((p) => p.region === region);
  return json(200, { ...(any?.body ?? { region, pack: "knee", context: [] }), marks: [], segments: [], facts: [], cause: null, treatment: null, topic: null, elsewhere: [], source: "sample" });
}

// Same shapes as server/routes/treatments.mjs: the steps are hand-written from public sources, never model output.
function treatments(q: URLSearchParams) {
  const lib = LIBS[q.get("pack") || "knee"];
  if (!lib) return json(404, { error: { code: "no_pack", message: "No treatment scripts for this pack." } });
  type Claim = { source: string; quote: string };
  type Step = Json & { claims: Claim[]; trigger?: string; variant?: string; varies?: Json & { claims: Claim[] } };
  const cite = (c: Claim) => ({ ...lib.sources[c.source], id: c.source, quote: c.quote, textUrl: undefined });
  const chapterId = q.get("chapter");
  if (chapterId) {
    const c = lib.chapters.find((x) => x.id === chapterId) as (Json & { steps: Step[] }) | undefined;
    const trigger = q.get("trigger");
    if (!c || (trigger && !c.steps.some((s) => s.trigger === trigger))) return json(404, { error: { code: "no_chapter", message: "Unknown chapter or trigger." } });
    const steps = c.steps.filter((s) => !s.trigger || s.trigger === trigger).map((s) => ({ ...s, claims: s.claims.map(cite) }));
    const triggers = [...new Set(c.steps.map((s) => s.trigger).filter(Boolean))];
    return json(200, { id: c.id, title: c.title, review: lib.review, trigger: trigger || null, triggers, steps });
  }
  const id = q.get("treatment");
  if (!id) return json(200, { pack: lib.pack, review: lib.review, mechanisms: lib.mechanisms, treatments: lib.treatments.map((t) => ({ id: t.id, kind: t.kind, title: t.title, summary: t.summary, variants: t.variants })), chapters: lib.chapters.map((c) => ({ id: c.id, title: c.title })) });
  const t = lib.treatments.find((x) => x.id === id) as (Json & { variants: { id: string }[]; steps: Step[]; tradeoffs: Step[] }) | undefined;
  const variant = q.get("variant") || t?.variants[0]?.id || null;
  if (!t || (variant && !t.variants.some((v) => v.id === variant))) return json(404, { error: { code: "no_treatment", message: "Unknown treatment or variant." } });
  const pick = (list: Step[]) => list.filter((s) => !s.variant || s.variant === variant)
    .map((s) => ({ ...s, claims: s.claims.map(cite), ...(s.varies ? { varies: { ...s.varies, claims: s.varies.claims.map(cite) } } : {}) }));
  return json(200, { id: t.id, kind: t.kind, title: t.title, summary: t.summary, variant, review: lib.review, steps: pick(t.steps), tradeoffs: pick(t.tradeoffs) });
}

async function route(method: string, path: string, url: URL, text: string): Promise<Response> {
  const body = (() => { try { return text ? (JSON.parse(text) as Json) : {}; } catch { return {}; } })();
  if (AI_ROUTES.test(path)) return noKey("This AI step");
  if (method === "GET" && path === "/api/health") return json(200, FIX.get["/api/health"]);
  if (method === "GET" && path === "/api/treatments") return treatments(url.searchParams);
  if (method === "GET" && path === "/api/sources") return json(200, []);
  if (path === "/api/live/prompt") return prompt(body);
  if (path === "/api/mri") return FIX.mri[await sha16(text)] ? json(200, FIX.mri[await sha16(text)]) : off("Reading a new MRI");
  if (path === "/api/takehome") {
    takeHomes.set(String(body.visitId), body.takeHome);
    return json(200, { accessPin: "481729", writeToken: "0".repeat(64) });
  }
  if (path === "/api/verify/start") return body.accessPin === "481729" ? json(200, { opened: true }) : json(403, { error: { code: "wrong_pin", message: "That PIN does not open this visit. The sample PIN is 481729." } });
  if (path === "/api/takehome/open") {
    const t = takeHomes.get(String(body.visitId));
    return t ? json(200, { takeHome: t }) : json(404, { error: { code: "no_visit", message: "Your doctor has not finished this visit yet." } });
  }
  if (path === "/api/events" || path === "/api/record") return json(200, { ok: true });
  if (path === "/api/waitlist") return off("The waitlist");
  return off("This feature");
}

export function installDemoApi() {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : String(input), window.location.href);
    const own = url.origin === window.location.origin;
    const rel = own && url.pathname.startsWith(BASE) ? `/${url.pathname.slice(BASE.length)}` : url.pathname;
    if (own && rel.startsWith("/api/")) {
      const method = (init?.method ?? req?.method ?? "GET").toUpperCase();
      const raw = init?.body ?? (req && method !== "GET" ? await req.clone().text() : "");
      const text = typeof raw === "string" ? raw : "";
      await new Promise((r) => setTimeout(r, 120));
      return route(method, rel, url, text);
    }
    // Paths written from the site root (/anatomy/, /samples/ ...) live under the Pages project path.
    if (own && !url.pathname.startsWith(BASE)) {
      url.pathname = BASE.slice(0, -1) + url.pathname;
      return real(req ? new Request(url, req) : url, init);
    }
    return real(input, init);
  };
}
