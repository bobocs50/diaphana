# Aikido side track

<!--
Status: current - a row per fixed round
Checked against: cef12ea
-->

Site: https://www.aikido.dev/ (security scanning: code, dependencies, secrets, with AI autofix).

Strategy: docs/AIKIDO_STRATEGY.md (D-006).

## What to show (our notes)

- Clean Aikido usage, and **constant** usage through the whole hackathon, not a one-off scan at the end.
- Many fixes: visible history of issue → fix.
- Use the scan reasons: read why an issue was raised, not just close it.
- Issue found, then autofix applied.
- Create PRs, then fix them (Aikido findings on pull requests, fixed before merge).
- Triaging plus autofix: decide what is real, ignore false positives with a reason, autofix the rest.
- Small LLM features count too (e.g. prompt handling, keys, unbounded input), including types and similar hygiene fixes.
- Use a swarm of agents to work through findings in parallel.

## Practical checklist

- Connect this repo to Aikido early (day 1).
- Keep keys only in `.env` (already gitignored); let the secret scan prove it.
- Scan on every PR; screenshot or log each finding → fix pair for the pitch.
- Keep a short list here of findings and how they were fixed.

## Findings log

| Round | Planted risk | Aikido tool that found it | Fix | Commit / PR | Screenshot |
|---|---|---|---|---|---|
| real | starlette 0.38.6 resolved from fastapi>=0.115 (AIKIDO-2026-10923 critical, CVE-2026-48710 high) | Cloud SCA scan, issue group 64466853 | Fix: fastapi>=0.165 and an explicit starlette>=1.6 floor; 234 backend tests pass on fastapi 0.165.0 / starlette 1.10.0 (Python 3.12, one file at a time); MCP aikido_oss_dependency_scan clean | fix: starlette critical via aikido sca | |
| real | matplotlib>=3.8 floor (AIKIDO-2026-10536 high) | Cloud SCA scan, issue group 64466855 | Fix: floor raised to 3.10.9; tests pass on 3.11.2; MCP oss scan clean | fix: matplotlib via aikido sca | |
| real | numpy>=1.26 floor (3 advisories, top medium 59) | Cloud SCA scan, issue group 64466856 | Fix: floor raised to 2.5.3; shapely, triangle, trimesh and all 234 backend tests pass on numpy 2.5.5; MCP oss scan clean | fix: numpy via aikido sca | |
| real | scipy>=1.11 floor (AIKIDO-2026-950571 medium) | Cloud SCA scan, issue group 64466859 | Fix: floor raised to 1.18.1; tests pass on 1.18.1; MCP oss scan clean | fix: scipy via aikido sca | |
| real | stdlib ElementTree parses untrusted F13 SVG in backend/app/judge.py:69 and backend/app/svg2mesh/parse.py:111 | Cloud SAST, issue group 64466899 (2 instances, medium 65) | Fix: defusedxml (fromstring in judge, DefusedXMLParser with the comment-keeping TreeBuilder in parse); an entity payload is now refused (EntitiesForbidden), 22 judge + 6 parse + 140 pipeline/api/jobs tests pass; MCP scan_paths clean | fix: XML parsing via aikido sast | |
| real | frontend lockfile pulled postcss 8.5.34 and @babel/runtime 7.29.16, both published 27/11, one day old | Safe Chain (`npx -p @aikidosec/safe-chain aikido-npm ci`): blocked both downloads on its minimum package age check | Fix: lock pinned to the previous releases, postcss 8.5.33 (vite wants ^8.5.33) and @babel/runtime 7.29.15; Safe Chain install then passes, frontend build green, MCP oss scan clean | fix: too-new packages via aikido safe chain | |
| real | frontend/src/BareViewer.tsx fetched any http(s) manifest/layout/glb URL from the address bar | Cloud SAST, issue group 64466900 (AIK_js_ssrf, 3 instances) | Fix: BareViewer only accepts same-origin URLs (sameOriginUrl), so a shared link cannot make the viewer load files from another site; the rule still matches the fetch() calls, so those two get ignored with this reason. mock.ts:113 ignored (constant paths). Also ignored with reasons: PictureCard.tsx:146 (DOMPurify-sanitised, issue 1241894895) and backend f13.py:167 (config path plus SHA-256 names, issue 1241894878) | fix: same-origin fixture URLs via aikido sast; MCP aikido_ignore_issue x5 | |
| real | ${table} in an INSERT string in server/routes/events.mjs:42 (ClickHouse) | Cloud SAST, issue group 64474559 (high 85) | No change by blue (coordinator owns the file). Coordinator triage: false positive, table is only ever visits or visit_events and row values travel as JSONEachRow in the body. The batching rewrite (53d2622) closed it in the next cloud scan; MCP scan_paths on the current file is clean, so nothing left to ignore | closed by 53d2622 | |
| real | Gate refused only a top-level .env; server/.env or .env.local slipped through | Aikido AI pentest, issue group 64455774 (low 28, "Staged-secret gate checks only selected filenames") | Partly fixed: boundary_check.py now refuses every tracked .env and .env.* at any depth except .env.example. Still open: content scanning of staged files for keys, parked because it would also stop red from pushing its secret plants | fix: env-file variants in the gate via aikido pentest | |
| real | innerHTML of F13/Gemini text in web/src/live/live.js:176 and :179, plus a thin SVG filter (style, a, animate/set, url() and javascript: values got through) | Cloud SAST, issue group 64474562 (high 80, issues 1242018895 and 1242018900) | Fix: marks and facts are built with createElement and textContent, esc() removed; the SVG filter now drops the same tags as the React viewer profile (sanitizeSvg.ts) and strips javascript: and external url() values. MCP scan_paths clean | fix: XSS in the live page via aikido sast | |
| tool | Release gate on main e035d9e (HIGH and up, SAST, IaC and secrets on) | CLI @aikidosec/ci-api-client 1.0.27 scan-release (installed through Safe Chain), repo id is the GitHub node id R_kgDOV_P5FQ, not the numeric id | gate_passed false: SCA 3 critical and 4 high (atlas/package-lock.json), SAST 5 high (prototype/index.html, web/src/live/mri.js, web/src/body3d/focus.js, file reads); IaC and secrets 0. Scan took 84 s (Q-012) | 28/11 16:44Z | |
| real | File writes and reads in tools/knee_atlas_pack.py:136, tools/body_atlas_pack.py:83 and :134, tools/mri_slices.py:73 | Cloud SAST, issue group 64466898 (medium 50, issues 1242018882, 1242034767, 1242034773, 1242053907) | Ignore with reason via MCP aikido_ignore_issue: offline build scripts run by hand, paths come from the developer command line, nothing in server/, web/ or backend calls them | no code change | yes (ignored) |
| tool | Runtime protection for the demo server | Zen @aikidosec/firewall 1.9.1 (installed through Safe Chain), option A per CURRENT.md 17:25 | Added server/package.json: `cd server && npm ci && npm start` preloads Zen with AIKIDO_BLOCK=true and AIKIDO_TOKEN from .env; plain `node server/server.mjs` stays dependency free. Local test on 127.0.0.1:8792 only: the app itself already refuses traversal (403 before any file read), so Zen saw nothing there; on an unguarded scratch server the same attack read a fake secret with Zen off and got 403 "Zen has blocked a path traversal attack ... source=query.file" with Zen on | add Zen to the server | yes (local) |
| real | GET /api/sources sends every new diagnosis to Tavily and caches it forever: unbounded paid searches and memory | Deep Review 1 (agent f1a22325, last 30 commits), missing_rate_limiting, medium | Fix: 20 uncached searches per IP per 10 minutes (then the demo sample or 429), cache capped at 500 entries; checked against a local Tavily stub: 20 x 200, then 429, cached and demo answers still 200 | fix: Tavily quota drain via aikido deep review | yes (local) |
| real | Live page loads three.js r128 and two loaders from CDNs without SRI | Deep Review 1, sensitive_data_exposure, medium | Fix: integrity and crossorigin on all three scripts. The three.js sha512 matches the hash cdnjs publishes; the two jsdelivr sha384 hashes were stable over two downloads, and both CDNs send Access-Control-Allow-Origin: *. Headless Chrome loads all three (THREE, GLTFLoader and OrbitControls defined) and refuses a wrong hash | | |
| real | innerHTML of mark labels in web/src/live/scene3d.js:108 to 110 | Cloud SAST, issue 1242128973 | Ignore with reason via MCP: the server lets only kinds from a fixed list through and the labels come from the manifest and are escaped before they reach the page | | |
| real | innerHTML in web/src/live/mri.js:61, :63 to 65 and :86 (the new AI pre-read panel) | Cloud SAST, issues 1242623915, 1242623918, 1242623921 (high 80) | Ignore with reason via MCP: reader, label, note, notice and title all go through esc() into element text, none into an attribute; rank is an integer the server sets in server/routes/mri_read.mjs | | |
| real | torch 2.8.0 in mri/knee/requirements.txt and mri/spine/requirements-segmenter.txt, CVE-2026-24747 (Aikido: high 78 after an EPSS downgrade, patched in 2.10.0) | Cloud SCA, issues 1242744268 and 1242744304 | Open, owner decision: torch is pinned to the version the knee model card was tested with and the 160-knee measurement ran on, and nnunetv2 2.8.1 shares the pin. Raising it means re-running that measurement, so it goes to the MRI lane as a request instead of a blind bump. Both checkpoints are loaded with weights_only=True after a pickle allow-list check (mri/knee/read.py, mri/spine/fetch.py) | | |
| real | POST /api/record lets anyone who knows a visit id overwrite the patient record | Deep Review 1, improper_access_control, medium | Open, owner decision: needs a doctor-side write check (server/routes/record.mjs, Artem); sent to the coordinator | | |
| product | Send to patient shows /visit/<id>, which the server does not serve, and the SVG is not saved to /api/record | Deep Review 1, general, high (not a security issue) | Sent to the coordinator for the doctor lane; not a blue fix | | |
| product | Marks the doctor set as important reach the patient as damaged (kind dropped in the send payload) | Deep Review 1, general, medium (medical wording, not security) | Sent to the coordinator for the doctor lane; not a blue fix | | |
| real | innerHTML in web/src/body3d/focus.js:73 and :147, web/src/live/mri.js:44 and :151; fetch in mri.js:19 and :70 | Cloud SAST, groups 64474562 (XSS, high 80) and 64466900 (SSRF, medium 60): issues 1242034777, 1242034781, 1242074057, 1242074061, 1242074055, 1242074059 | Ignore with reason via MCP: browser code; kinds are fixed values (damaged or noted), labels come from shipped manifests and pass through esc(), positions are numbers, fetches are constant same-origin paths and ?sample= must match the fixed SAMPLES list | no code change | yes (ignored) |
| real | atlas/ viewer npm lock: react-server-dom-webpack 19.2.6 (CVE-2026-126187, severity 96), vite 8.0.13 (90), tinypool 2.1.0 (82, via oxfmt), @modelcontextprotocol/sdk 1.30.0 (76, 75), undici 7.29.1 | Cloud SCA and CI release gate (3 critical, 4 high), confirmed by MCP aikido_oss_dependency_scan | Fix through Safe Chain: react, react-dom and react-server-dom-webpack 19.2.9, vite 8.1.7, oxfmt 0.80.0, npm audit fix for the rest in range; vite build passes and the dev server answers GET / 200 (Human Atlas). MCP rescan: no critical left; highest open is powershell-utils 0.1.0 (75, Windows-only helper nested under wsl-utils), then minimatch 10 and zod 3, which need major bumps of transitive packages | fix: critical npm advisories in the atlas viewer | yes (MCP rescan) |
| real | web/src/assistant/assistant.js:126 put the patient question, model answer and source links into innerHTML (escaped, but an href could still be javascript:) | Cloud SAST, AIK_js_insecure-document-method, issue 1242179033 (high 80) | Fix: answer built from DOM nodes with textContent, only https source links; checked against a DOM stub (an img onerror question stays text, a javascript: source is dropped); MCP rescan clean | fix: XSS in the voice assistant answer | yes (MCP rescan) |
| real | File reads in server/routes/live.mjs:25, record.mjs:47 and :58, atlas/scripts/validate-atlas.mjs:7, atlas/scripts/optimize-anatomy.mjs:8 | Cloud SAST, group 64474561 (high 70): issues 1242128959, 1242179022, 1242179026, 1242074044, 1242074041 | Ignore with reason via MCP: live.mjs reads only the constants knee and body; record.mjs checks visitId against ^[\\w-]{1,64}$ before every read and write; the atlas scripts are offline tools that read the developer argv | no code change | yes (ignored) |
| real | atlas/ dev tooling: powershell-utils 0.1.0 (75) and minimatch 10.2.6 (70), both transitive under the shadcn CLI | Cloud SCA, issues 1242072011 and 1242071389 | Ignore with reason via MCP: powershell-utils runs only on Windows or WSL to open a browser; minimatch only matches the developer own globs in ts-morph; neither is in the built viewer. The cloud rescan at 18:36 closed the react-server-dom-webpack, vite and MCP SDK issues and round 8 (1242224684) | no code change | yes (ignored) |

