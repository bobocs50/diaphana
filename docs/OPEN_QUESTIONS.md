# Open questions

<!--
Status: register
Checked against: cef12ea
-->

Undecided things and the act that would settle them.

## Q-001 — How fast is F13 per diagram, and does it keep stable named <g> groups per part?
Settle: run a test call with "partial ACL tear, left knee" and inspect the SVG (build priority 1)
Known: the two heart samples in samples/ carry part names. A drawing has one `component-N` group per part, named by a comment. A diagram has `data-part` groups and `data-label` on its labels. Speed, one live call each on 2026-11-28: a knee diagram came back in 1.2 s, a knee drawing with labels in 18.3 s; both carry part names. Not yet tried: whether names stay stable across restyled requests

## Q-002 — Which LLM runs planner/checker and explanations (Gemini per CONTRACTS.md, or other)?
Settle: team picks; record as D-

## Q-003 — Which 4+ partner technologies count for R4?
Settle: confirm partner list with organisers; README table lists candidates

## Q-004 — Demo diagnosis: knee (ACL) per the workflow, or heart per the prototype?
Settle: team picks one; demo script in docs/F13_TRACK.md assumes knee

## Q-005 — Aikido AutoFix and PR review need pull requests, but D-004 pushes straight to main. Use PRs for Aikido fixes only?
Settle: team picks; see notes/AIKIDO_BODY_EXPLAINED.md. Also check in the dashboard whether PR review is on the free plan

## Q-006 — What are this edition's Aikido side-track text, judging criteria and prize?
Settles it: read the dashboard competition tab or the Hackathon Manual; ask Aikido on site
Who: anyone on site · Opened: 2026-11-27 · Blocks: nothing

## Q-007 — Can we get extra AutoFix credits or an AI pentest trial (free plan: 10 AutoFixes, no pentest)?
Settles it: ask the Aikido booth Saturday morning
Who: anyone on site · Opened: 2026-11-27 · Blocks: nothing

## Q-008 — How do judges break a tie between teams at 0 open issues, and how is the "Top x%" benchmark computed?
Settles it: ask Aikido on site
Who: anyone on site · Opened: 2026-11-27 · Blocks: nothing

## Q-009 — Does the F13 track come with credits, a key or a Discord channel?
Known: notes/F13.md found no public mention
Settles it: ask the F13 team on site
Who: anyone on site · Opened: 2026-11-28 · Blocks: Q-001
