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

## D-008 — Go into medical, not education: the win is a wow effect where nobody has the idea yet
Rationale: "winning when you have wow effect in a place where there is no idea, that's why creative. that's why education is saturated and we are going into medical" (user, relaying what the F13 team said, 2026-11-28)
Rejected: education / edtech: saturated, F13's own examples already cover it (notes/F13.md, animal-cell example)
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-009 — Two modes: a live doctor dashboard during the visit, then exploration mode at home
Rationale: "doctor explaining live to the dashboard, where he can draw around the problems in the svg, then it generates 3d where he can show an example how it looks like, and other side information in the dashboard. and then exploration mode when you take it home" (user, 2026-11-28)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Look: frontend_references/ (equipped room and board)

## D-010 — The pictures-to-3D MVP is a Python service (FastAPI) with a Vite + React viewer: Gemini plans the pictures, F13 Espresso draws them, svg2mesh inflates anatomy into a GLB with one named mesh per part
Rationale: build brief pasted by the user, 2026-11-28. Clash: ARCHITECTURE.md 2.2 names a Node server and human-atlas for 3D; the brief is the more recent instruction, so it wins for this pipeline
Source: user, 2026-11-28 · Decided: 2026-11-28 · Shapes: CONTRACTS.md "Pictures and 3D pipeline"

## D-011 — The F13 key is read from ESPRESSO_API_KEY, falling back to F13_API_KEY
Rationale: the brief names ESPRESSO_API_KEY, .env.example already had F13_API_KEY; both work so nobody's .env breaks
Source: user brief, 2026-11-28 · Decided: 2026-11-28
