# Aikido side track: how to win when everyone has the same plan

## The baseline plan (what your friend did)
1. Connect the repo to Aikido in the first hour.
2. Commit insecure code, let Aikido flag it, then fix it with AutoFix or by hand.
3. Finish at 0 open issues / 100% score, and show the numbers.

**Problem:** many teams will copy this plan. "0 issues" won't stand out, because any team that finishes at zero ties with you.
Judges also notice planted bugs. A repo with 40 hard-coded secrets in commit #2 looks like gaming the score.
Present it honestly, as a stress test of the workflow ("we red-teamed our own code"), not as accidental bugs.

## How to stand out
### 1. Use every scanner, not just SAST
Turn on everything Aikido offers and show each one green:
SAST, SCA (dependencies), secrets, IaC (Dockerfile/Terraform), container image scan, license, malware,
DAST/surface monitoring on the deployed URL, cloud posture (if you deploy to AWS/GCP), **Zen in-app firewall** running in production.
Most teams only show the repo scan. Covering every layer (code → deps → container → cloud → runtime) is the strongest differentiator.

### 2. Make security part of the build process
- GitHub Action / CI gate: PRs fail on new high or critical findings. Show a PR that was blocked.
- Pre-commit secrets hook + IDE plugin.
- Branch protection, so the 100% score is enforced and stays that way.
- Show the timeline: issues over time, mean time to fix, % fixed by AutoFix.

### 3. Run Zen in production
Run Zen in the deployed app and fire real attacks (SQLi, SSRF, path traversal, prompt injection against your LLM endpoint) live on stage, and show Zen blocking them.
A live blocked attack on stage is more memorable than any score on a slide.

### 4. Secure the AI parts too
Everyone ships an LLM app. Cover prompt injection, tool-call allowlists, output sanitizing, rate limits, and secrets kept out of prompts.
Use Tavily search results as untrusted input and show they are sanitized.

### 5. Have numbers ready for the pitch (track these all weekend)
| Metric | Example |
|---|---|
| Issues found / fixed | 87 / 87 |
| AutoFix PRs merged | 23 |
| Median time-to-fix | 6 min |
| Scanners enabled | 9/9 |
| Attacks blocked by Zen live | 412 |
| Deps with known CVEs | 0 |
| Secrets in git history | 0 (history rewritten + rotated) |
Take screenshots every few hours so you can show progress over time.

### 6. Make the product itself about security (optional, strongest)
If your main-track product is security-related (e.g. an agent that uses Tavily to research CVEs/advisories and opens fix PRs, checked by Aikido), the side track fits naturally instead of looking added on.

## Timeline
- **H0–1:** repo, Aikido connected, all scanners on, CI gate, Zen installed.
- **H1–N:** build; triage every finding within the hour; log metrics.
- **Mid-hack:** deploy, then turn on DAST + cloud scan.
- **Last 3h:** freeze deps, final scans, rotate any leaked keys, gather screenshots/graphs.
- **Pitch:** 30 s of security story with numbers + the live Zen block.

## Talk to the Aikido team on site
Ask the partner booth early what they want to see. Judges often reward whatever new feature they're pushing (e.g. AI pentest / AutoFix / Zen).

## Free-tier limits that change the plan (see aikido-product.md)
- **Only 10 AI AutoFixes/month on the free Developer plan.** Ask Aikido staff on day 1 for a hackathon upgrade/credits, otherwise save AutoFix for the showcase fixes and fix the rest by hand. Dependency bumps don't need AutoFix.
- Auto rescans only every 3 days → trigger manual rescans after every fix batch.
- AI pentest needs credits (none on free) → ask booth.
- Limits: 2 users, 10 repos, 2 container images, 1 domain, 1 cloud account, 250k Zen requests.
- PR gating can be switched on from the dashboard; CI uses `@aikidosec/ci-api-client` with `--fail-on-sast-scan --fail-on-iac-scan --fail-on-secrets-scan`.
- Screenshot list: Trends Over Time chart, AutoFix PR diff + confidence label, blocked PR, Zen blocked attack, Security Audit / OWASP report.
- "Time saved" metric is unverified — check in app before quoting.
