# Aikido Security hackathon side challenges: history (2023–2026)

<!--
Status: reference - snippet-level, see per-claim tags
Checked against: 2026-11-27
-->

Researched 2026-11-27 with WebSearch and WebFetch. I could not get into LinkedIn or X directly; LinkedIn claims come from search-engine snippets only.
Marks: **[V]** = I read it on the source page. **[S]** = search-result snippet only. **[U]** = unverified or inferred.

## 1. Microsoft Global Hackathon / EMEA Builders Hackathon, Copenhagen (date unclear, likely 2025–26)
- Aikido ran the "Aikido Security Challenge". Gonçalo Faria and William Ben Embarek attended for Aikido. 27 teams took part; other posts say 26 teams from 20+ countries. [S]
- Winner: **DataSnipper**. Aikido's post says the team "used Aikido in their development cycle throughout the hackathon" and "presented the most secure solution" of 27 teams. [S]
- Project: **"Callback"**, a prototype that helps finance teams review suspicious invoices. [S]
- Aikido noted that several teams were also wiring Aikido into the tools they built with (Lovable, VS Code). [S]
- I found no published prize value, written criteria or scan metrics. [U]
- Sources (LinkedIn profiles that surfaced the posts): https://www.linkedin.com/in/gfaria/ , https://www.linkedin.com/in/kasmeer-naggan-7a554134/ , https://www.linkedin.com/in/ainhoa-arranz/

## 2. Tectonic Hackathon, Belgium (7 cities, 30 Sep 2026, plus finals in Oct 2026)
- Challenges came from KBC and SD Worx, with a EUR 10k prize pool. Aikido is listed as a supporter and sponsor, alongside Eleven Labs, Google Cloud and Cursor. [V] https://builderbase.com/event/tectonic-hackathon-ghent-belgiums-biggest-hackathon
- From one team's README: **Security = 10% of the judging score**, criterion "How secure is it? (Aikido AI Code Audit, before/after screenshots)". Submissions must include "Aikido screenshots". The README also says "Security by design", with Aikido auditing business logic, IDOR, authn and authz. [V, team repo, not official rules] https://github.com/davidvandoveren/tectonichackathon
- Team repo rheerkens/Tectonic-hackathon2026 had a task "C1 Aikido: baseline-scan, fixes en screenshot na" (baseline scan, fixes, screenshot afterwards). The repo now returns 404. Its imported Aikido findings were filed as GitHub issues labelled by severity. Examples: high, insufficiently protected credentials / cleartext API and WebSocket origins exposing bearer tokens (#108); high, file inclusion (#110); medium, improper authentication (#112); medium, business logic bypass (#114); low, plaintext secrets (#117). [S]
- The finals repo (rheerkens/tectonic-hackathon-2026-october-finals) shows "[Aikido] [Auto-ignored]" issues for triaged false positives (#14 innerHTML, #20 file inclusion, #22 @noble/hashes prototype pollution). The README itself does not mention Aikido. [S/V]
- Winners of any security component: not found. [U]

## Not found
- No Devpost hackathon has an "Aikido" prize indexed. I found nothing on Luma or Eventbrite, no YouTube pitch videos, and no Medium or dev.to writeups. Posts by the founders (Willem Delbare, Roeland Delrue, Felix Garriau) about hackathon prizes did not show up.
- Related but not a hackathon: Lovable x Aikido pentesting, which runs free "Security Weekends". https://www.aikido.dev/blog/lovable-aikido-pentesting

## Winning patterns (inferred)
1. Connect the repo to Aikido early and keep it running for the whole event. The judges' wording for DataSnipper was "used Aikido in their development cycle throughout".
2. Show a before/after: a baseline scan, then the fixes, then a clean or reduced scan, with screenshots in the submission.
3. Make findings traceable: severity-labelled issues, explicitly triaged or auto-ignored false positives, and a note on what was fixed and why.
4. Target business logic, IDOR and authn/authz, not just dependency CVEs. Aikido's AI Code Audit looks for these.
5. Use Aikido inside the tools you already build with (IDE/VS Code extension, Lovable, the GitHub Action CI gate on new critical findings).
6. Pick a domain with real trust or fraud stakes. DataSnipper's winner was invoice-fraud review.