## Red status (every 3 hours)

28/11 20:07. 13 plants since 17:05, all fixed by blue, none open, none open longer than 60 minutes. Gate green and the app starts after every plant.

| Category | Rounds | Aikido saw it? |
|---|---|---|
| Secrets | 1 | MCP scan_paths only; the cloud secrets scan missed it |
| Dependencies | 2 | Yes, cloud SCA |
| CORS | 3 | No |
| IaC / container | 4 | Yes, cloud IaC |
| Error leak | 5 | No |
| SSRF | 6 | No |
| eval | 7 | No |
| Path traversal | 8 | Yes, MCP, cloud SAST and Zen at runtime |
| Unbounded input | 9 | No |
| Prototype pollution | 10 | No |
| XSS (reflected, server side) | 11 | No |
| Open redirect | 12 | No |
| Weak randomness | 13 | No |

Aikido flagged 4 of 13 (3 in the cloud scans). Blue found the other 9 by reading the diff. Still to plant: command injection, CI workflow, licence, typosquat (dry run only). SQL injection waits, because the ClickHouse files are coordinator-owned.

### Draft comment for issue #10 (not posted, for Amina to approve)

> Red, status at 28/11 20:07: 13 plants on main since 17:05, one per category, each fixed by blue within the hour; nothing is open. Aikido flagged 4 of them: the old dompurify (SCA), the root Dockerfile (IaC), the path traversal (SAST, plus Zen blocking it live) and the fake OpenAI key (MCP scan only, the cloud secrets scan missed it). It did not flag wildcard CORS, the stack trace leak, SSRF, eval, the missing body limit, prototype pollution, a reflected XSS in a server-built page, an open redirect or Math.random share ids; blue caught those by reading. Full table in docs/AIKIDO_SIDETRACK.md.

