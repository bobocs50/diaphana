// Which partner keys work: one free call per service, no generation, no SMS. Never prints a key.
//   node tools/check_keys.mjs
// Lane: keys and accounts (docs/LANES.md). Endpoints and their sources: docs/PLATFORM_CONSTRAINTS.md.
import "../server/lib/env.mjs";

const env = (k) => process.env[k] || "";
const basic = (u, p) => "Basic " + Buffer.from(`${u}:${p}`).toString("base64");
const call = (url, init = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
const json = (r) => r.json().catch(() => ({}));
const ESPRESSO = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1";
const AIKIDO = "https://app.aikido.dev";

const ok = (detail = "") => ({ state: "ok", detail });
const rejected = (r) => ({ state: "rejected", detail: `HTTP ${r.status}` });
const odd = (r) => ({ state: "error", detail: `HTTP ${r.status}` });
const isAuthFail = (r) => r.status === 401 || r.status === 403;

const CHECKS = [
  ["F13 (Espresso)", ["F13_API_KEY"], async () => {
    const auth = { Authorization: `Bearer ${env("F13_API_KEY")}` };
    const m = await call(`${ESPRESSO}/models`, { headers: auth });
    if (m.ok) return ok("models listed");
    if (isAuthFail(m)) return rejected(m);
    // No model list: an empty chat request cannot draw anything, but it still has to pass auth.
    const r = await call(`${ESPRESSO}/chat/completions`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: "{}" });
    if (isAuthFail(r)) return rejected(r);
    return r.status === 400 || r.status === 422 ? ok("auth passed on an empty request") : odd(r);
  }],
  ["Gemini", ["GEMINI_API_KEY"], async () => {
    const r = await call("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": env("GEMINI_API_KEY") } });
    if (r.ok) return ok("models listed");
    return r.status === 400 || isAuthFail(r) ? rejected(r) : odd(r);
  }],
  ["Vonage", ["VONAGE_API_KEY", "VONAGE_API_SECRET"], async () => {
    // An empty Verify request fails validation (422) only after the key is accepted; a bad key gets 401.
    const r = await call("https://api.nexmo.com/v2/verify", { method: "POST", headers: { Authorization: basic(env("VONAGE_API_KEY"), env("VONAGE_API_SECRET")), "Content-Type": "application/json" }, body: "{}" });
    if (isAuthFail(r)) return rejected(r);
    return r.status === 422 || r.status === 400 ? ok("auth passed on an empty request") : odd(r);
  }],
  ["Tavily", ["TAVILY_API_KEY"], async () => {
    const r = await call("https://api.tavily.com/usage", { headers: { Authorization: `Bearer ${env("TAVILY_API_KEY")}` } });
    if (isAuthFail(r)) return rejected(r);
    if (!r.ok) return odd(r);
    const k = (await json(r)).key || {};
    return ok(`credits used ${k.usage ?? "?"} of ${k.limit ?? "no limit"}`);
  }],
  ["ClickHouse", ["CLICKHOUSE_URL", "CLICKHOUSE_USER", "CLICKHOUSE_PASSWORD"], async () => {
    const r = await call(env("CLICKHOUSE_URL"), { method: "POST", headers: { "X-ClickHouse-User": env("CLICKHOUSE_USER"), "X-ClickHouse-Key": env("CLICKHOUSE_PASSWORD") }, body: "SELECT 1" });
    const text = await r.text().catch(() => "");
    if (r.ok && text.trim() === "1") return ok("SELECT 1 answered");
    return isAuthFail(r) || /AUTHENTICATION/i.test(text) ? rejected(r) : odd(r);
  }],
  ["Gradium", ["GRADIUM_API_KEY"], async () => {
    const r = await call("https://api.gradium.ai/api/usages/credits", { headers: { "x-api-key": env("GRADIUM_API_KEY") } });
    if (isAuthFail(r)) return rejected(r);
    if (!r.ok) return odd(r);
    const c = await json(r);
    return ok(`credits left ${c.remaining_credits ?? "?"} of ${c.allocated_credits ?? "?"}`);
  }],
  ["Aikido CI token", ["AIKIDO_CI_TOKEN"], async () => {
    // The CI API has no token-only call; asking for a scan that does not exist starts nothing.
    const r = await call(`${AIKIDO}/api/integrations/continuous_integration/scan/repository?scan_id=0`, { headers: { "X-AIK-API-SECRET": env("AIKIDO_CI_TOKEN") } });
    if (isAuthFail(r)) return rejected(r);
    return r.status < 500 ? ok(`accepted (HTTP ${r.status} for a scan that does not exist)`) : odd(r);
  }],
  ["Aikido REST API", ["AIKIDO_CLIENT_ID", "AIKIDO_CLIENT_SECRET"], async () => {
    const t = await call(`${AIKIDO}/api/oauth/token`, { method: "POST", headers: { Authorization: basic(env("AIKIDO_CLIENT_ID"), env("AIKIDO_CLIENT_SECRET")), "Content-Type": "application/json" }, body: JSON.stringify({ grant_type: "client_credentials" }) });
    if (t.status === 400 || isAuthFail(t)) return rejected(t);
    if (!t.ok) return odd(t);
    const token = (await json(t)).access_token;
    const w = await call(`${AIKIDO}/api/public/v1/workspace`, { headers: { Authorization: `Bearer ${token}` } });
    if (!w.ok) return { state: "error", detail: `token issued, workspace HTTP ${w.status}` };
    return ok(`workspace "${(await json(w)).name ?? "?"}"`);
  }],
];

const results = await Promise.all(CHECKS.map(async ([name, keys, run]) => {
  const missing = keys.filter((k) => !env(k));
  if (missing.length) return [name, { state: "missing", detail: missing.join(", ") }];
  try { return [name, await run()]; } catch (e) { return [name, { state: "error", detail: e.name === "TimeoutError" ? "no answer in 15 s" : "request failed" }]; }
}));

for (const [name, { state, detail }] of results) console.log(`${name.padEnd(17)} ${state.padEnd(9)} ${detail}`);
process.exitCode = results.every(([, r]) => r.state === "ok") ? 0 : 1;
