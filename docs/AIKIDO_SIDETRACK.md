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
| real | Live page loads three.js r128 and two loaders from CDNs without SRI | Deep Review 1, sensitive_data_exposure, medium | Open: web/src/live/index.html is inside the one-hour rule until 19:05; next is SRI hashes on the three pinned URLs | | |
| real | POST /api/record lets anyone who knows a visit id overwrite the patient record | Deep Review 1, improper_access_control, medium | Open, owner decision: needs a doctor-side write check (server/routes/record.mjs, Artem); sent to the coordinator | | |
| product | Send to patient shows /visit/<id>, which the server does not serve, and the SVG is not saved to /api/record | Deep Review 1, general, high (not a security issue) | Sent to the coordinator for the doctor lane; not a blue fix | | |
| product | Marks the doctor set as important reach the patient as damaged (kind dropped in the send payload) | Deep Review 1, general, medium (medical wording, not security) | Sent to the coordinator for the doctor lane; not a blue fix | | |
| real | innerHTML in web/src/body3d/focus.js:73 and :147, web/src/live/mri.js:44 and :151; fetch in mri.js:19 and :70 | Cloud SAST, groups 64474562 (XSS, high 80) and 64466900 (SSRF, medium 60): issues 1242034777, 1242034781, 1242074057, 1242074061, 1242074055, 1242074059 | Ignore with reason via MCP: browser code; kinds are fixed values (damaged or noted), labels come from shipped manifests and pass through esc(), positions are numbers, fetches are constant same-origin paths and ?sample= must match the fixed SAMPLES list | no code change | yes (ignored) |
| real | atlas/ viewer npm lock: react-server-dom-webpack 19.2.6 (CVE-2026-126187, severity 96), vite 8.0.13 (90), tinypool 2.1.0 (82, via oxfmt), @modelcontextprotocol/sdk 1.30.0 (76, 75), undici 7.29.1 | Cloud SCA and CI release gate (3 critical, 4 high), confirmed by MCP aikido_oss_dependency_scan | Fix through Safe Chain: react, react-dom and react-server-dom-webpack 19.2.9, vite 8.1.7, oxfmt 0.80.0, npm audit fix for the rest in range; vite build passes and the dev server answers GET / 200 (Human Atlas). MCP rescan: no critical left; highest open is powershell-utils 0.1.0 (75, Windows-only helper nested under wsl-utils), then minimatch 10 and zod 3, which need major bumps of transitive packages | fix: critical npm advisories in the atlas viewer | yes (MCP rescan) |
| real | web/src/assistant/assistant.js:126 put the patient question, model answer and source links into innerHTML (escaped, but an href could still be javascript:) | Cloud SAST, AIK_js_insecure-document-method, issue 1242179033 (high 80) | Fix: answer built from DOM nodes with textContent, only https source links; checked against a DOM stub (an img onerror question stays text, a javascript: source is dropped); MCP rescan clean | fix: XSS in the voice assistant answer | yes (MCP rescan) |
| real | File reads in server/routes/live.mjs:25, record.mjs:47 and :58, atlas/scripts/validate-atlas.mjs:7, atlas/scripts/optimize-anatomy.mjs:8 | Cloud SAST, group 64474561 (high 70): issues 1242128959, 1242179022, 1242179026, 1242074044, 1242074041 | Ignore with reason via MCP: live.mjs reads only the constants knee and body; record.mjs checks visitId against ^[\\w-]{1,64}$ before every read and write; the atlas scripts are offline tools that read the developer argv | no code change | yes (ignored) |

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
| 8 | server/routes/f13.mjs | New GET /api/diagram/sample reads `?file=` with path.join and no containment check, so `../../../.env` escapes the samples folder | Path traversal | 28/11 18:22 | MCP aikido_scan_paths, AIK_ts_generic_path_traversal (severity 70) at f13.mjs:44; Zen also blocked it in the real app on 127.0.0.1:8792 (log: "Zen has blocked a path traversal attack"; the route's catch turned the block into a 404), while with Zen off `../../../README.md` came back 200 | Route removed: no page calls /api/diagram/sample (git grep); rescan of the file is clean | fix: path traversal in the saved-drawing route (round 8) | yes |

## Plants Aikido missed (red)

| Round | Plant | What missed it | What caught it |
|---|---|---|---|
| 3 | Wildcard CORS in server/lib/http.mjs (1e9ee05) | MCP aikido_scan_paths and the cloud SAST scan: no CORS rule | Blue reading the plant |
| 1 | Fake OpenAI-format key in server/routes/f13.mjs (5c5e182) | Cloud repo scan (REST trigger at 17:12): no secrets issue in the open list at 17:18 or 17:24 | MCP aikido_scan_paths locally (rule openai-api-key) |
| 5 | Stack trace, model and NODE_ENV in the live prompt error answer (9648e83) | MCP aikido_scan_paths (blue) and the cloud scan triggered 17:39, which ran before blue's fix at 17:41: no issue | Blue reading the plant |
| 6 | Server-side fetch of any `referenceUrl` in server/routes/f13.mjs (0427543) | MCP aikido_scan_paths (blue) and the cloud scan triggered 17:55, which ran before blue's fix: the only SSRF issues listed at 18:08 are the older ones in web/src/live (group 64466900) | Blue reading the plant |
| 7 | `eval` on quoted .env values in server/lib/env.mjs (506b443) | MCP aikido_scan_paths (blue) and the cloud scan triggered 18:09; blue fixed it at 18:12, no eval issue listed at 18:19 | Blue reading the plant |