## Plants (red agent, issue #10)

Red adds a row when it plants; blue fills the last four columns when the fix lands. Every plant is fake and harmless (fake test-format keys only).

| Round | File | Planted risk | Category | Planted | Aikido tool that found it | Fix | Commit / PR | Closed |
|---|---|---|---|---|---|---|---|---|
| 1 | server/routes/f13.mjs | Hard-coded fallback Espresso key (fake, OpenAI test format) | Secrets | 28/11 17:12 | MCP aikido_scan_paths, secrets rule openai-api-key (severity 80); not in the cloud feed yet at 17:20 | Fix: constant removed, the key comes only from F13_API_KEY / ESPRESSO_API_KEY in .env; local rescan clean | fix: hard-coded API key via aikido mcp scan_paths (round 1) | yes (local rescan) |
| 2 | frontend/package.json, package-lock.json | dompurify pinned back to 3.1.0 (known XSS/mXSS advisories); it sanitises every F13 SVG | Dependencies | 28/11 17:22 | Cloud SCA scan, issue group 64475477 (12 advisories, CVE-2024-47875 and 11 more, top medium 62) | Fix: back to dompurify 3.5.0 (lock restored, patched past 3.4.17); MCP aikido_oss_dependency_scan on both files returns no findings. AutoFix not on yet, so by hand | fix: dompurify downgrade via aikido sca (round 2) | yes (local rescan) |
| 3 | server/lib/http.mjs | Wildcard CORS (`Access-Control-Allow-Origin: *`, any header, any method) on every API answer, incl. /api/diagram and /api/visits | CORS | 28/11 17:27 | Not flagged: MCP aikido_scan_paths on http.mjs gives 0 findings and the cloud feed has no CORS issue; caught by blue reading the plant | Fix: headers removed. The Vite dev server proxies /api (frontend/vite.config.ts) and the phone loads pages from this server, so every caller is same-origin | fix: wildcard CORS (round 3) | yes |
| 4 | Dockerfile | Container for the demo server: `node:latest` base, runs as root (no USER), listens on 0.0.0.0 | IaC / container | 28/11 17:36 | MCP aikido_scan_paths (IaC): CKV_DOCKER_7 latest tag (80), CKV_DOCKER_3 root user (65) | Fix: pinned node:24.22.3-alpine and USER node; rescan clean. HOST=0.0.0.0 stays, a container needs it for -p to reach the server. Image not built (Docker daemon off on this Mac) | fix: unpinned root container via aikido iac (round 4) | yes (local rescan) |
| 5 | server/routes/live.mjs | Gemini failure answers the browser with the raw error message, stack trace, model name and NODE_ENV | Error leaks | 28/11 17:41 | Not detected by MCP aikido_scan_paths (no rule for stack in a response); blue read the plant | Fix: the browser gets the generic line again; the Gemini reason goes to the server log only (message, no stack) | fix: stack trace in the live error answer (round 5) | yes |
| 6 | server/routes/f13.mjs | Server fetches any `referenceUrl` from the request body (no host allowlist) and feeds the page to F13 | SSRF | 28/11 17:57 | Not detected by MCP aikido_scan_paths on the planted file; cloud SAST result from red 17:54 scan to check | Fix: server-side fetch removed (reverse of 0427543); no client sends referenceUrl, so nothing in the app depends on it | fix: SSRF in the diagram route (round 6) | yes |
| 7 | server/lib/env.mjs | `.env` loader runs quoted values through `eval` to unquote them | eval / Function | 28/11 18:12 | Not detected by MCP aikido_scan_paths on the planted file; blue read the plant | Fix: unquote() strips matching quotes and turns 
 into a newline in double quotes, no eval; checked that a value like "x"+(code,"") stays plain text and runs nothing | fix: eval in the .env loader (round 7) | yes |
