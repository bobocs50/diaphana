# Frontend

<!--
Status: current - changes when a page, the look or the flow changes
Owner: frontend lane (Philipp)
-->

Everything the frontend needs in one place: the pages, the flow, the look, and the build brief for firstmate (section 4).
Focus (D-017): the knee MRI result talk at the orthopaedist or sports doctor. Knee (ACL tear, meniscus) only; other cases later.
Two ways in: the doctor's live visit, or the patient pastes / photographs their own MRI report on the main page and gets the same marked knee and Ask flow.

## 1. Phases of one stage (no pages, no links)

One URL, one stage. The phases below flow into each other like a pipeline: the body, cards and camera carry over and transition in place. No route changes, no new tabs, no slides. The only link is the one the doctor sends; it opens the same stage at the Home phase.


| # | Page | Who | What happens |
|---|---|---|---|
| 0 | Profile (start) | Doctor, or patient via the report | Patient name + case, particle body with rings per topic, topic cards left, stats right. Shows what is still unclear. "Start live visit", or "I have my MRI report" (paste / photo).  |
| 1 | Live | Doctor drives, patient watches | Doctor talks -> audio wave + live transcript -> topic cards fill -> body zooms to the knee and becomes the F13 knee model -> doctor circles the problem in red on the F13 SVG -> it glows in 3D -> QR sheet to send. |
| 2 | Home (via the sent link) | Patient | Same stage with the doctor's marks. Opened with the phone code. |
| 3 | Ask | Patient | One space, no slides: every question zooms the stage into the part it is about and answers in place. Unclear questions flow back to page 0. |

Live pipeline (D-010; the pictures-to-3D decisions are on main): transcript -> `/api/live/prompt` (Vitor, not built) -> `/api/plan` -> `/api/jobs` (F13 draws, Gemini checks, svg2mesh builds the GLB) -> viewer.

## 2. Must-haves in the look
- Violet equipped field, white/lilac particle human from Human Atlas (refs 03, 16, 22).
- Particle assemble / dissolve / morph transitions (refs 17-19).
- Liquid glass cards, menus and pills (ref 20, docs/DESIGN.md 5).
- Audio wave + transcript re-implemented in the style of Clio's (no licence, do not copy).

## 3. References
All in `frontend_references/` with a table in its README: 01-15 earlier looks, 16 profile, 17-19 particle assemble, 20 liquid glass, 21 ask box, 22 one-space stage.

## 4. Build brief for firstmate

Paste the block below into firstmate, or tell it: "Read docs/FRONTEND.md and build section 4."

```text
Project: diaphana (repo mmd-art/body-explained). Build the frontend for the knee (ACL tear) demo only.
Read first: AGENTS.md, docs/LANES.md, docs/CONTRACTS.md, docs/DESIGN.md, notes/HUMAN_ATLAS.md,
frontend_references/README.md and its images 01, 03, 11, 12, 16-20.

WHERE: branch philipp_ui, in web/ (already there: kit/ glass components, doctor/ board + marking,
live/ screen + transcript, body3d/ particle heart). Keep building there; switch the case from heart to
knee. Borrow from frontend/ (Artem's viewer: GLB loading, viewer/AnatomyViewer.tsx, lib/sanitizeSvg.ts)
by importing or copying, without editing frontend/. Do not edit prototype/, backend/ or
server/routes/live.mjs. Frontend code stays on philipp_ui; docs that others need also go to main.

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

0) Phase Profile (start of the stage): the patient profile (ref 16). Title: "Maria · Left knee" (sample). Particle body
   centre with coloured rings around the knee per topic (green understood, yellow unclear, white not
   opened). Left: topic cards (ACL tear, Meniscus, Surgery, Recovery) with status + n/m bars.
   Right: Understood x/y, Questions asked, Still unclear (with an Explain button), Profile (age, height,
   sport). Bottom pill "Start live visit" -> the stage moves into the Live phase in place, with the particle transition.
   Before the first visit, the liquid-glass menu (ref 20) picks the patient and case, or "Try the demo".

1) Phase Live (same stage, no navigation): the doctor drives it; the patient only watches.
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

2) Phase Home (same stage; the sent link opens the stage here): the patient at home, like the equipped live tutor. Same stage, the doctor's
   marks, the same 3D. The patient asks by talking (same wave) or typing. Each question zooms to the
   part involved and opens a new explanation board (a new F13 picture via /api/plan + /api/jobs) with
   plain-language text. Topic cards go Not started -> Understood, which feeds the main page.

3) Ask: ONE SPACE, NO SLIDES (decided by Philipp; ref 35 = 16 layout, ref 21 only for the ask box).
   Everything happens on the same stage: the particle body stays centre, and the stage itself changes.
   No carousel, no page changes, no card decks.
   - The patient asks (type, talk, or a suggested-question chip). The camera flies into the part the
     question is about; the rest of the body dissolves to faint particles; that part assembles from
     particles into the knee model / the F13 SVG in place, and the asked-about data-part glows.
   - The answer appears as a liquid-glass caption anchored next to that part in space (a short
     title + 2-3 plain sentences). The left topic card for it updates its status.
   - The next question moves the camera from where it is: deeper (the kneecap -> the cartilage behind
     it) or back out (knee -> whole leg). A breadcrumb pill "Body > Knee > Kneecap" zooms back out.
   - Ask box: the dark-glass box from ref 21 ("Ask your own question" + numbered suggestions,
     Esc closes) floats at the bottom; the suggestions change with where the camera is.
   - F13 SVGs animate with CSS only: lines draw themselves (stroke-dashoffset, staggered by part), then
     labels fade in, and the asked-about part pulses. Reuse the visit's knee SVG and only switch the
     highlight; ask F13 for a new picture only for a new concept (F13 keeps no memory between requests).
     Show the caption text first, then draw the SVG in.
   - Suggested questions for the knee demo (questions patients really have; the ANSWERS must come from
     the backend/LLM, never hardcoded medical facts):
       What is the ACL? / Where exactly is it torn? / What is the kneecap and what does it do?
       How did this happen? / Was it something I did? / Will it heal by itself?
       Do I need surgery? / What happens in surgery? / How long until I can walk / run / do sport again?
       What can I do now, and what should I avoid? / Does it hurt more later? / Will it happen again?
       What does the word on my report mean? / What should I ask my doctor next time?
     Anything the answer cannot settle ends with "Ask your doctor at the next visit" and is logged as
     still unclear for the main page.

DONE WHEN: on a laptop with no keys, / plays the assemble transition, /live runs the knee demo end to end
on the sample transcript and sample GLB, and /v/demo answers one typed question.
Never invent anatomy labels or medical facts.

WORKING LOOP: small commits straight to main, `git pull --rebase` + scripts/gate.sh before each push,
one-sentence subjects. Report: outcome, files changed, checks run, what was skipped.
```

