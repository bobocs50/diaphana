# Aikido Security (aikido.dev): product notes for the hackathon side track

<!--
Status: reference - ASSERTED (pricing/docs pages, no live account)
Checked against: 2026-11-27
-->

Researched 2026-11-27. Docs root: https://help.aikido.dev/ · Pricing: https://www.aikido.dev/pricing

## What it is
A developer-first "all-in-one" AppSec platform. You connect your Git host and cloud once, and it runs many scanners, deduplicates findings, filters out noise (reachability and auto-triage), and lets AI propose fixes.

| Module | What it does | Docs |
|---|---|---|
| SCA (dependencies) | Finds CVEs in open-source packages, with reachability and auto-triage | https://help.aikido.dev/code-scanning |
| SAST + AI SAST | Scans source code for vulnerabilities | same |
| Secrets | Finds leaked keys and tokens in the repo; also has a pre-commit hook | https://help.aikido.dev/ai-and-dev-tools/aikido-secrets-pre-commit-hook |
| IaC | Terraform, k8s, Dockerfile misconfigurations | — |
| License risk / outdated software | Flags license compliance problems and EOL runtimes | — |
| Malware in dependencies | Detects malicious packages (Aikido Intel feed). Safe Chain is a free wrapper (`npm i -g @aikidosec/safe-chain`) that blocks malware at install time | https://github.com/AikidoSec/safe-chain · https://www.aikido.dev/blog/introducing-safe-chain |
| Containers | Image scanning, with base-image upgrade suggestions | https://help.aikido.dev/container-image-scanning/local-image-scanning |
| DAST / surface monitoring | Scans domains and APIs from outside | https://help.aikido.dev/dast-surface-monitoring/attack-surface-scanning |
| Cloud (CSPM) | Checks AWS, GCP and Azure posture | — |
| Zen (in-app firewall / RASP) | Library inside the app that blocks injection and path traversal, rate-limits, and blocks bots, TOR and countries. Supports Node, Python, PHP, Java, .NET, Ruby and Go (beta). Detected attacks appear in the dashboard | https://help.aikido.dev/zen-firewall/getting-started-with-zen-firewall |
| AI AutoFix | Generates fix PRs (see below) | https://help.aikido.dev/autofix-and-remediation/overview-aikido-autofix |
| AI Pentest ("Aikido Attack") | Hundreds of autonomous agents map, exploit and validate black-box or white-box targets (code and OpenAPI). Validation agents filter out false positives. Produces a report with an executive summary, CWE/CVE references, example request and response, and remediation steps. Paid with credits | https://help.aikido.dev/pentests/aikido-pentest |
| Reports | Security Audit, Trends Over Time, Malware Monitor, SLA Insights, Team Comparison, Compliance, AIBOM, OSCAL DAST, plus natural-language Custom Reports | https://help.aikido.dev/compliance-and-reporting/reports |
| MCP / IDE | IDE plugins and an MCP server for AI coding assistants | https://help.aikido.dev/ai-and-dev-tools/ide-plugins-overview · https://help.aikido.dev/ai-and-dev-tools/aikido-mcp |

## Free tier (Developer plan, $0, no credit card)
- 2 users, 10 repos, 2 container images, 1 domain, 1 cloud account
- **10 AI AutoFixes per month**
- 250k Zen-protected requests per month
- Rescans every 3 days (trigger a manual scan for the demo)
- Includes SCA, SAST and AI SAST, secrets, CSPM and IaC, license, outdated software, DAST, and IDE plugins
- Paid plans (from the pricing page; figures vary over time): Basic about $300–350/mo, Pro about $600–700/mo, with unlimited AutoFix and credits. There is a startup discount of up to 30%.
- Some features (for example dependency malware detection across 15 ecosystems, and pentests) need Pro or credits. The pricing page has an inconsistency on domains, so check it before relying on the numbers.

## Onboarding a GitHub repo (about 5 minutes)
1. Sign up at https://app.aikido.dev with GitHub.
2. Install the Aikido GitHub App on your organization or account and select the repos. Guide: https://help.aikido.dev/code-scanning/connect-your-source-code (see "Connect GitHub Organization").
3. The first scan runs automatically. The feed fills with auto-triaged issues by severity (Critical, High, Medium, Low).
4. Optional: add a domain (DAST), a cloud account, a container registry, or Zen.

