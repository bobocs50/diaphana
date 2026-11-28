# Architecture

<!--
Status: current - changes in the same commit as a new service, screen or contract
Checked against: 39211b5
-->

## 1. Map

```
 Doctor screen ──┐                     ┌── F13 api.f13.com (SVG + parts)
                 │   web/ (React)      │
 Patient screen ─┼── 2D board (SVG) ───┤   server/ (Node API, keys live here)
                 │   3D view (three.js,│── LLM: planner / checker / explain
 Doctor dashboard┘   human-atlas fork) │── Vonage (phone code), ClickHouse (events)
                                       └── Tavily (sources), Gradium (voice)
```

All shapes between boxes are owned by CONTRACTS.md. Vendor facts by PLATFORM_CONSTRAINTS.md.

## 2. Parts
### 2.1 web/ (to build)
- React + TypeScript + Vite, same stack as human-atlas so its viewer drops in.
- Board: renders the F13 SVG inline; each `<g id>` from the `diagram.parts` frame is tappable. SVG is sanitised before insert (D-006 round 4).
- Marking layer: red/yellow fill on a part id, freehand circle, pins stored as `{partId|xy, text}`.
- 3D view: fork of human-atlas `app/scene.tsx` + `app/anatomy.ts`; uses its per-structure visibility/selection textures to glow marked parts and fade the rest.
- Age slider: re-requests the board with a new level and the same part ids.
- Board map: a tree of boards, each node `{boardId, parentId, question, svg, parts}`.

### 2.2 server/ (to build)
- One small Node API. Every vendor key stays here (F13 keys are always live: notes/F13.md).
- `/api/explain`, `/api/diagram`, `/api/visits`, `/api/verify/*`, `/api/events`, `/api/sources`, `/api/speak` (CONTRACTS.md).
- F13 call: `POST /v1/generations`, read the SSE stream, keep the `diagram` frame's `parts`.

### 2.3 Agent loop for a board
1. Planner (LLM): diagnosis + profile + question → diagram brief and part list.
2. Builder: brief → F13 → SVG + parts.
3. Checker (LLM + code): renders? labels match the anatomy list? no contradiction with the doctor's marks? fits the level? If not, back to 2 (max 2 retries, then show the last good board).

### 2.4 2D → 3D mapping
F13 part id (`acl`) → anatomy concept name ("Anterior cruciate ligament") → human-atlas mesh ids via `findStructure` (CONTRACTS.md). The mapping table is generated per diagnosis by the planner and checked against `public/models/atlas.json` names. `tools/extract_heart.py` shows the pattern for cutting a region out of the atlas chunks.

### 2.5 Live pipeline: transcript → SVG → 3D (D-010)
1. **Listen:** the doctor talks normally. Speech-to-text streams the transcript into the dashboard (Q-010).
2. **Prompt:** every few sentences, or when the doctor presses "Draw", an LLM reads the transcript so far and the patient profile and writes:
   - the F13 prompt (what to draw, which view, and which parts to label with stable ids, e.g. `acl`, `meniscus-medial`, `femur`, `tibia`)
   - the marks it heard ("the tear is here" → `acl: damaged`)
   - the side panel facts in plain words
3. **Draw:** the server calls F13's Espresso endpoint (`POST /chat/completions`, one JSON answer, no streaming; see `server/server.mjs` and PLATFORM_CONSTRAINTS.md). The parts are read from the SVG itself: every group carries `data-part`, named after the words of the request.
4. **3D:** each part name is matched to human-atlas meshes (2.4). Marked parts glow, the camera frames them, and the rest fades to particles.
5. **Correct:** the doctor can still tap, circle or pin on the SVG; a correction updates the 3D and the transcript notes.
6. **Send:** the transcript summary, SVG, marks and 3D camera state become the patient's home board.

Typed diagnosis form = fallback when there is no microphone or speech-to-text fails.

```
mic → STT → transcript ─┐
profile ────────────────┼→ LLM prompt writer → F13 → SVG + parts → atlas lookup → 3D glow
doctor taps / circles ──┘                                  └→ side panel facts
```

## 3. Data
- Visit: diagnosis, level, marks, home board, link. Patient opens it only after the phone code.
- Events: every tap and question, for the doctor dashboard.
- No real patient data in the repo or demo (AGENTS.md).

## 4. Build order
F13_TRACK.md "Build priority". First: Q-001 (F13 speed and named parts).
