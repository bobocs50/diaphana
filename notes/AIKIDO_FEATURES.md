# Aikido features deep dive (for a 36h hackathon)

<!--
Status: reference - partly VERIFIED (AikidoSec GitHub docs), rest ASSERTED
Checked against: 2026-11-27
-->

Researched 2026-11-27. "Verified" means I read it in the GitHub READMEs/docs or the help-center search results. "Unverified" means it came from marketing pages or search snippets, so check it in the dashboard.

## Top picks for impressing judges (ranked by demo value per hour of work)
1. **Zen firewall blocking a live attack** (free, ~15 min). Shows a red "attack blocked" event in the dashboard. This is the strongest live demo.
2. **Aikido Claude Code plugin/MCP** (free account, ~5 min). The agent scans its own code for vulnerabilities and secrets before you commit. Fits the "secure from the start" story.
3. **Safe Chain** (free, no token, ~2 min). `npm install` of a malicious package gets blocked in the terminal.
4. **Zen AI SDK monitoring** (free with Zen). The dashboard shows which LLM models are called and how many tokens they use (OpenAI/Anthropic/Vercel AI/Gemini).
5. Connect the repo for SAST/SCA/secrets/IaC scans, then show findings, AutoFix PRs and the security posture view. AutoFix/AutoTriage are paid, so ask the Aikido booth for a trial.
6. Mention **Aikido Attack / Infinite** (AI pentest) as the "next step". It is paid and credit-based, so it is not realistic to self-serve.

## Feature table
| Feature | What it does | Setup / time | Free tier | Demo visual |
|---|---|---|---|---|
| **Zen (runtime firewall/RASP)** | In-app agent that blocks SQLi, NoSQLi, command/JS injection, path traversal, SSRF, prototype pollution (Node), attack waves, IDOR (opt-in, Node). Also rate limiting, user blocking, and bot/threat-actor IP lists | Install the package, add 1 import line, set `AIKIDO_TOKEN`, set `AIKIDO_BLOCK=true`. 10-15 min | Yes (free plan includes a Zen app; limits unverified) | Zen dashboard: attacks with payload, route, source IP and user. Blocked-request count and rate-limit hits |
| **Zen AI/LLM monitoring** | Instruments `openai`, `@anthropic-ai/sdk`, `ai` (Vercel), `@google/genai` (Node) and `openai`, `anthropic`, `mistralai`, `boto3`/Bedrock, `groq` (Python). Tracks models and token usage/cost. **Does NOT block prompt injection** (README) | Free once Zen is installed | Yes | AI usage panel: models and tokens |
| **Claude Code plugin / Aikido MCP** | Exposes Aikido code (SAST) and secrets scanning as a tool for the agent. Skills such as `/aikido:setup` | See section below. ~5 min | Needs an Aikido account. Free plan works (unverified) | Claude reports "found X issues" and fixes them inline. Show a before/after |
| **IDE plugins** (VS Code/JetBrains/Cursor) | Inline SAST/secrets findings while you code | Install the extension and log in. 5 min | Yes (unverified) | Squiggles on the vulnerable line |
| **Safe Chain** | Wraps npm/yarn/pnpm/pip(/uv) and blocks known malware via Aikido Intel. By default it holds packages published within the last 24h | `npm i -g @aikidosec/safe-chain && safe-chain setup`, then restart the shell. 2 min | Free, no token. AGPL | Terminal shows "malicious package blocked" |
| **AI AutoFix** | Generates fix PRs for SAST/SCA/IaC findings. Uses root cause from Attack agents | Connect the GitHub repo and click "AutoFix" | Paid (free plan excludes it per pricing page) | A ready PR with a diff |
| **AutoTriage / reachability** | AI that marks findings false positive or not exploitable, which cuts noise | Automatic after the repo scan | Paid "Advanced". Basic reachability may be free (sources conflict) | "X% of alerts auto-ignored" |
| **Aikido Attack (AI pentest)** | Agents probe the live app, chain weaknesses and validate exploitability. Results in hours. Launched ~Dec 2025 (from the Allseek + Haicker acquisitions) | Add the target URL, credentials and scope in the dashboard | Paid / credits | Pentest report with validated exploits |
| **Aikido Infinite** | Flagship (launched 24-26 Feb 2026). Continuous pentest on every code change: analyse the diff, test, auto-fix, retest ("self-securing software") | Same as Attack | Paid, credit-based by app size | "Found, fixed, retested" loop |
| **Compliance (SOC 2 / ISO 27001 reports)** | Maps scan results to controls and exports a report | Dashboard, "Reports" | Some on paid plans (unverified) | PDF compliance report |
| **Security posture / Trust center** | Public page that shows your security status | Dashboard | Unverified | Shareable public URL |

