# How to win the Aikido side track: short report

<!--
Status: current - the plan; mixed, each section says VERIFIED or inference
Checked against: 2026-11-27
-->

Details: AIKIDO_FEATURES.md, SECURITY_PLAYBOOK.md, AIKIDO_COMPANY.md, AIKIDO_CHALLENGES.md, AIKIDO_PRODUCT.md

## From the team board (docs/JUDGING.md, docs/SIDETRACKS.md)
- Aikido side prize this edition: **€1,000**, "most secure build".
- Rules: submit by **Sun 14:00**; **public repo with README** (bobocs50/bigberlin is private now, so make it public before submitting); 2-min demo video; at least 4 partner technologies.
- Aikido judging criteria: **still not found** in any session (Q-006).

## VERIFIED on LinkedIn (see VERIFIED_WINS.md)
- **Event date:** Big Berlin Hack is **Nov 28–29, 2026** (Aikido post).
- **Previous Big Berlin Hack:** the side track was named "the most secure build". It was won by a Reonic solar-planner team (Yahor Dziomin, Eduardo Pane): **€1,000**, among 158 teams.
- **Munich:** Tradio was named "Most Secure Build … certified by Aikido Security".
- **London:** "most secure codebase — **zero issues!**"
- **Copenhagen:** DataSnipper "used Aikido throughout their development cycle and presented the most secure solution out of 27 teams" (Mark De Winne, Aikido).
- **Metric winners cite:** "zero issues". A "100%" or score screenshot was NOT FOUND.
- **Still unknown:** this edition's challenge text, criteria and prize. The dashboard needs a login.

## Previous Big Berlin winner: Tectum (see TECTUM_WINNER.md)
- **Proof submitted:** Aikido Security Audit report screenshots.
  - Benchmark **Top 5%** (cloud score N/A).
  - **0 open issues in all 14 categories.**
  - OWASP Top 10: **7/10** (gaps: A04 Insecure Design, A06 Outdated Components, A09 Logging & Monitoring).
- **Their Aikido work in git:** about 15 min on Sunday, ~2h before the deadline. It was a dependency bump plus 2 SSRF/URL-validation fixes (one in their Tavily scraper).
- **Target to beat:** a better benchmark than Top 5%, a real cloud score, OWASP 10/10, 0 issues. How Aikido decides A04/A06/A09 is compliant is unknown — check in the app.

## What has won before
- **Copenhagen (Microsoft hackathon, 27 teams):** DataSnipper won by "using Aikido in their development cycle throughout the hackathon" and presenting "the most secure solution". The project helped finance teams review suspicious invoices, a domain where trust matters. *(Source: LinkedIn search snippets only.)*
- **Tectonic, Belgium:** one team's README gives security as 10% of the score: "Aikido AI Code Audit, before/after screenshots". Teams imported Aikido findings as GitHub issues labelled by severity and dismissed false positives explicitly. *(Source: a team repo, not the official rules.)*
- **Your friend:** started very early, planted mistakes, let Aikido fix everything, finished at 100%.

## What Aikido cares about (pitch to this)
Their slogan is "No Bullshit Security". Their goal is "autonomous, self-securing software" (Aikido Infinite, Feb 2026).
They focus on safe AI-written code ("vibe coding") and on supply-chain attacks (Safe Chain, Endpoint). Aikido is also built into Lovable.

## Game plan
**Hour 0 (about 30 min):**
- Connect the repo to Aikido and turn on every scanner. Turn on blocking for pull requests with new critical findings.
- Install Safe Chain (`npm`/`pip` malware blocker).
- Add the Aikido plugin to Claude Code: `/plugin install aikido@claude-plugins-official`, then `/aikido:setup`. Avoid the npm package `aikido-mcp`; it's an unrelated Cardano tool.
- Install Zen in the backend (Express is the easiest; FastAPI works too).
- Take a baseline screenshot.

**Day 1 morning:**
- Ask the Aikido team what they judge on.
- Ask for a trial of AutoFix and the AI pentest (Attack/Infinite). The free plan only gives 10 AutoFixes a month and no pentest credits.

**All weekend: the loop**
1. Plant a batch of mistakes through a pull request: fake keys (test them with gitleaks first), outdated vulnerable dependencies, SQL injection, IDOR, broken auth, a Dockerfile running as root.
2. Aikido flags them and blocks the pull request.
3. Fix them with AutoFix or by hand, rescan by hand, get back to 100%.
4. Log each cycle (found, severity, time to fix, fixed by) and screenshot it.
5. Turn findings into GitHub issues labelled by severity. Dismiss false positives with a written reason.

**Deploy early:** turn on the deployed-site scan and the cloud scan, then harden until you get:

| Check | Target |
|---|---|
| securityheaders.com, Mozilla Observatory, SSL Labs | A+ |
| OWASP ZAP scan | 0 high, 0 medium |
| Trivy (distroless image) | 0 critical, 0 high |
| gitleaks | 0 leaks |
| OpenSSF Scorecard | 7+ out of 10 |

**AI app:** defend against prompt injection, limit what the model can do (tool allowlist), validate its output, and cap spending. Zen's AI monitoring shows model calls and token use, but it doesn't block prompt injection.

**Last 3h:** freeze dependencies, run every scan, rotate any key that ever touched git, build the slide.

## Pitch (30–40 s of security)
1. One headline number: "143 found → 143 fixed, 0 critical, A+ everywhere, Aikido from minute one."
2. Burn-down chart of open issues by severity over the 36 hours.
3. **Live:** the same curl attack works with Zen's blocking off and is blocked with it on, then the event shows in the Zen dashboard.
4. A clip of a pull request blocked by Aikido, then AutoFix turning it green.
5. Coverage across every stage: install (Safe Chain) → code (Claude Code plugin) → pull request (AutoFix) → runtime (Zen) → pentest.
6. Say the mistakes were deliberate tests ("we red-teamed ourselves") and name the risks you haven't fixed yet. Judges value the honesty.
