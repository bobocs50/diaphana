# Aikido strategy: the fewest open findings (D-041)

**Changed on 2026-11-29 (D-041). This section is the current word; everything from "The loop" down is the earlier plant, find, fix plan (D-006), kept as the record of what we did until 28 Nov 23:29.**

Aikido's own rule for this edition: the team with the fewest remaining security vulnerabilities wins, shown by screenshots of the final scan and checked on site in the workspace. So:

1. No planting. The red agent is stopped.
2. Close the real open findings: fix in code where the fix is small, otherwise ignore with a short reason a reviewer accepts.
3. Name an Aikido tool in a commit subject only when that tool detected the issue.
4. Keep the open count per category current in AIKIDO_SIDETRACK.md.
5. Proposed: code freeze at 11:30 on 29 Nov, then a full rescan of the latest commit and the screenshots with the repository name visible.
6. A person asks Aikido how findings are counted, whether ignores and pentest findings count, and how a tie at zero is broken (Q-006, Q-008).

The 22 planted rounds stay in the log as a table of what each tool caught and missed. That is the story for a tie, not the main case.

## The earlier plan: plant, find, fix (D-006), until 28 Nov

<!--
Status: current - changes when the loop changes
Checked against: cef12ea
-->

The winning point is not having the most secure repo. It is showing **many fixes, made with many Aikido tools, over the whole weekend**. So a "red" agent plants realistic security risks, Aikido finds them, and a "blue" agent fixes them with Aikido's own tools. Every round is a commit and a push, so the history tells the story.

## The loop (one round, ~20-40 min)

1. **Plant** (red agent): one small, realistic risk in a commit of its own, subject `plant: <risk> (aikido round N)`. Push.
2. **Find**: wait for the Aikido scan (or trigger a rescan / run the CLI or IDE plugin). Screenshot the finding.
3. **Triage**: read Aikido's reason, use AutoTriage / reachability, decide: fix, AutoFix, or ignore with a written reason.
4. **Fix** (blue agent): prefer Aikido AutoFix (PR), else a manual fix citing the Aikido issue. Subject `fix: <risk> via aikido <tool> (round N)`. Push.
5. **Log** the row in docs/AIKIDO_SIDETRACK.md: round, planted risk, Aikido tool that found it, how it was fixed, commit/PR link, screenshot.

## Tool rotation: use a different Aikido tool each round

| Round | Plant | Aikido tool that should catch it | Fix path |
|---|---|---|---|
| 1 | Fake API key hard-coded in server code (test-format, never a real key) | Secrets scanning | Move to `.env`, rotate note |
| 2 | Outdated dependency with a known CVE | Dependency scan (SCA) + reachability | AutoFix PR bumps version |
| 3 | Patient code check via string-built SQL / ClickHouse query | SAST | AutoFix or parameterised query |
| 4 | F13 SVG injected with `innerHTML`, no sanitising | SAST (XSS) | DOMPurify on SVG |
| 5 | Dockerfile running as root, `latest` tag | IaC / container scan | Non-root user, pinned image |
| 6 | Open CORS + no rate limit on `/api/diagram` (LLM cost abuse) | Zen in the Node API + DAST / surface scan | Rate limit, CORS allowlist, token cap |
| 7 | Package with an unknown licence | Licence scan | Swap or document |
| 8 | Typosquat-style dependency name (dry run, not installed) | Malware monitoring | Remove |
| 9 | Free-text patient question passed straight into the LLM prompt | Ask Aikido / review + our own zod checks (no dedicated prompt-injection rule; ASSERTED) | Input schema, length cap, system prompt boundary |
| 10 | Missing types / `any` on API input | IDE plugin / CLI pre-commit | zod + TypeScript strict |

Also show at least once: IDE plugin flagging before commit, CLI in a local pre-push, ignoring a false positive *with a reason*, and a rescan showing the issue closed.

## Scale: 100+ fixes in 24h, stretch 200+ (D-011)

~10 batches of ~10 findings, one batch every ~2h, for 100. For 200+, batches of ~20 with a second red agent and four blue agents, only if the rescan time measured after the connect allows it. A red agent plants a batch (one commit per plant), Aikido scans, two or three blue agents fix in parallel (one commit per fix, citing the Aikido finding), a logger adds the rows.

| Source | Target | Note |
|---|---|---|
| Dependency CVEs (SCA) | 30–40 | Pin older versions; each bump is a fix |
| SAST (injection, XSS, traversal, weak crypto, eval, redirects) | 25–30 | Spread over server, tools, frontend |
| Secrets (fake test-format keys) | 10 | One per file type |
| IaC / container / workflow | 10 | Dockerfile, compose, GitHub workflow permissions |
| Zen runtime blocks | 10 | Blocked attack + hardening fix |
| Hygiene (types, zod, limits, CORS, rate limit) | 10–15 | Real app hardening, not plants |

How agents reach Aikido, in order of preference:
1. **Aikido MCP in Claude Code** (`/plugin install aikido@claude-plugins-official`, `/aikido:setup`): agents scan their own code and fix inline.
2. **CLI** `@aikidosec/ci-api-client` with `AIKIDO_CI_TOKEN`: trigger scans and gate on results. Whether it lists individual issues is unverified (Q-012).
3. **Dashboard** (human): triage, ignore with reason, AutoFix PRs (~10 on free plan), screenshots, the Trends chart for the pitch.

Rescan timing per push is unverified (Q-012); measure it after the connect and size batches to it.
Pitch honestly: say which findings were planted and which were real hardening.

## Rules

- Planted risks are realistic but harmless: fake keys only, nothing deployed while a plant is open, never real patient data.
- One risk per round, one commit to plant, one to fix. Many small pushes (D-007).
- A swarm runs it: one red agent, one or two blue agents, one logger. Red and blue never touch the same file at the same time.
- Free plan has 10 AutoFixes/month: spend them on rounds where AutoFix is the story (notes/AIKIDO_BODY_EXPLAINED.md).
- Pitch line: "N risks found and fixed over 30 hours with M different Aikido tools."
