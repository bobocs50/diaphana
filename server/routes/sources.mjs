// Trusted sources: a few patient pages about a diagnosis, only from an agreed list of medical sites (D-023).
// GET /api/sources?diagnosis=  ->  [{ title, url }]   Shape and the site list: docs/CONTRACTS.md "Trusted sources (Tavily)".
// GET /api/sources/open?url=   ->  302 to that source page, so the patient sheet can count which sources get opened
import { send } from "../lib/http.mjs";
import { search, hasKey } from "../lib/tavily.mjs";

export const SITES = [
  "medlineplus.gov",
  "www.nhs.uk",
  "www.mayoclinic.org",
  "my.clevelandclinic.org",
  "orthoinfo.aaos.org",
  "www.niams.nih.gov",
  "www.healthdirect.gov.au",
];
// Two sites also return booking pages and pages written for doctors; only these sections are written for patients.
const PATHS = {
  "my.clevelandclinic.org": ["/health/"],
  "www.mayoclinic.org": ["/diseases-conditions/", "/tests-procedures/"],
};
const MAX = 5;
const PER_SITE = 1;

// The two demo cases (D-019, D-022). Their pages are fetched at server start; these copies are served,
// marked as sample, only when there is no key or Tavily fails before the first answer.
const DEMO = {
  "partial acl tear": [
    { title: "Anterior Cruciate Ligament (ACL) Injuries - OrthoInfo - AAOS", url: "https://orthoinfo.aaos.org/en/diseases--conditions/anterior-cruciate-ligament-acl-injuries" },
    { title: "ACL injury - Symptoms and causes - Mayo Clinic", url: "https://www.mayoclinic.org/diseases-conditions/acl-injury/symptoms-causes/syc-20350738" },
    { title: "ACL Tear & Injury: Symptoms & Recovery", url: "https://my.clevelandclinic.org/health/diseases/16576-acl-tear" },
    { title: "Anterior cruciate ligament (ACL) injury - aftercare: MedlinePlus Medical Encyclopedia", url: "https://medlineplus.gov/ency/patientinstructions/000681.htm" },
  ],
  "lumbar disc herniation": [
    { title: "Herniated Disk in the Lower Back - OrthoInfo - AAOS", url: "https://orthoinfo.aaos.org/en/diseases--conditions/herniated-disk-in-the-lower-back" },
    { title: "Herniated disk - Symptoms and causes - Mayo Clinic", url: "https://www.mayoclinic.org/diseases-conditions/herniated-disk/symptoms-causes/syc-20354095" },
    { title: "Herniated Disk (Bulging Disk): Symptoms & Treatment", url: "https://my.clevelandclinic.org/health/diseases/12768-herniated-disk" },
    { title: "Slipped Disc | Herniated Disk | MedlinePlus", url: "https://medlineplus.gov/herniateddisk.html" },
  ],
};

const normal = (d) => d.trim().toLowerCase().replace(/\s+/g, " ");
const cache = new Map();
const inflight = new Map();
// Each uncached diagnosis is a paid Tavily search and a new cache entry, so one caller must not be able to loop through
// made-up diagnoses (Aikido Deep Review, missing rate limiting).
const CACHE_MAX = 500;
const SEARCHES_PER_IP = 20, WINDOW_MS = 10 * 60_000;
const searchesBy = new Map();
function overBudget(ip, now = Date.now()) {
  const recent = (searchesBy.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= SEARCHES_PER_IP) { searchesBy.set(ip, recent); return true; }
  recent.push(now); searchesBy.set(ip, recent);
  return false;
}
function remember(key, found) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, found);
}

// Tavily's include_domains also lets subdomains through (NHS trust leaflets, Mayo's news site),
// so every result is checked against the exact host here.
function pick(results) {
  const perSite = new Map();
  const out = [];
  for (const r of results) {
    let u;
    try { u = new URL(r.url); } catch { continue; }
    if (u.protocol !== "https:" || !SITES.includes(u.hostname) || /\.pdf$/i.test(u.pathname)) continue;
    if (PATHS[u.hostname] && !PATHS[u.hostname].some((p) => u.pathname.startsWith(p))) continue;
    const n = perSite.get(u.hostname) || 0;
    if (n >= PER_SITE) continue;
    perSite.set(u.hostname, n + 1);
    out.push({ title: String(r.title || u.hostname).trim(), url: u.href });
    if (out.length === MAX) break;
  }
  return out;
}

function lookup(key) {
  if (!inflight.has(key)) {
    inflight.set(key, search(key, { includeDomains: SITES })
      .then((results) => { const found = pick(results); remember(key, found); return found; })
      .finally(() => inflight.delete(key)));
  }
  return inflight.get(key);
}

const sample = (key) => DEMO[key]?.map((s) => ({ ...s, sample: true }));

const HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text) => text.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);

// The patient sheet links here, so a browser gets a readable list instead of raw JSON
function page(res, status, key, body) {
  const items = Array.isArray(body)
    ? body.map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.title)}</a></li>`).join("")
    : `<li>${escapeHtml(body.error.message)}</li>`;
  send(res, status, `<!doctype html><meta charset="utf-8"><title>Sources</title><h1>Sources for ${escapeHtml(key)}</h1><ul>${items}</ul>`, "text/html; charset=utf-8");
}

async function sources(req, res) {
  const key = normal(new URL(req.url, "http://localhost").searchParams.get("diagnosis") || "");
  const out = (status, body) => (req.headers.accept || "").includes("text/html") ? page(res, status, key, body) : send(res, status, body);
  if (!key || key.length > 200) return out(400, { error: { code: "bad_diagnosis", message: "Pass ?diagnosis= with up to 200 characters." } });
  if (cache.has(key)) return out(200, cache.get(key));
  if (!hasKey()) {
    return sample(key) ? out(200, sample(key)) : out(503, { error: { code: "no_key", message: "TAVILY_API_KEY is not set on the server." } });
  }
  if (!inflight.has(key) && overBudget(req.socket?.remoteAddress || "unknown")) {
    return sample(key) ? out(200, sample(key)) : out(429, { error: { code: "too_many_searches", message: "Too many new source searches; try again in a few minutes." } });
  }
  try {
    return out(200, await lookup(key));
  } catch (e) {
    console.error(`Tavily: ${e.message}`);
    return sample(key) ? out(200, sample(key)) : out(502, { error: { code: "tavily_error", message: "Tavily could not find sources right now." } });
  }
}

if (hasKey()) for (const key of Object.keys(DEMO)) lookup(key).catch((e) => console.error(`Tavily warm-up for "${key}": ${e.message}`));

const opened = new Map();
function open(req, res) {
  const url = new URL(req.url, "http://localhost").searchParams.get("url") || "";
  if (!url) return send(res, 400, { error: { code: "bad_url", message: "Pass ?url= of a source page." } });
  opened.set(url, (opened.get(url) || 0) + 1);
  res.writeHead(302, { Location: url, "Cache-Control": "no-store" });
  res.end();
}

export const routes = { "GET /api/sources": sources, "GET /api/sources/open": open };
export const health = () => ({ tavily: hasKey() });
