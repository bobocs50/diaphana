// Tavily Search over plain fetch: server/ takes no dependencies, so no SDK.
// Request and response: https://docs.tavily.com/documentation/api-reference/endpoint/search
const base = () => process.env.TAVILY_BASE_URL || "https://api.tavily.com";
export const hasKey = () => Boolean(process.env.TAVILY_API_KEY);
const timeoutMs = () => Number(process.env.TAVILY_TIMEOUT_MS) || 8_000;

// Basic depth costs 1 credit a search; advanced costs 2 and the demo pages already come back at basic.
export async function search(query, { includeDomains = [], maxResults = 10 } = {}) {
  const r = await fetch(`${base()}/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.TAVILY_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, search_depth: "basic", max_results: maxResults, include_domains: includeDomains }),
    signal: AbortSignal.timeout(timeoutMs()),
  });
  if (!r.ok) throw new Error(`Tavily answered ${r.status}`);
  const body = await r.json();
  return Array.isArray(body.results) ? body.results : [];
}
