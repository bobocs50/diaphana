# Decisions

<!--
Status: register
Checked against: cef12ea
-->

Settled choices. A decision without a recorded reason says so.

## D-001 — Enter the F13 track
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-002 — Also enter the Aikido side track, with constant usage all weekend
Rationale: user notes, docs/AIKIDO_SIDETRACK.md
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-003 — The idea is Body Explained: doctor marks the diagnosis on an F13 diagram, patient explores it at home at their own level
Source: user, docs/F13_TRACK.md · Decided: 2026-11-28

## D-004 — No CI, no commit-review hook, no push pipeline; gate is scripts/gate.sh run locally; push straight to main
Rationale: "yolo ... without push pipeline" (user, 2026-11-28)
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-005 — No approval step for paid calls (F13, LLMs)
Rationale: carried over from the bigberlin harness ("i dont need a gate for paid")
Source: user, 2026-11-27 · Decided: 2026-11-28

## D-006 — Aikido plan: an agent plants realistic security risks, Aikido finds them, we fix them with Aikido tools; many fixes and many tools over time is the win, not the most secure repo
Rationale: "put security risk inside as an agent and we fix it. a lot of fixes, various tool usage from aikido over long time is the winning point. not the most secure" (user, 2026-11-28). Plan: docs/AIKIDO_STRATEGY.md
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-007 — Push as often as possible: every small change is its own commit and push
Rationale: "a lot of pushes if possible" (user, 2026-11-28)
Source: user, 2026-11-28 · Decided: 2026-11-28