## Zen setup code

### Node: Express (verified, firewall-node/docs/express.md)
```sh
npm install --save-exact @aikidosec/firewall
```
```js
// app.js: VERY FIRST line, before all other imports
require("@aikidosec/firewall");   // or: import "@aikidosec/firewall";
const Zen = require("@aikidosec/firewall");
const express = require("express");
const app = express();

// after your auth middleware (for per-user rate limit/blocking):
app.use((req, res, next) => { Zen.setUser({ id: "123", name: "Demo" }); next(); });
Zen.addExpressMiddleware(app);   // register as early as possible
```
Run: `AIKIDO_TOKEN=AIK_RUNTIME_... AIKIDO_BLOCK=true node app.js`. `AIKIDO_DEBUG=true` turns on startup logs. For native ESM (`"type":"module"`), see docs/esm.md.

### Node: Next.js (verified, docs/next.md)
```json
"scripts": {
  "dev":   "NODE_OPTIONS='-r @aikidosec/firewall/instrument' next dev",
  "start": "NODE_OPTIONS='-r @aikidosec/firewall/instrument' next start"
}
```
For standalone output: copy `node_modules/@aikidosec/firewall` into `.next/standalone/node_modules/@aikidosec/` (postbuild), then `node -r @aikidosec/firewall/instrument .next/standalone/server.js`.
Caveats: do NOT import it in `middleware.js`/`instrumentation.js`. Per-user rate limiting and blocking are not supported. Detection only works for packages listed in `serverExternalPackages` (for example add `pg` or `better-sqlite3`). **Express is the easier demo.**

### Python: FastAPI (verified, firewall-python/docs/fastapi.md)
```sh
pip install aikido_zen
```
```python
import aikido_zen          # above ALL imports, even stdlib
aikido_zen.protect()

from fastapi import FastAPI
from aikido_zen.middleware import AikidoFastAPIMiddleware
from aikido_zen import set_user

app = FastAPI()
# app.add_middleware(YourAuthMiddleware)  # call set_user({"id": "123", "name": "Demo"}) inside it
app.add_middleware(AikidoFastAPIMiddleware)
```
Env: `AIKIDO_TOKEN="AIK_RUNTIME_..."`, `AIKIDO_BLOCK=true`, `AIKIDO_DEBUG=true`.

### Python: Flask (same pattern, see firewall-python/docs/flask.md)
```python
import aikido_zen
aikido_zen.protect()
from flask import Flask
from aikido_zen.middleware import AikidoFlaskMiddleware   # name per docs/flask.md; verify
app = Flask(__name__)
app.wsgi_app = AikidoFlaskMiddleware(app.wsgi_app)        # verify exact wiring in docs
```

