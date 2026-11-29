# Platform constraints

<!--
Status: register
Checked against: cef12ea
-->

Vendor facts. VERIFIED has a source link; ASSERTED does not yet.

| Vendor | Fact | Status | Source |
|---|---|---|---|
| F13 | Model natively emits vector graphics, fast; unreleased | ASSERTED | F13 track brief |
| F13 | Unlimited credits during the hackathon; help on Discord | ASSERTED | F13 track brief |
| F13 | API at api.f13.com: `POST /v1/generations` streams SVG as server-sent events; bearer key from app.f13.com, keep it on the server | VERIFIED | https://docs.f13.com |
| F13 | A `diagram` frame lists each part's id (same as in the SVG) with its name | VERIFIED | https://docs.f13.com |
| F13 | 120 requests/min per key, 600 per workspace, 30 s timeout | VERIFIED | https://docs.f13.com |
| F13 | Edits via `parentAssetId` only on models that support it; `f13-illustrative` does not | VERIFIED | https://docs.f13.com |
| F13 | ~1.8 s and ~3 cents per image (docs example values) | ASSERTED | https://docs.f13.com |
| F13 | **Hackathon endpoint is Espresso:** `POST /chat/completions` at `https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1`, model `espresso`, bearer key, one JSON answer, no streaming; call it from the server only | VERIFIED | F13 Espresso API guide (hackathon PDF, 27 Nov) and our own calls through `server/server.mjs` |
| F13 | Espresso takes words and returns one SVG. Nothing is remembered and there is no image input, so a picture cannot be edited, only requested again in other words | VERIFIED | Espresso guide, "Limits" |
| F13 | Espresso diagrams arrive with named groups: `data-part="left-atrium"`, labels as `data-label`. The names follow the words of the request (knee test returned `anterior-cruciate-ligament`, `medial-meniscus`) | VERIFIED | `samples/heart-labelled.svg`, `samples/knee-labelled.svg` |
| F13 | Espresso measured on 28 Nov: about 1 to 3 s per picture over 8 pictures, one took 20 s. Limit 2 requests per second per email; allow up to 300 s; a key lasts 48 h | VERIFIED | our calls with `tools/f13_draw.mjs`; Espresso guide |
| F13 | Espresso options: `labels` and `language` (55 codes) for drawings, `photo` for drawings and diagrams | VERIFIED | Espresso guide, "Request" |
| Aikido | MCP (`@aikidosec/mcp`, Claude Code `/aikido:setup`) can list issues, ignore/snooze with a reason, adjust severity, scan local paths and dependencies, run Deep Review (1 credit each). No AutoFix PRs, no PR gating, no Zen events. Some tools are off until an admin enables them | VERIFIED | https://help.aikido.dev/ai-and-dev-tools/aikido-mcp/using-aikido-mcp |
| Aikido | CLI `@aikidosec/ci-api-client` / CI API (`X-AIK-API-SECRET`): start a branch/commit scan and gate on it; returns counts, not an issue list | VERIFIED | https://help.aikido.dev/pr-and-release-gating/cli-for-pr-and-release-gating/aikido-ci-api |
| Aikido | REST API (OAuth2 client credentials, admin creates them): issues list/ignore/snooze/solve, scans, dependency AutoFix PRs, PR checks (GitHub), Zen apps and events | VERIFIED | https://apidocs.aikido.dev |
| Aikido | AutoFix via REST for SAST/IaC, exact paths, and free-plan limits on each endpoint | ASSERTED | not yet seen; check on first call |
| F13 | Espresso answers `GET /v1/models` with our hackathon key, so a key check costs no drawing | VERIFIED | `tools/check_keys.mjs`, 28 Nov |
| Vonage | An empty `POST /v2/verify` gets 422 once the key is accepted and 401 with a bad key: a free key check that sends no SMS | VERIFIED | our calls 28 Nov; `tools/check_keys.mjs` |
| Gemini | `GET /v1beta/models` lists the models; key in the `x-goog-api-key` header | ASSERTED | https://aistudio.google.com/api-reference/models (path only; header not shown there) |
| Tavily | `GET https://api.tavily.com/usage` with `Authorization: Bearer` returns the key's credits used and limit; 401 for a bad key. Free plan: 1,000 credits a month | VERIFIED | https://docs.tavily.com/documentation/api-reference/endpoint/usage, https://docs.tavily.com/documentation/api-credits |
| Tavily | `POST /search` at basic depth answers in 0.9 to 1.6 s by its own `response_time`, 1.0 to 2.0 s door to door from this laptop; the response's `usage` field says 1 credit a search. After about 11 searches `GET /usage` still read 0 used of a 1,000 plan limit (no key limit), so either it lags or this key is not metered | VERIFIED | our calls 28 Nov (`server/routes/sources.mjs`, live run) |
| Tavily | `include_domains` also lets in subdomains even when given an exact host (`www.nhs.uk` let in NHS trust sites such as `www.nth.nhs.uk`; `www.mayoclinic.org` let in `newsnetwork.mayoclinic.org`), so the route checks the exact host itself | VERIFIED | our calls 28 Nov |
| Gradium | Key goes in `x-api-key`; `GET https://api.gradium.ai/api/usages/credits` returns remaining and allocated credits | VERIFIED | https://docs.gradium.ai/api-reference/endpoint/get-credits |
| ClickHouse | HTTP interface takes `SELECT 1` as the POST body with `X-ClickHouse-User` and `X-ClickHouse-Key` headers; HTTPS on port 8443 | VERIFIED | https://clickhouse.com/docs/interfaces/http |
| Aikido | REST token: `POST https://app.aikido.dev/api/oauth/token`, Basic auth with client id and secret, `grant_type=client_credentials`; `GET /api/public/v1/workspace` (scope `basics:read`) proves it | VERIFIED | https://apidocs.aikido.dev/reference/getaccesstoken, https://apidocs.aikido.dev/reference/getworkspaceinfo-1 |
| Aikido | The CI API has no token-only call; the check asks for scan 0, and the status code for a bad `X-AIK-API-SECRET` is undocumented | ASSERTED | https://help.aikido.dev/pr-and-release-gating/cli-for-pr-and-release-gating/aikido-ci-api; settle on the first real token |
| human-atlas | Bones and the heart are there in detail; there are no cruciate ligaments and no menisci (searched the names in `atlas.json`) | VERIFIED | `public/models/atlas.json` in human-atlas |
| Aikido | Free plan: 2 users, 10 repos, 10 AutoFixes/month; PR Security Review from Basic plan up | VERIFIED | https://www.aikido.dev/pricing |
| human-atlas | 2,234 meshes, 15 systems, 3,432 named concepts; code MIT | VERIFIED | https://github.com/ashemag/human-atlas |
| BodyParts3D | Anatomy data CC BY 4.0, attribution required | VERIFIED | https://github.com/ashemag/human-atlas |
| SPIDER | Lumbar spine MRI, 218 patients, CC BY 4.0, no login; `.mha` volumes, masks, and grades per disc level (herniation, bulging, narrowing, Pfirrmann) | VERIFIED | https://zenodo.org/records/10159290 |
| SPIDER | Disc and vertebra numbers count upward from the sacrum: disc 1 is the lowest (L5-S1 in a spine with five lumbar vertebrae) | VERIFIED on patient 4's mask, 2026-11-28 | https://zenodo.org/records/10159290 |
| KneeMRI (Rijeka) | 917 knee volumes with an ACL label (healthy, partial, ruptured); CC BY-NC-ND 4.0; Python pickle files | ASSERTED (read by a teammate's agent, not re-checked) | https://zenodo.org/records/14789903 |
| rsna-knee-2026-c9cu | Open knee MRI model, 12 exam-level scores; code and weights CC BY-NC 4.0; trained on RSNA research-only data; card says not for clinical use | ASSERTED (read on the model card by an agent, 2026-11-28) | https://huggingface.co/Volkopat/rsna-knee-2026-c9cu |
| TotalSpineSeg | Spine segmenter, LGPL-3.0 code; licence of its weights not stated | ASSERTED (read on the repository by an agent, 2026-11-28) | https://github.com/neuropoly/totalspineseg |
| Tailscale Funnel | A tailnet machine gets a public HTTPS address only once Funnel is allowed for the tailnet: on the Mac mini (Tailscale 1.98.2) `tailscale funnel --bg 8790` answered "Funnel is not enabled on your tailnet" with a link for the owner, and waited (D-046) | VERIFIED in a run, 2026-11-29 | mri/serve/README.md |
| Tailscale Funnel | Once allowed, the address is `https://<machine>.<tailnet>.ts.net` on port 443 with a certificate for that name; the first calls fail for about a minute while it is issued. Seen for `vitors-mac-mini.tailc1f4e6.ts.net`, called from another network | VERIFIED in a run, 2026-11-29 | mri/serve/README.md |
| Tailscale Funnel | The TLS connection ends on the machine itself, not at Tailscale | ASSERTED (from memory of the vendor's page, not re-read) | https://tailscale.com/kb/1223/funnel |
| PyTorch | torch 2.8.0 has no `avg_pool3d` on the Apple GPU; the spine segmenter sets `PYTORCH_ENABLE_MPS_FALLBACK=1` so that one step runs on the CPU | VERIFIED in a run, 2026-11-28 | mri/spine/spineseg.py |
| SpineNetV2 | Grades lumbar discs incl. herniation; "strictly for non-commercial research", weights included; tested and not used (D-027) | ASSERTED (read on the repository by an agent, 2026-11-28) | https://github.com/rwindsor1/SpineNet |

**Clash to resolve:** the rows about `api.f13.com` (`POST /v1/generations`, streaming, the `diagram` frame, `parentAssetId` edits) describe a different API from the one our hackathon key works on. Our key was issued for Espresso and every call we made went to Espresso. Build against the Espresso rows.

Further F13 detail: notes/F13.md. Aikido: notes/AIKIDO_*.md.
