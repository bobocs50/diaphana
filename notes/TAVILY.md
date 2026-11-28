# Tavily: hackathon notes

<!--
Status: reference - ASSERTED (pricing page fetched, rest agent knowledge)
Checked against: 2026-11-27
-->

Tavily is a web search and retrieval API built for LLM agents. Its results come back as clean, ranked JSON ready to use as LLM context. Docs: https://docs.tavily.com (full dump for agents: https://docs.tavily.com/llms-full.txt)

## Endpoints (base `https://api.tavily.com`, `Authorization: Bearer tvly-...`)
| Endpoint | What it does | Credits |
|---|---|---|
| `POST /search` | Web search with optional LLM `answer`, `include_raw_content`, `topic` (general/news/finance), `time_range`, `include_domains`/`exclude_domains`, `search_depth` basic/advanced | 1 basic / 2 advanced |
| `POST /extract` | Clean content from a list of URLs | 1 per 5 URLs (basic), 2 per 5 (advanced) |
| `POST /map` | Discover a site's URL graph, with optional natural-language `instructions` | 1 per 10 pages (2 with instructions) |
| `POST /crawl` | Map plus extract, guided by `instructions`, `max_depth`, `limit`, `select_paths` | map + extract cost (~3 to 5 credits per 10 pages) |
| `POST /research` | Async multi-step deep-research agent that returns a cited report; model `mini` or `pro` | mini 4 to 110, pro 15 to 250 per request |
Source: https://docs.tavily.com/documentation/api-credits

## Pricing
- **Free "Researcher" plan: 1,000 credits/month, no credit card.** That covers about 1,000 basic searches, enough for a hackathon. Avoid `pro` research in loops.
- Paid: Project $30 (4k credits), Bootstrap $100 (15k), Startup $220 (38k), Growth $500 (100k), pay-as-you-go $0.008/credit.
- Ask Tavily's booth or sponsor contact for extra hackathon credits; sponsors often hand out codes.

## SDKs
- Python: `pip install tavily-python` (`TavilyClient`, `AsyncTavilyClient`). https://github.com/tavily-ai/tavily-python
- JS/TS: `npm i @tavily/core` (`tavily({ apiKey })`). https://docs.tavily.com/sdk/javascript/quick-start

```python
from tavily import TavilyClient
tc = TavilyClient(api_key="tvly-...")
r = tc.search("CVE-2024-3094 xz backdoor fix version", search_depth="advanced",
              include_answer=True, max_results=5)
print(r["answer"]); [print(x["url"]) for x in r["results"]]
pages = tc.extract(urls=[r["results"][0]["url"]])
site  = tc.crawl("https://github.com/advisories", instructions="advisories for lodash", limit=20)
```
```js
import { tavily } from "@tavily/core";
const tv = tavily({ apiKey: process.env.TAVILY_API_KEY });
const res = await tv.search("GHSA lodash prototype pollution patched version", { includeAnswer: true });
```

## MCP server
- Remote (no install): `https://mcp.tavily.com/mcp/?tavilyApiKey=<KEY>`
- Local: `npx -y tavily-mcp@latest` with env `TAVILY_API_KEY`. https://github.com/tavily-ai/tavily-mcp
- Exposes tools such as `tavily-search`, `tavily-extract`, `tavily-crawl`, `tavily-map`. Add to Claude Code with `claude mcp add tavily -- npx -y tavily-mcp@latest`.
- Docs: https://docs.tavily.com/documentation/mcp

## Agent and framework integrations
- LangChain: `pip install langchain-tavily` provides `TavilySearch`, `TavilyExtract`, `TavilyCrawl` tools. https://python.langchain.com/docs/integrations/tools/tavily_search/
- LangGraph, LlamaIndex, CrewAI, OpenAI Agents SDK, Vercel AI SDK, n8n, Zapier, and Agno are listed at https://docs.tavily.com/documentation/integrations
- Best-practices guide: https://docs.tavily.com/documentation/best-practices/best-practices-search

## Past hackathon Tavily prize winners
I could not verify any. Searches for "best use of Tavily" and for Tavily plus Devpost winners turned up no named winners. Tavily often sponsors AI/agent hackathons (AI Tinkerers events, for example) but its prize pages aren't indexed. Check the event's Devpost "winners" tab or ask the Tavily rep. From sponsor-prize patterns in general:
- Make Tavily load-bearing: the demo should fail without live web data. Don't use it as a side feature.
- Use more than `/search`: `/extract`, `/crawl`, `/map`, `/research` show depth.
- Show citations or source URLs in the UI, since grounding is Tavily's pitch.
- Make it agentic: the agent decides when to search, then acts on the result.
- Give a crisp live demo with one real-world use case.

## Ideas combining Tavily with Aikido Security
1. **CVE-to-fix agent**: Aikido finds a vulnerable dependency or SAST issue. The agent then calls Tavily `search` (topic news, `include_domains` nvd.nist.gov, github.com/advisories, osv.dev, vendor changelogs) and `extract` on the advisory to get the patched version, exploit status and breaking changes. An LLM writes the PR with the bump, code migration, and a cited explanation.
2. **Exploit-in-the-wild prioritiser**: re-rank Aikido findings by live signals from Tavily (CISA KEV mention, PoC on GitHub, news coverage in the last 7 days) and show "why this is urgent" with links.
3. **Changelog crawler**: Tavily `crawl` a library's release notes or migration guide to auto-generate safe upgrade diffs for Aikido-flagged packages.
4. **Zero-day watch**: on a schedule, `search` with `time_range=day` for new advisories on the repo's SBOM packages. Cross-check with Aikido and post to Slack.
5. **MCP combo in Claude Code**: Aikido MCP or CLI plus Tavily MCP in one agent loop: scan, research, patch, rescan to verify. The rescan closes the loop, which makes a strong demo.
