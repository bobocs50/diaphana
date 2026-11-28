# Build brief: diaphana frontend (knee demo)

Paste this into firstmate. Decided with Philipp (frontend lane) on 2026-11-28.

```text
Project: diaphana (repo mmd-art/body-explained). Build the frontend for the knee (ACL tear) demo only.
Read first: AGENTS.md, docs/LANES.md, docs/CONTRACTS.md, docs/DESIGN.md, notes/HUMAN_ATLAS.md,
frontend_references/README.md and its images 01, 03, 11, 12, 16-20.

WHERE: inside frontend/ (the existing Vite + React viewer of the F13-to-3D lane). Reuse api/client.ts,
viewer/AnatomyViewer.tsx and lib/sanitizeSvg.ts. Ask Artem before changing his files, and add a row to
docs/LANES.md recording that the frontend lane now builds in frontend/. Do not edit prototype/,
backend/, server/routes/live.mjs or web/src/live/.

LOOK (equipped, refs 16-20): a saturated violet field (about #7b6fd0 to #9a8ff0, soft blurred blobs).
Figtree for text, IBM Plex Mono for small labels. A white/lilac particle human. All patient data is SAMPLE
and labelled as sample.
- Liquid glass (ref 20, must-have): translucent white card about 12-18% fill, backdrop-filter
  blur(24px) saturate(140%), a 1px light rim (gradient border via mask-composite, docs/DESIGN.md 5),
  a soft drop shadow, radius 22px. Inside: a faint header row ("Overview  2 / 2"), list rows with
  icon + label + value on the right, and the selected row as a solid white pill with dark text.
  Top-right pills: a solid white "CLOSE ■" / "CANCEL ■"; PREV dark, NEXT pale with an arrow chip.
  Data cards (refs 16, 03): slightly darker violet glass, big light numbers, segmented progress bars.
- Particles + transitions (refs 17-19, must-have): the body is THREE.Points sampled from the Human
  Atlas meshes. Assemble on enter: frame 1 = empty, frame 2 = a loose cloud with the coloured rings
  already at their heights but scattered sideways, frame 3 = every point settles onto its mesh
  position. Per point: a random start position, a target position, a stagger delay; ease
  cubic-bezier(.22,1,.36,1); 1.4-2.0 s total. The same system does dissolve-out on exit and
  the morphs between views (whole body -> knee). Small additive-blended points with depth fade and a
  slow idle drift. Use a ShaderMaterial so it stays at 60 fps with 30-60k points. Respect
  prefers-reduced-motion (fade only).

PAGES

0) Main page (/): the patient profile (ref 16). Title: "Maria · Left knee" (sample). Particle body
   centre with coloured rings around the knee per topic (green understood, yellow unclear, white not
   opened). Left: topic cards (ACL tear, Meniscus, Surgery, Recovery) with status + n/m bars.
   Right: Understood x/y, Questions asked, Still unclear (with an Explain button), Profile (age, height,
   sport). Bottom pill "Start live visit" -> /live, which plays the particle transition.
   Before the first visit, the liquid-glass menu (ref 20) picks the patient and case, or "Try the demo".

1) Live room (/live): the doctor drives it; the patient only watches.
   a. Same stage. Right: profile cards. Left: an empty "Topics" list.
   b. Doctor talks: a bottom bar with a live audio wave + scrolling transcript, styled like Clio's
      VoiceRibbon (github.com/inin-zou/Clio frontend/app/page.tsx ~470-497, globals.css ~668-753).
      Clio has NO licence: re-implement, do not copy. Drive the wave from the microphone with a Web Audio
      AnalyserNode. Transcript from POST /api/live/prompt (Vitor's lane, CONTRACTS.md); until it is
      built, a scripted sample transcript labelled sample.
   c. Topic cards fill in on the left as they are mentioned.
   d. Zoom: on "knee", the particles fly from the whole body to the knee (900-1800 ms), then
      cross-fade into the F13-built knee GLB (frontend/public/sample/knee.glb + manifest; live via the
      backend's /api/plan -> /api/jobs).
   e. Tap a topic card: it expands into the F13 SVG (sanitised, every data-part tappable). The doctor
      draws a freehand red circle with the cursor; every named part inside the loop is marked damaged
      (#e23d2d) and glows in 3D, matched by part name to the GLB manifest. Other views come from the
      backend; show them as tabs when present.
   f. End: "Send to patient" opens a liquid-glass QR sheet (link + QR + copy).

2) Home (/v/:visitId): the patient at home, like the equipped live tutor. Same stage, the doctor's
   marks, the same 3D. The patient asks by talking (same wave) or typing. Each question zooms to the
   part involved and opens a new explanation board (a new F13 picture via /api/plan + /api/jobs) with
   plain-language text. Topic cards go Not started -> Understood, which feeds the main page.

3) Ask (inside Home, ref 21: the equipped "Ask" flow). For patients with more questions.
   - A pill bar top right: PROFILE · TRANSCRIPT · ASK · MENU (+ "Back to doctor's board").
   - ASK opens a dark-glass box: "Ask your own question" (type or talk) + [1] Explain this more simply
     [2] Show me an everyday example [3] Quiz me with a quick question; number keys, Esc closes.
   - Each answer is a white card: the F13 diagram left, right the question as title, "About <part>" in
     violet, the plain answer, and a small mono tag "FROM YOUR VISIT". Cards slide in sideways
     (carousel); the new one is centred.
   - Reuse the doctor's knee SVG for most answers and only highlight the part asked about (F13 keeps no
     memory between requests, so a new drawing may look different). Request a new F13 picture only for a
     new concept (e.g. everyday example). Show the text first, then draw the SVG in.
   - Animate the F13 SVG with CSS only: lines draw themselves (stroke-dasharray/dashoffset, staggered by
     part), labels fade in after, and the asked-about data-part pulses red/yellow.
   - MAP: a row of card thumbnails ("Transcript", "Doctor, live", "You asked: …"), tap to jump.
   - TRANSCRIPT: the visit split into time sections (0:00-0:13 "What the ACL is"), each with what the
     doctor said and a mini thumbnail of the board at that moment.

DONE WHEN: on a laptop with no keys, / plays the assemble transition, /live runs the knee demo end to end
on the sample transcript and sample GLB, and /v/demo answers one typed question.
Never invent anatomy labels or medical facts.

WORKING LOOP: small commits straight to main, `git pull --rebase` + scripts/gate.sh before each push,
one-sentence subjects. Report: outcome, files changed, checks run, what was skipped.
```