## Triggering a blocked attack on stage
Build a deliberately vulnerable route, for example:
```js
app.get("/user", (req, res) => db.all(`SELECT * FROM users WHERE name = '${req.query.name}'`, ...)); // SQLi
app.get("/file", (req, res) => res.sendFile(path.join(__dirname, req.query.f)));               // path traversal
app.get("/fetch", async (req, res) => res.send(await (await fetch(req.query.url)).text()));     // SSRF
```
Attack it:
```sh
curl "localhost:3000/user?name=' OR 1=1 -- "
curl "localhost:3000/file?f=../../../../etc/passwd"
curl "localhost:3000/fetch?url=http://169.254.169.254/latest/meta-data/"
curl "localhost:3000/run?cmd=;cat%20/etc/passwd"
```
- With `AIKIDO_BLOCK=false` the attack succeeds and Zen reports it. With `AIKIDO_BLOCK=true` the request gets an error response (500/403 style; the exact body is unverified, so check it on your machine). Both cases show up in the Zen dashboard under Attacks.
- Demo flow: (1) show the exploit dumping data, (2) flip `AIKIDO_BLOCK=true` and restart, (3) send the same curl and show it blocked, (4) show the dashboard event. Also show the rate-limit config (dashboard, per endpoint) by hammering an endpoint with `for i in {1..50}; do curl ...; done`, and the IP/bot blocklist.
- Zen needs a real DB/driver call to detect SQLi (it hooks the sink), so use a real driver such as `sqlite3`/`pg`/`mysql2`, not string-only code.

## Aikido inside Claude Code (agent writes secure code)
Docs: https://help.aikido.dev/ai-and-dev-tools/aikido-mcp/anthropic-claude-code-mcp
1. In Claude Code, run `/plugin install aikido@claude-plugins-official` and restart.
2. Run `/aikido:setup`. It does a browser login, stores the token and registers the MCP server automatically. An older doc version uses a personal access token, or `AIKIDO_API_KEY` set as an env var before you launch.
3. Manual / other clients (Cursor etc.): `.mcp.json`
```json
{ "mcpServers": { "aikido": { "command": "npx", "args": ["-y", "@aikidosec/mcp@latest"],
  "env": { "AIKIDO_API_KEY": "<key>" } } } }
```
   This needs Node 18+. Watch out: the npm package `aikido-mcp` is an unrelated Cardano tool, so use `@aikidosec/mcp`.
4. Make it automatic: add to the project's CLAUDE.md: "After generating or editing code, run the Aikido scan tool on changed files and fix all findings before finishing." A Claude Code hook (PostToolUse on Edit/Write) can also enforce this.
5. Demo: ask Claude to "add a search endpoint", then show Aikido flagging a raw SQL concat or a hardcoded secret, then show Claude rewriting it with parameterized queries. That shows AI-generated code secured before commit, which is Aikido's "secure vibe coding" pitch.

## Judge-impressing narrative
"Defense in depth across the whole lifecycle, all Aikido": Safe Chain (install time), then MCP/IDE (write time), then repo scan + AutoFix (PR time), then Zen (runtime: block plus LLM token monitoring), then Attack/Infinite (continuous pentest). Show one live blocked attack plus one agent self-fix, and put the dashboard numbers on a slide.

## Sources
- https://github.com/AikidoSec/firewall-node (docs/express.md, docs/next.md, docs/esm.md, docs/user.md)
- https://github.com/AikidoSec/firewall-python (docs/fastapi.md, docs/flask.md)
- https://help.aikido.dev/zen-firewall/zen-installation-instructions
- https://help.aikido.dev/zen-firewall/zen-installation-instructions/configuration-via-environment-variables
- https://help.aikido.dev/ai-and-dev-tools/aikido-mcp/anthropic-claude-code-mcp
- https://help.aikido.dev/ide-plugins/aikido-mcp
- https://claude.com/plugins/aikido
- https://www.aikido.dev/blog/introducing-safe-chain , https://www.aikido.dev/protect/safe-chain
- https://www.aikido.dev/attack/aipentest , https://www.aikido.dev/blog/the-future-of-pentesting-is-autonomous
- https://aikido.dev/blog/introducing-aikido-infinite , https://www.aikido.dev/attack/infinite
- https://aikido.dev/blog/allseek-and-haicker-are-joining-aikido
- https://www.aikido.dev/pricing
