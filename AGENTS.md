# Evidence-based collaboration

- Stop rather than guess when an unmade product, data or demo decision would change the outcome in a material way. Name the missing decision and park it.
- Ground each recommendation in the team's latest instruction, the register in docs/, the code as it stands, and a check you ran.
- If a fresh instruction clashes with an earlier constraint, point out the clash; the most recent explicit instruction wins.
- Never invent anatomy labels, medical facts, F13 capabilities or demo numbers. Sample data is labelled as sample.

# Context

Big Berlin Hack, Nov 28–29 2026. F13 track (D-001), Aikido side track (D-002). Idea: Body Explained (D-003).
Track brief and workflow: docs/F13_TRACK.md. Rules: docs/REQUIREMENTS.md. Deadline Sun 14:00, aim 13:45 (R4).
Research: notes/ (F13.md, AIKIDO_*.md, EVENT.md). Contracts between screens and services: docs/CONTRACTS.md.

# Lanes

The work is split by owner (D-012). Before anything else, find out whose agent you are and read that lane in docs/LANES.md.
Edit only the files that lane owns. For anything else, add a request row in docs/LANES.md and keep working inside your lane.
`prototype/` is a frozen reference: read it, copy from it, do not edit it.

# Citation

Code cites the register: write `(R3)`, `(D-002)`, `(Q-001)` at the end of the clause it governs.
A cited id that does not resolve fails `scripts/boundary_check.py`. Comments say why, never what.

# Parking

When a missing decision or unverifiable fact would change the result: add a `Q-` entry to
docs/OPEN_QUESTIONS.md with the act that would settle it, and continue everything else.
Vendor facts go in docs/PLATFORM_CONSTRAINTS.md as ASSERTED until a source is linked.

# Gates

Run before any commit: `scripts/gate.sh`. It is free.
Paid calls (F13, LLMs) need no approval (D-005). Never commit `.env` or real patient data.

# Aikido

Keep Aikido connected and scanning the whole weekend (D-002). Every finding gets triaged with a reason:
fix, autofix PR, or ignore with why. Log each one in docs/AIKIDO_SIDETRACK.md.
No planted risks any more (D-041): the fewest open findings in the final scan wins. Plan: docs/AIKIDO_STRATEGY.md.

# Working loop

Commit and push after every small change, as often as possible (D-007): only that change's files staged, gate green first, one-sentence subject.
No "WIP", no `--no-verify`. Push straight to main (D-004). No CI, no commit-review hook (D-004).
Fan out agents in worktrees only for work with no open decision in it; two chunks touching one file run in sequence.
A subagent's report is a claim: read the diff and run the gate.
The demo beats polish: if something is flaky on demo day, delete it rather than mute it.
Every report states, in order: outcome, files changed, checks run, what was skipped.