## CI / CLI / local
- **GitHub Action (release gating)**: there is no Marketplace action. You install the npm CLI `@aikidosec/ci-api-client`:
```yaml
name: Aikido Release Gated Scan
on: { push: { branches: [main] } }
jobs:
  aikido-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v3
        with: { node-version: '22' }
      - run: npm install --global @aikidosec/ci-api-client
      - run: |
          aikido-api-client scan-release ${{ github.event.repository.name }} $GITHUB_SHA \
            --apikey ${{ secrets.AIKIDO_CLIENT_API_KEY }} \
            --fail-on-sast-scan --fail-on-iac-scan --fail-on-secrets-scan
```
  Create the token under Settings → Continuous Integration in Aikido. Docs: https://help.aikido.dev/pr-and-release-gating/cli-for-pr-and-release-gating
- **PR gating with no YAML**: turn it on from the dashboard. Aikido posts PR checks and comments, with one-click fix suggestions. https://help.aikido.dev/pr-and-release-gating/github-ci-pr-gating-via-aikido-dashboard
- **Pre-commit**: secrets pre-commit hook (link above).
- **Local scanning**: https://help.aikido.dev/code-scanning/local-code-scanning
- **IDE**: VS Code and JetBrains plugins, with inline findings and an AutoFix diff.
- **Safe Chain in CI**: `npm i -g @aikidosec/safe-chain && safe-chain setup-ci` before `npm ci`.

## How AutoFix PRs work
- In the issue view, click "AutoFix" to open a PR on GitHub. You can also schedule daily auto-PRs for selected repos and issue types. https://help.aikido.dev/autofix-and-remediation/configure
- **Dependencies**: bumps to the minimum version that fixes the issue, preferring patch or minor upgrades.
- **SAST and IaC**: an LLM (on AWS Bedrock, with only minimal snippets sent) produces a minimal patch. Each fix carries a High, Medium or Low confidence level.
- **Containers**: proposes base-image upgrades and shows which CVEs each option fixes and which it adds.
- Also covers code quality, pentest findings and AI-scan issues. PR metadata can be customized, and auto-merge options exist (https://help.aikido.dev/autofix-and-remediation/automation-and-merging).
- The free tier allows 10 per month, so budget them for the demo.

## Score / report / badge
- **"Secured with Aikido" badge** for a website. You pick a style and get a snippet. Visitors can request your **Security Assessment Report**, which includes your OWASP Top 10 score, vulnerabilities, how quickly you fix things, and an optional Aikido benchmark score against other users. You approve what each requester sees. https://aikido.dev/blog/security-assessment-report-closes-deals-faster
- **Security Audit Report**: generate it in-app under Reports. It is mapped to SOC 2 and ISO 27001 controls.
- I found no official GitHub README shield. Use the website badge, or a screenshot.

## Pitch screenshots and numbers
- The main feed with counts of open issues by severity, and the large number of **issues auto-ignored by triage** ("X% noise removed"). This is Aikido's headline value.
- **Trends Over Time** report: open issues versus solved over time. Run a scan, AutoFix, then rescan to show a dropping line.
- **AutoFix PR** on GitHub: the diff plus the confidence label.
- **PR gating check** blocking a PR that introduces a secret or SQL injection.
- **Zen dashboard**: attacks blocked live. Fire SQLi or path traversal at the demo app.
- **Pentest report** with an executive summary and validated findings, if credits allow.
- **Security Audit Report / OWASP score** and the "Secured with Aikido" badge on the landing page.
- SLA Insights: mean time to fix. Malware Monitor.
- (Aikido's marketing also claims "time saved" by triage. Check whether the dashboard shows this live before promising it.)

## Hackathon angle ideas
- Onboard the repo on day 1 and show a before/after of the issue count (fixed via AutoFix PRs).
- Add the CI gate with fail-on flags, the secrets pre-commit hook, and Safe Chain to show a full supply-chain story.
- Embed Zen in the backend and demo a blocked attack live.
- Use the Aikido MCP in your AI coding agent so that "AI writes code and Aikido secures it".

Sources: aikido.dev/pricing, help.aikido.dev (pages linked above), aikido.dev blog, github.com/AikidoSec/safe-chain, G2 and Capterra pricing listings.
