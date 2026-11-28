# Aikido plan for body-explained (Big Berlin Hack, Nov 28-29 2026)

<!--
Status: current - plan. Facts tagged VERIFIED (read on source 2026-11-28) or ASSERTED.
Builds on: AIKIDO_PLAN.md, AIKIDO_PRODUCT.md, AIKIDO_FEATURES.md, AIKIDO_CHALLENGES.md, SECURITY_PLAYBOOK.md (not repeated here)
-->

## User's own notes (verbatim)
> clean aikido usage, constant usage, a lot of fixes, uses of reasons, issue then autofix, create PRs then fixes, triaging autofix, some small feature with llm can be unlimited, types etc. use a swarm of agents

## Stack in scope
- Frontend: React + Three.js (body viewer). npm deps → SCA, SAST (XSS/`dangerouslySetInnerHTML`, `innerHTML` in SVG injection).
- API: small Node server calling the LLM and the F13 SVG model. Risks: prompt injection, SSRF to model URLs, unbounded token spend, SVG output rendered in the DOM (stored XSS through `<script>`/`onload` in SVG), secrets in env.

## New facts gathered this pass
| Fact | Tag | Source |
|---|---|---|
| Free Developer plan: 2 users, 10 repos, 10 AutoFixes/month, rescans every 3 days, IDE plugins included | VERIFIED | https://www.aikido.dev/pricing |
| "PR Security Review" (PR gating) listed only from the Basic plan up, not on the free plan | VERIFIED (pricing page text; older notes said gating is free, so check in the dashboard) | https://www.aikido.dev/pricing |
| Reachability is listed under the free plan's SCA; AutoTriage isn't listed for free | VERIFIED | https://www.aikido.dev/pricing |
| SAST AutoTriage: reachability engine runs first, then an LLM checks whether exploitability can be ruled out (sanitisation, hardcoded host) | VERIFIED (snippet) | https://help.aikido.dev/code-scanning/scanning-practices/sast-autotriage , https://www.aikido.dev/blog/autotriage-and-the-swiss-cheese-model-of-security-noise-reduction |
| "Ask Aikido" chat can ignore an issue with an AI-written reason, or help decide fix / snooze / ignore | VERIFIED (snippet) | https://help.aikido.dev/ai-and-dev-tools/ask-aikido-contextual-ai-chat |
| Aikido research: prompt injection against AI agents running in GitHub Actions (so any agent-in-CI we use is a selling point *if* hardened) | VERIFIED (press) | https://cyberscoop.com/ai-coding-tools-can-be-turned-against-you-aikido-github-prompt-injection/ |
| Dedicated LLM-specific SAST rules (prompt-injection taint to LLM call) in Aikido | ASSERTED, not found. Zen monitors AI SDK usage but does not block prompt injection (see AIKIDO_FEATURES.md) | - |
| AutoFix PR flow, CLI `@aikidosec/ci-api-client`, Claude Code plugin, Safe Chain | see AIKIDO_PRODUCT.md / AIKIDO_FEATURES.md | - |

## Mapping the user's notes to actions
1. **Clean, constant usage.** Connect the GitHub repo in hour 0 (GitHub App, select only this repo). Turn on every scanner, IDE plugin and the Claude Code plugin (`/aikido:setup`). Rescan by hand after every merge, because the free plan only rescans every 3 days. Keep a `docs/AIKIDO_SIDETRACK.md` row (per AGENTS.md) per cycle: time, finding, severity, fix route, PR link.
2. **Issue, then AutoFix, then PR.** For each finding, click AutoFix in the issue view so Aikido opens the PR. Review it, let CI run, merge, rescan. The free plan gives 10 AutoFixes a month, so spend them on the highest-severity findings and ask the Aikido booth for a trial (ASSERTED that they hand them out). Fix the rest through agent-made PRs that quote the Aikido issue ID.
3. **Triaging AutoFix.** Do not merge an AutoFix PR blindly. Record its confidence (High/Medium/Low), and close Low-confidence ones with a comment explaining why. Judges see that the output was triaged, not rubber-stamped.
4. **Reasons.** Never ignore a finding silently. Every ignore or snooze gets a written reason, for example "devDependency only, not shipped in the bundle", "unreachable: function not imported" (backed by reachability) or "SVG sanitised by DOMPurify at L42". Also screenshot Aikido's own auto-ignored items with their reasons.
5. **PR gating.** Turn on PR checks in the dashboard if the plan allows. Otherwise use the CLI gate in GitHub Actions (`aikido-api-client scan-release ... --fail-on-sast-scan --fail-on-secrets-scan`), as in AIKIDO_PRODUCT.md. Get one red PR then green PR recorded on video.
6. **A small LLM feature that can't run unbounded.** "Explain this body part" calls the LLM. Hardening, each piece also a PR that Aikido rescans:
   - zod-validate the input (body-part id from an enum, question ≤ 300 chars), cap `max_tokens`, put a per-IP rate limit and a daily budget on it, and set a request timeout.
   - Treat the system prompt as untrusted-input aware: user text goes in a delimited block and the model gets no tools.
   - Validate the output: strip HTML from text, and pass F13 SVG through DOMPurify (SVG profile) before it is rendered. Do not use `dangerouslySetInnerHTML` without sanitising first.
   - Allowlist the outbound hosts for the LLM and F13 (no URL from the client), which closes off SSRF.
   - Zen in the Node API with `AIKIDO_BLOCK=true`. Its AI panel shows model and token usage, which proves the spending cap works.
7. **Types.** Use TypeScript `strict` on both the frontend and the API, with shared zod schemas for API contracts. This cuts down injection-shaped SAST findings and is easy to mention in the pitch.
8. **Swarm of agents.** One agent per lane, each in its own worktree and branch, opening small PRs that Aikido scans one at a time:
   - A, SCA: bump dependencies to the fixed versions Aikido names, plus Safe Chain in CI.
   - B, SAST/XSS: the React/Three.js/SVG rendering paths.
   - C, the API: zod, rate limiting, timeouts, the host allowlist, Zen.
   - D, secrets and config: gitleaks, `.env.example`, security headers and CSP on the deploy.
   - E, triage clerk: writes the ignore reasons, keeps docs/AIKIDO_SIDETRACK.md, takes screenshots.
   - Rule: an agent may only start from an Aikido issue ID and must link it in the PR body. That keeps the "issue → fix → PR" trail clean.

## Timeline (condensed; full loop in AIKIDO_PLAN.md)
- H0: connect the repo, take a baseline screenshot, add the plugin, Zen and Safe Chain.
- H1-H30: start the swarm. Every PR gets a gated scan, an AutoFix or agent fix, triage, a rescan, and a log entry.
- H30-H34: freeze, then a final scan. Aim for 0 open issues, ignored ones having reasons, and a better OWASP than the Tectum 7/10.
- Pitch: burn-down chart, a red-to-green PR clip, a Zen blocked-attack demo, and a table of ignore reasons.

## Open (ASSERTED / to check on site)
- This edition's Aikido judging criteria.
- Whether the booth gives out free trial AutoFix or Pro access.
- Whether PR gating is available on the free plan (the pricing page and the help docs disagree).
- CLASH with D-004 (push straight to main, no CI): this plan's AutoFix PRs and the GitHub Actions gate need PRs and CI. Either the team amends D-004 for Aikido PRs, or we use dashboard PR checks plus AutoFix PRs only. Decision needed; park as a Q- entry.