## 5. Build plan (steps; firstmate starts with step 1)

| Step | What | Done when |
|---|---|---|
| 1 | **Stage + look.** Violet field, liquid-glass kit restyled to refs 16/20, the main page `/` (profile layout, sample "Maria · Left knee"), and the particle body with the assemble transition (refs 17-19). The body sampled from Human Atlas, rings around the knee. | The stage opens with the body assembling from particles into the full figure, cards slide in, knee rings glow; 60 fps on a laptop; reduced-motion falls back to a fade |
| 2 | **Knee zoom.** Particles fly whole body -> knee, then cross-fade into the F13 knee GLB (frontend/public/sample/knee.glb + manifest) | "Start live visit" plays it without keys |
| 3 | **Live room on the knee.** Switch web/live + doctor board from heart to knee; audio wave + transcript bar (Clio-style, mic-driven); topic cards fill from the sample transcript; freehand red circle marks parts in SVG and 3D; QR sheet | the knee demo runs end to end on sample data |
| 4 | **Home + Ask in one space.** Home phase (demo visit): same stage, ask box, camera zooms into the asked part, glass caption answer, breadcrumb back out | one typed question zooms and answers (sample answer labelled sample until /api/live/answer exists) |
| 5 | **MRI report entry.** In the Profile phase: "I have my MRI report" -> paste text -> same flow | pasted sample report opens the marked knee |
| 6 | **Wire the real APIs** as Vitor's lane ships them: /api/live/prompt, report source, /api/live/answer | sample fallbacks still work with no keys |

## 6. Human Atlas + F13 together (both, neither replaces the other)

Human Atlas (github.com/ashemag/human-atlas, notes/HUMAN_ATLAS.md; code MIT, anatomy CC BY 4.0: keep its ATTRIBUTION.md credit visible) is the **space**; F13 is the **explanation**.

- Atlas has the real body and the knee bones (femur, tibia, fibula, patella, muscles) but no cruciate ligaments or menisci (Q-011). F13 draws exactly those.
- Step 1: sample the atlas body into the particle cloud. Ship a slim pack, not the ~33 MB model: a body point cloud + only the knee-region meshes, cut out like `tools/extract_heart.py` does for the heart.
- Step 2 zoom: camera to the atlas knee; atlas bones turn solid, the rest fades to particles; then the F13 knee GLB appears between the bones, scaled and placed from the atlas bones' bounding box; the marked part glows. If the fit looks wrong, cross-fade atlas knee -> F13 model instead.
- Ask: a question about a structure the atlas has (kneecap, femur, a muscle) lights up the real atlas mesh; one the atlas lacks (ACL, meniscus) uses the F13 part. Match by name; `patella`, `femur`, `tibia` exist in both.

## 7. Live audio: the Clio reference

Clio (github.com/inin-zou/Clio, Big Berlin Hack, no licence: re-implement, do not copy). Read `frontend/app/page.tsx` `VoiceRibbon` (~470-497) and `HeroCall` live transcript (~605-645, `TranscriptBubbleView` 692-725), `frontend/app/globals.css` "Voice ribbons" (~734-753) and "Transcript (chat-bubble layout)" (~668-732).

What to take:
- Two thin ribbons (doctor, patient): one SVG `<path>` each, viewBox 1600x96, `preserveAspectRatio="none"`, a point every 6 px; y = sin(x*f+phase)*amp + sin(x*f*0.5)*amp*0.35 (doctor amp 12, f 0.012; patient amp 9, f 0.018, phase pi/2).
- 1 px strokes, white .95 and a tinted .85, `drop-shadow(0 0 6px rgba(255,255,255,.35))`; ribbon 200% wide scrolling translateX 0 -> -50% (8 s and 11 s reverse), opacity pulse .85-1 over 4-5 s.
- Ours is better: drive amp from the microphone (Web Audio AnalyserNode RMS, smoothed), so the line breathes with the doctor's voice; idle = Clio's slow drift.
- Transcript under it: short bubbles, 9 px mono uppercase label (speaker + m:ss), 13 px body, line-height 1.55, radius 14 with the speaker-side corner 4; a pulsing live dot. On our violet field: white text, glass bubbles instead of Clio's dark ones.