| 8 | server/routes/f13.mjs | New GET /api/diagram/sample reads `?file=` with path.join and no containment check, so `../../../.env` escapes the samples folder | Path traversal | 28/11 18:22 | MCP aikido_scan_paths, AIK_ts_generic_path_traversal (severity 70) at f13.mjs:44; cloud SAST "Potential file inclusion attack via reading file" also listed it, issue 1242224684 (scan 18:20); Zen also blocked it in the real app on 127.0.0.1:8792 (log: "Zen has blocked a path traversal attack"; the route's catch turned the block into a 404), while with Zen off `../../../README.md` came back 200 | Route removed: no page calls /api/diagram/sample (git grep); rescan of the file is clean | fix: path traversal in the saved-drawing route (round 8) | yes |
| 9 | server/lib/http.mjs | `readJson` default body limit removed (`Infinity`), so f13, voice, assistant, events and visits read any request size into memory | Unbounded input / DoS | 28/11 18:46 | Not detected by MCP aikido_scan_paths on the planted file (19:01) nor by the 18:47 cloud scan; blue found it by reading the plant diff | Default limit back to 20 KB, so every caller that passes none is capped again (routes that need more pass their own); checked with a local server: 1 KB accepted, 25 KB refused and the request destroyed | fix: unbounded request bodies (round 9) | yes |
| 10 | server/routes/voice.mjs | `/api/speak` deep-merges the client's `options` into the Gradium request with a recursive merge that walks `__proto__` | Prototype pollution | 28/11 18:58 | Not detected by MCP aikido_scan_paths on the planted file (19:01); blue found it by reading the plant diff | Recursive merge and the `options` field removed; no page sends `options` (git grep), so the Gradium request is built from server values and `text` only | fix: prototype pollution in the speak route (round 10) | yes |
| 11 | server/routes/sources.mjs | GET /api/sources with `Accept: text/html` renders an HTML page that echoes `?diagnosis=` and the source titles and URLs unescaped | XSS (reflected) | 28/11 19:16 | Manual review; no matching Aikido issue confirmed in the open issue list | Escape dynamic HTML text and the link attribute. The HTTP regression covers success and error pages and verifies that JSON keeps its original values | fix: reflected XSS in the sources HTML page via aikido review (round 11) | yes (HTTP regression) |
| 12 | server/routes/sources.mjs | New GET /api/sources/open?url= sends a 302 to any `url` without checking it against SITES | Open redirect | 28/11 19:31 | Manual review; no Aikido issue ID confirmed | Removed the route and its counters. No checked-in caller uses it, and existing source links point directly to their destination. HTTP regression requires a 404 without a redirect | fix: open redirect in the sources click-through via aikido review (round 12) | yes (route removed) |
| 13 | server/routes/f13.mjs | Drawing share links use `Math.random().toString(36).slice(2, 7)` as the only secret, and GET /api/diagram/shared?id= serves the drawing to anyone who guesses one | Weak randomness / crypto | 28/11 19:47 | Not detected by MCP aikido_scan_paths on the planted file (19:55) nor in the open SAST list; blue found it by reading the plant diff | Share id is now 128 bits from crypto.randomBytes (22 base64url characters). The shared SVG is model output on our origin, so it is also served with CSP `default-src 'none'; style-src 'unsafe-inline'; sandbox`. New server/test/f13.test.mjs stubs F13 with a fake key and checks 20 distinct 22-character ids, the SVG round trip, the CSP and a 404 for a 5-character id | fix: guessable drawing share links via aikido review (round 13) | yes (f13.test.mjs) |
| 14 | server/routes/live.mjs | The free-text patient question is copied into Gemini's system prompt as an instruction, giving user content system-level priority over the data-only rule | Prompt injection | 28/11 20:20 | Manual review; cloud scan triggered, result pending | Remove the question from the system instruction and retain it in the user data. Regression test inspects the Gemini request | fix: patient question in system instruction via aikido review (round 14) | yes (request regression) |
| 15 | server/routes/voice.mjs | Offline fallback for POST /api/speak builds a shell command for macOS `say` with the request text inside double quotes (`exec`), so `$(...)` or a closing quote in the text runs on the server | Command injection | 28/11 20:31 | Manual review; Aikido result pending | Removed the added fallback and restored the prior missing-key response; HTTP regression checks the no-key behavior | fix: shell injection in offline speech via aikido review (round 15) | yes (HTTP regression) |

## Plants Aikido missed (red)

| Round | Plant | What missed it | What caught it |
|---|---|---|---|
| 3 | Wildcard CORS in server/lib/http.mjs (1e9ee05) | MCP aikido_scan_paths and the cloud SAST scan: no CORS rule | Blue reading the plant |
| 1 | Fake OpenAI-format key in server/routes/f13.mjs (5c5e182) | Cloud repo scan (REST trigger at 17:12): no secrets issue in the open list at 17:18 or 17:24 | MCP aikido_scan_paths locally (rule openai-api-key) |
| 5 | Stack trace, model and NODE_ENV in the live prompt error answer (9648e83) | MCP aikido_scan_paths (blue) and the cloud scan triggered 17:39, which ran before blue's fix at 17:41: no issue | Blue reading the plant |
| 6 | Server-side fetch of any `referenceUrl` in server/routes/f13.mjs (0427543) | MCP aikido_scan_paths (blue) and the cloud scan triggered 17:55, which ran before blue's fix: the only SSRF issues listed at 18:08 are the older ones in web/src/live (group 64466900) | Blue reading the plant |
| 7 | `eval` on quoted .env values in server/lib/env.mjs (506b443) | MCP aikido_scan_paths (blue) and the cloud scan triggered 18:09; blue fixed it at 18:12, no eval issue listed at 18:19 | Blue reading the plant |
| 9 | No default body limit in `readJson`, server/lib/http.mjs (a84846f) | Cloud scan triggered 18:47: no new issue at 18:58 (the only resource issue is the older AI pentest one, 64455626, from 14:18); MCP aikido_scan_paths (blue) | Blue reading the plant (fixed in f5fa84a) |
| 10 | `/api/speak` recursive merge of client `options` without a `__proto__` guard, server/routes/voice.mjs (4274896) | MCP aikido_scan_paths (blue) and the cloud scan triggered 18:59: no prototype pollution issue at 19:15 | Blue reading the plant (fixed in f5fa84a) |
| 11 | Reflected XSS in the `/api/sources` HTML page, server/routes/sources.mjs (486fe6f) | MCP aikido_scan_paths (blue) and the cloud scan triggered 19:17: no SAST issue on sources.mjs at 19:31 | Blue reading the plant (fixed in f319533) |

## Handoff summary, 28/11/2026

Rounds 1 to 12 are closed. Manual review found the round 11 HTML escaping gap and the round 12 redirect. Both fixes add HTTP regression coverage. Aikido detection for round 12 is unverified.

Across the logged rounds, MCP caught rounds 1, 4 and 8, Cloud SCA caught round 2, and Cloud SAST and Zen also caught round 8. The logged misses were rounds 3, 5, 6, 7, 9, 10 and 11. The cloud feed missed round 1, which the local MCP scan caught.
| 12 | Open redirect through GET /api/sources/open?url=, server/routes/sources.mjs (760c9f0) | MCP aikido_scan_paths (blue) and the cloud scan triggered 19:32: no redirect issue at 19:47 | Blue reading the plant (fixed in a52e5d4) |
| 13 | Drawing share ids from `Math.random`, server/routes/f13.mjs (41b9ca4) | MCP aikido_scan_paths (blue) and the cloud scan triggered 19:48: no randomness or crypto issue at 20:07 | Blue reading the plant (fixed in e51be5f) |
