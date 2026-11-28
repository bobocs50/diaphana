# F13 track

> Since D-021 we compete in the Open Innovation track, not this one. F13 stays our drawing engine; the brief and judging below are history.

<!--
Status: current - changes when the plan moves
Checked against: cef12ea
-->

## The brief

**One-liner:** Build the most fun experience on top of F13's unreleased model.

**Problem:** Image models give you a static graphic with no precise control. F13's new model natively emits vector graphics (SVG), and does it fast.

**Goal:** Build the most engaging experience on top of the model: app, game or something else. The experience must benefit from *embedding* the graphics (real SVG, not a flat image).

**Provided:** Unlimited credits during the hackathon, help on Discord.

**Judging:** Creativity 70%, solves a real problem 30%.

Links: https://www.f13.com/

## Our idea in one sentence

The doctor marks the diagnosis on an F13 diagram, and the patient explores it at home at their own level.

Why it fits F13: every diagram is a live SVG with named groups, so the doctor can tap, colour and pin parts, and the patient can tap a part to open a new diagram. A raster image model could not do this.

## Full workflow

Name ideas: Body Explained, MyBody.

### 1. Doctor at the visit (2 minutes)
- Enter the diagnosis, e.g. "Partial ACL tear, left knee", plus a profile: age group (kid, teen, adult, senior), language, hobby or sport.
- F13 generates an SVG of exactly this problem, every part its own named group (ACL, meniscus, femur, tibia).
- Doctor marks it on the SVG: tap a part (red = damaged, yellow = important), draw a circle around a spot, pin a note ("partial tear here").
- 3D view builds itself: marks map to human-atlas structures. Marked parts glow, the rest fades, the camera turns to the right angle, pins appear as labels.
- Doctor checks and clicks "Send to patient": link or QR code.

### 2. Patient at home: home board
- Opens the link: doctor's diagram + 3D view + notes, explained for their age group.
- Age slider (Kid → Senior) restyles the same content. Kid version is a picture book ("the rope in your knee snapped").

### 3. Exploration mode
- Each question opens a new board. Buttons: "Why did this happen?", "What happens now?", "When will it be better?", "Simpler please", "Show me an example". Or free text.
- Agent team builds the board:
  - **Planner:** decides what the diagram must show from diagnosis, profile and question.
  - **Builder:** generates the SVG with F13.
  - **Checker:** does it render, are labels anatomically correct, no contradiction with the doctor's diagnosis, fits the age group? If not, back to the builder.
- Only then does the patient see the board.
- Tap any part ("what's this?" on the meniscus) and a new board opens on it: the zoom.
- Zoom out in 3D: knee → leg → muscles. More context, new boards.
- Board map: a tree of every board opened. One tap back to the home board.

### 4. Back to the doctor
- Dashboard: which boards were opened, where the patient kept asking "simpler", which questions stayed open.
- At the next visit the doctor knows what is still unclear.

## Build priority (demo by Sunday 13:45)

| # | Piece | Why |
|---|---|---|
| 1 | Test F13: speed + named groups | Everything depends on it |
| 2 | Doctor form → F13 SVG → marking | Core demo |
| 3 | Marks → 3D highlight (human-atlas fork) | "Marks in 2D, explores in 3D" |
| 4 | Age slider | The 10-second wow |
| 5 | "Why?" boards + board map | Exploration mode |
| 6 | Checker agent | Accuracy story for F13 |
| 7 | Doctor dashboard | Nice to have, can be a mockup |

## Demo script (2 min)

- 0–10 s: knee diagram on screen, pull the slider, kid version → senior version.
- Doctor marks the ACL red, "Send to patient", the 3D knee turns and glows.
- Patient taps "Why did this happen?", new board appears, then "Simpler please".
- Board map, one tap back home.
- Doctor dashboard: "patient asked 'simpler' 3 times about surgery".
- Close: "Doctors explain once. Patients understand at their own pace, at their own level."

## Things to verify first with F13

- Latency per diagram (does the agent loop with a checker still feel fast?).
- Can we force stable, named `<g id="...">` groups per anatomical part? Our marking, zoom and 3D mapping all depend on it.
- Does it accept a style instruction (picture book vs. clinical) while keeping the same group ids?

## human-atlas (3D view)

Repo: https://github.com/ashemag/human-atlas · live demo: https://human-atlas-seven.vercel.app

- React + Three.js + shadcn/ui, Vite. Node 22.13+. `npm ci && npm run dev` → http://localhost:3016. No keys.
- BodyParts3D 4.0 adult male: 2,234 selectable meshes, 15 systems, 3,432 searchable named concepts.
- Already supports: select, isolate a structure, toggle systems, search by anatomical name or source id, detail panel, mobile layouts.
- Per-structure GPU textures drive visibility and selection: good fit for "marked parts glow, rest fades".
- Optional WebMCP tools expose anatomy search and inspection: possible hook for our agents to map F13 group names to meshes.
- ~33 MB compressed geometry download; consider preloading on the patient page.
- Licences: code MIT; anatomy data **CC BY 4.0, attribution required** (see its `public/ATTRIBUTION.md`). Not a diagnostic tool.

Mapping task for us: F13 group id (e.g. `acl`) → human-atlas concept name (e.g. "anterior cruciate ligament") → mesh ids.
