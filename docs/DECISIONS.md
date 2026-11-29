# Decisions

<!--
Status: register
Checked against: cef12ea
-->

Settled choices. A decision without a recorded reason says so.

## D-001 — Enter the F13 track
Replaced 2026-11-28 by D-021 (Open Innovation track).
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

## D-010 — Live mode runs on the transcript: doctor speaks → live transcript → LLM writes the F13 prompt → F13 SVG → 3D view built from the SVG parts
Rationale: "transcripts to svg (generated prompt for f13 from the live transcript) > then create 3d" (user, 2026-11-28)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Supersedes: the typed diagnosis form as the main input (the form stays as fallback)

## D-011 — Aikido target: 100+ fixed findings in 24h, stretch 200+; a red agent plants, a blue agent fixes, through Aikido's MCP, CLI and dashboard
Rationale: "we have 24h, around 100+ fixed would be perfect" and "agent would all the fixes and other agent makes mistakes", fixing "on the dashboard as well, or if we can access through cli" , then "or if possible we do 200+" (user, 2026-11-28). Scales D-006 from 10 rounds to ~10 batches of ~10. Plan: docs/AIKIDO_STRATEGY.md
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-012 — Four lanes with one owner each: frontend and Aikido (Philipp), F13 to 3D (Artem), transcript to F13 request (Vitor), keys and accounts (Amina)
Rationale: "everyone wants to split the tasks … push everything so each takes their piece and works within it … a doc with everyone's responsibilities, so that our Claudes read it and each works on its own task" (user, 2026-11-28, translated)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: LANES.md

## D-013 — Amina's agent runs the Aikido plant/fix loop overnight in the real app code on main, stretch 300+ fixes
Rationale: user chose "Amina runs the loop", "Real app code", "main" (2026-11-28), over a sandbox folder. Clashes with D-012 lanes (plants touch server/ and web/ owned by other lanes); guarded by the rules in issue #10: demo must run after every fix, no plant open over 60 min, stop planting Sunday 07:00.
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-014 — The pictures-to-3D MVP is a Python service (FastAPI) with a Vite + React viewer: Gemini plans the pictures, F13 Espresso draws them, svg2mesh inflates anatomy into a GLB with one named mesh per part
Rationale: build brief pasted by the user, 2026-11-28. Clash: ARCHITECTURE.md 2.2 names a Node server and human-atlas for 3D; the brief is the more recent instruction, so it wins for this pipeline
Source: user, 2026-11-28 · Decided: 2026-11-28 · Shapes: CONTRACTS.md "Pictures and 3D pipeline"

## D-015 — The F13 key is read from ESPRESSO_API_KEY, falling back to F13_API_KEY
Rationale: the brief names ESPRESSO_API_KEY, .env.example already had F13_API_KEY; both work so nobody's .env breaks
Source: user brief, 2026-11-28 · Decided: 2026-11-28

## D-016 — After F13 draws, Gemini checks each picture and supplies the front-to-back layout of its named parts; our code still builds the geometry, and the depth is marked as estimated
Rationale: "have gemini after the f13 calls to judge and assemble the pieces together in a 3d way", then "yes, do it" (user, 2026-11-28). A side view from F13, where one exists, measures depth and overrides the estimate
Rejected: rebuilding from front, back and side views: F13 keeps no memory between requests, and two back views of the knee came out different from each other and from the front
Source: user, 2026-11-28 · Decided: 2026-11-28 · Shapes: CONTRACTS.md "Checked pictures and estimated depth"

## D-017 — Focus: the knee MRI result talk at the orthopaedist or sports doctor; the patient's own MRI report is a second way in
Rationale: "we need to narrow it down" and "yes, lock it" (Philipp, 2026-11-28). One user, one moment, one body part: active adults after a knee injury (ACL, meniscus) hearing their MRI result, where the surgery-or-physio decision is made and questions stay open. Named structures suit F13 and 3D. The report entry lets a patient start without the doctor using the app.
Rejected: every doctor (too broad to pitch); radiologists as users (they rarely talk to the patient); other body parts and specialties (later, roadmap only)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md

## D-019 — Demo: a partial ACL tear on F13's front knee view; the doctor speaks English, the patient reads Polish; a real mic with a rehearsed script; the second mark colour is blue
Rationale: Philipp's answers, 2026-11-28. F13 has two fast knee diagrams and only the front one has the ACL and both menisci (Vitor's agent, 82 calls). The ligaments are already drawn yellow, so a yellow mark would not show; blue `#3b5bdb` marks "important", amber stays for "unclear" status on cards and rings only. F13 labels stay English, so an English-speaking doctor with a Polish patient shows translation while the drawing stays readable. The sample transcript is the fallback if the network fails on stage.
Rejected: ACL + meniscus combo (too much for 2 minutes); recorded playback (judges may doubt it is live); German doctor (labels would not match)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md
(The id before this one is skipped here: branch mvp-pictures-3d uses it.)

## D-020 — The partner technologies are Vonage (phone code), Aikido, Gemini and ClickHouse, on top of F13; Tavily and Gradium are out
(Its "Tavily and Gradium are out" no longer holds: see D-023.)
Rationale: R4 asks for at least 4 partner technologies; the team picked these four on 28/11 (user, 2026-11-28)
Rejected: Tavily (trusted sources) and Gradium (read aloud); reason not recorded
Source: user, 2026-11-28 · Decided: 2026-11-28

## D-021 — Leave the F13 track for the Open Innovation track (the wildcard slot in the final)
Rationale: team decision, relayed by Amina's agent and confirmed by Philipp, 2026-11-28. Open Innovation is judged on creativity and technical complexity, with a bonus for partner tech (JUDGING.md), and competes against every team not in a partner track; its winner takes the eighth slot in the final. The product, the knee focus (D-017, D-019) and F13 as the drawing engine stay; only the track and the judging change. R4 still holds: Sun 14:00, 2-minute video, public repo, at least 4 partner technologies.
Replaces: D-001 (enter the F13 track); R2 (70 % creativity, 30 % real problem) no longer applies
Frontend: the F13 drawing step is removed; the doctor talks, the atlas body flies to the region, shows only the structures that matter and marks the problem on real meshes; the visit becomes a take-home report; the profile holds intake data only; live translation is dropped for now (FRONTEND.md "Redirect")
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: JUDGING.md

## D-022 — The MRI step covers two demo cases, knee and lumbar spine: a scan opens the dashboard on the region it shows
Rationale: "both seems like the way to go" (Vitor, 2026-11-28). Two scans opening two different regions shows the step is not hard-wired to one joint. The knee has the SPL Knee Atlas pack with ligaments and menisci; the whole-body model has L1 to L5 and a disc per level as separate meshes; SPIDER gives open lumbar scans graded per disc level (docs/PLATFORM_CONSTRAINTS.md). The knee stays the demo case for the visit itself (D-017).
Rejected: knee only (the region would never change); lumbar spine only (the visit demo is built on the knee)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: CONTRACTS.md "MRI intake"

## D-023 — Tavily and Gradium are back in as partner technologies, next to Vonage, Aikido, Gemini and ClickHouse on top of F13
Rationale: Gradium already runs on main (speech to text and read aloud in live mode, b84789b), and Amina takes Tavily sources and a patient voice assistant (user, 2026-11-28). The Open Innovation judging gives a bonus for partner technology (docs/JUDGING.md).
Rejected: keeping D-020's four (it left out a partner the code already uses)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: LANES.md section 2

## D-024 — Gemini hears the live transcript; Gradium stays for read aloud and the voice assistant
Superseded for doctor transcription by D-043.

Rationale: "let's built with gemini straight out of the box for the live transcript" (Vitor, 2026-11-28). On the same 6.8 s spoken sentence Gemini returned the exact words in 2.6 to 3.8 s; Gradium took 4.5 s and wrote "tier" for "tear" and "the menace I" for "the menisci", and a structure that is misheard is never marked. Gradium's `/api/transcribe` also returns no words today (LANES.md section 5). One clip of a synthetic voice, not a real room: the browser's recognition and Gradium stay selectable on `/live/` as fallbacks.
Rejected: Gradium for the transcript (misheard the anatomy in the one test); the browser's recognition as the default (Chrome only, no control over medical spelling)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: CONTRACTS.md "Hear the doctor" · Settles: Q-010

## D-025 — Core idea: every sentence the doctor says is pinned to the body part it was about, so the patient takes the room's understanding home
Rationale: "every sentence the doctor said is remembered, so you can take it home, understand it as in the room and explore more" (Philipp, 2026-11-28). In 2D the doctor talks and marks at once; each transcript sentence is anchored to the parts marked or tapped while it was said, plus the parts it names. The 3D shows those sentences on their parts; at home the patient taps a part and reads what was said about it, then asks more. Speech suggests marks, the doctor's marking confirms them; only confirmed marks are red.
Pitch: "Nothing your doctor says gets lost: every sentence is pinned to the part of your body it was about."
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md "0a"

## D-026 — The live transcript can point anywhere on the body, not only at the knee and the lumbar spine
Rationale: "can't we map the whole body? I don't see why we would do only knee and back" (Vitor, 2026-11-28), after "my rotator cuff is cooked" marked nothing. The body pack already has 2,126 structures; given all their ids as text, Gemini marked a rotator cuff, a scaphoid, a kidney and a mitral valve correctly in 2 to 4 s, and every id is still checked against the manifest. The knee and the lumbar spine keep their own paths (D-022): only the knee pack has ligaments and menisci.
Rejected: one more hand-built region per joint (a shoulder today, a wrist tomorrow); a schema enum of all ids (Gemini refuses it)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: CONTRACTS.md "Transcript to the structures to point at"

## D-027 — Findings from the scan itself come from readers built for the job, shown as an AI pre-read the doctor confirms; Gemini names the region and explains
Rationale: "decide what is the best model (also feel free to use ... a mix of llm and classical models) and build on it" (Vitor, 2026-11-28). Five candidates were scored on labelled public scans the same day. Lumbar spine (SPIDER): our reader, which measures from the disc and canal masks how far each disc reaches behind the vertebral line and feeds a small logistic regression, ranked the herniated level first in 29 of 44 one-level patients in cross-validation and 14 of 14 held out (per-disc AUC 0.877 and 0.962); SpineNetV2 got 36 of 57 and is non-commercial; Gemini with its best method got 7 of 13. No candidate can say that a herniation is absent (our reader's patient-level AUC is 0.69 to 0.75), so the dashboard shows a ranked list with measurements and never a clean result. Knee (KneeMRI, ACL only): the open model Volkopat/rsna-knee-2026-c9cu, first 8 of its 64 members, scored AUC 0.889 for injured against healthy and 0.962 for complete rupture on 160 knees it was not trained on, with no ACL box; our own classifier scored 0.836 and 0.937 on 184 held-out knees; Gemini 4 with labelled examples scored 0.858 on 50 but only with a hand-drawn ACL box. The pre-read is always shown apart from the report's findings (R3).
Rejected: Gemini reading findings from the pixels (zero-shot it called 6 to 9 of 10 healthy knees injured and found 1 of 8 herniations); SpineNetV2 (weaker and non-commercial); showing the knee model's other eleven scores (no labels to check them against); a single "this is your problem" marker (no candidate supports it)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: mri/spine/README.md, mri/knee/README.md, CONTRACTS.md "AI pre-read of a scan"
Measured again the same evening on the 757 KneeMRI knees outside those 160, with nothing chosen on them: AUC 0.891 for injured against healthy and 0.936 for complete rupture; 38 of 44 ruptures scored "likely" and 42 of 575 healthy knees were marked (mri/knee/README.md). The choice stands.

## D-028 — The live visit tells the injury as four chapters, each an illustrated 3D animation
Rationale: "patients dont know what happened to them, what is happening right now, what would the treatment look like"; "if we can show why the knee gives away through biomechanical movement that would be crazy"; "showing the screws ... which movement caused the injury" (Philipp, 2026-11-28). The middle of the visit had tools (2D, 3D, marking) but no story; the patient's own questions give it one.
Chapters: 0 How did it happen (the injury movement, the ACL tears) · 1 What is broken (2D marks, 3D glow and tear) · 2 Why does the knee give way (healthy vs torn knee moving: the shin slides forward and twists) · 3 What happens next (reconstruction: tunnels, graft, screws; or the physio path). Build order: 1 and 2 fully, 3 simple, 0 if time is left.
Rules: every animation is labelled "Illustration, movement exaggerated"; no numbers and no claims about this patient; the doctor picks the trigger (turning, landing, contact, not known) and the planned treatment, the app never guesses; an orthopaedist checks the animations before the demo.
Rejected: a real biomechanics simulation (claims we cannot back, not buildable in a day); a rigged whole-body model (the GLBs have no skins or animations)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md 3.2b

## D-029 — Treatments are a hand-written library of steps, each sentence resting on a quoted public source; the model picks a treatment, it never writes one
Rationale: "we have a set of possible mechanisms that Gemini can integrate"; "a dataset of treatments with predetermined steps"; "write the medical script but back yourself fully on data - do not make anything up" (Vitor, 2026-11-28), after a doctor asked to see the treatment and how the injury changes the joint's movement. A model that composes a surgery invents medical facts; a fixed list of eleven drawing mechanisms (focus, show, hide, fade, mark, caption, move, add_tube, add_pin, flex, compare) lets it choose and never draw. Scope: the knee, two options side by side: ACL reconstruction (hamstring or patellar tendon graft) and rehabilitation without surgery, plus the sourced sentences for chapters 0 and 2 of D-028.
Rules: every sentence carries at least one quote with its source; `tools/check_treatment_quotes.py` fetches each page and finds the quote on it (81 of 81 on 2026-11-28); a sentence shows no millimetres, degrees or percentages (D-028); where surgeons differ the step says so with its own source; the library stays `unreviewed` until a clinician signs it (Q-018).
Rejected: Gemini generating a 3D surgery model (it returns words, not geometry); Gemini writing the steps (unsourced medical claims); two papers whose text no script can fetch (their quotes were replaced by ones that can be checked)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: CONTRACTS.md "Treatment scripts", server/treatments/knee.json

## D-030 — The live visit is one draggable 3D knee; the 2D drawing step is dropped
Rationale: "so what we have is we drop the 2d, the drawing etc. ... show in 3d as joints what is broken, use the mri and the data we have, doctor explains ... show that it works ... when we have the fix how it looks like and what is possible, and then at the end the exploration" (Philipp, 2026-11-28), after five design lenses and a judge found that 2D marking, 3D and chapters had no clear story between them.
Flow: 1 the problem and symptoms (patient data, MRI and its pre-read, D-027) · 2 what is broken (the doctor clicks a part in the 3D knee; clicking sets what the talk is about, and every sentence said then is pinned to that part, D-025) · 3 what no longer works (the doctor drags the shin: healthy it stops, torn it slides forward and twists) · 4 the fix (the new ligament with its fixation; the same drag holds again; steps from the treatment library, D-029) · 5 home (the patient explores the same knee, reads the sentences in their language, replays the doctor's drags, sees the whole visit).
Rules: as D-028: labelled illustration, no numbers, the doctor picks; the motion rules are hand-written, AI only listens, suggests the part or chapter, translates and answers from the pinned sentences. Never call it "AI-simulated biomechanics".
Replaces: the 2D marking step and the pen strokes (FRONTEND.md 3.2a geometry, 3.2c), the "Show in 3D" handoff, and D-028's chapter 0 as a required step (how it happened stays optional). The F13 drawing is no longer part of the live flow (D-021); it may remain as a take-home extra.
Rejected: 2D first then 3D (two tools, no story); strokes that start animations (forced); a real simulation (D-028)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md "Live flow now (D-030)"

## D-031 — No disclaimer, hint, sample or warning text in the UI
Rationale: "NEVER put helper/disclaimer/meta text in the UI - no 'Not medical advice', no 'Tap a part of the knee to ask about it' hints, no 'sample', no 'unreviewed'/'illustration' warnings, no 'Written by AI' footers" (Philipp, via Firstmate, 2026-11-28), after "Not medical advice · Tap a part of the knee to ask about it" under the take-home's ask box. The stage is shown to a patient and to a jury; lines that talk about the product instead of the knee make it look unfinished.
Rules: the stage shows the visit and its controls only. No disclaimers ("Not medical advice"), no usage hints ("Tap a part...", "Press Listen and talk..."), no empty-state coaching, no provenance footers ("Written by AI", "your doctor's own words"), no "sample" or "demo" wording, no status warnings ("Illustration, movement exaggerated", "Not yet reviewed by a clinician"). A real error stays (the microphone is blocked, the 3D cannot start): that is feedback, not a hint. Text for screen readers (aria-label) is not on screen and stays.
Where it lives instead: what a sentence rests on stays in the data and the code. Sample data stays marked `sample` (`sample: true`, `SAMPLE_*`, `web/src/stage/sample.ts`); treatment steps keep their `review` status (Q-018) and their sources in `server/treatments/knee.json` and CONTRACTS.md (D-029); a movement stays a hand-written illustration with no numbers (D-028). "Not medical advice" and "an illustration, not a simulation" stay in README.md and these docs, and are said by whoever presents. None of it is printed as a warning, badge or footer.
Replaces: the on-screen labels of D-028 ("Illustration, movement exaggerated"), D-029 and D-030 (the label and "unreviewed"), and the AGENTS.md rule that sample data is labelled as sample, where they put words on the stage: that rule now means labelled in data, code and docs.
Rejected: keeping one small footer line (the captain removed exactly that); hiding the lines only in a demo mode (two UIs to keep right)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md "Redirect" and 3.2b; web/src/stage (TakeHome, ReportPhase, ExplainerBoard, TreatmentPanel, VoiceBand, LivePhase)

## D-032 — "How it happened" is stage 0 of the live visit and is required
Rationale: "what caused the injury ... the range of motion that caused an ACL torn ... and which movement it limits"; "it is basically stage 0 of the medical consultation. let's build it ... its not optional" (Vitor, 2026-11-28). The visit then tells one story on one knee: the movement that tore the ligament, the same movement the knee can no longer hold (the drag, D-030 step 3), and the drag holding again after the fix (step 4).
Flow: stage 0 opens the live visit, before the doctor clicks what is broken. The doctor names or picks the trigger (turning, landing, contact, not known); the knee plays the injury movement (it buckles inward, the shin twists inward) and the ACL ends marked torn; the sourced sentence for that trigger is pinned to the ACL (D-025) and goes home with the patient.
Rules: as D-028 and D-031: the doctor picks the trigger and the app never guesses it. Telling it out loud is picking it: Gemini hears in the transcript that someone told how the injury happened ("gemini can figure out whether the doctor is talking about it", Vitor) and that starts the movement, but only on a sentence that is word for word in the transcript, never from the scan or the report; advice, a symptom or an unanswered question starts nothing (`cause` in CONTRACTS.md, cases in `server/test/live_cases.json`); one hand-written injury movement for every trigger, because the sources back the inward buckle and twist as the common pattern and say nothing we could draw per trigger; the trigger changes the sentence only; no numbers, no claim about this patient, nothing called a simulation, no warning text on the stage. The sentences come from `server/treatments/knee.json` chapter `how-it-happened` (D-029) and stay `unreviewed` until a clinician reads them (Q-018). Say "the movement the knee can no longer hold", not "limits": the sources describe a knee that gives way, not a lost range of motion.
Replaces: D-030's "how it happened stays optional" and D-028's build order "0 if time is left"
Rejected: a different animation per trigger (no source to draw it from); the model choosing the trigger from the report (D-028)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: CONTRACTS.md "Treatment scripts"; LANES.md section 5

## D-033 — The live visit is two animations, each started with one button; the microphone is simply on
Rationale: "mic + live transcription start automatically, no Listen/Play/timer buttons, transcription as subtle text below the voice line; one button 'Show the problem' -> problem animation -> 'Replay' or 'Next: treatment' -> treatment animation (tunnels, graft, screw, button from Vitor's script, no treatment panel) -> 'Replay' or 'Finish visit'; AI picks pre-made animations in real time from what the doctor says; no layer-toggles card" (Philipp, 2026-11-28, relayed by Firstmate). The doctor talks; the stage must not need operating.
Flow: the live visit opens with the microphone and the live transcription running. `Show the problem` plays the problem animation; then `Replay` or `Next: treatment`. The treatment animation plays (tunnels, graft, screw and button, from the treatment script of D-029); then `Replay` or `Finish visit`. What is said stands as quiet text under the voice line.
Rules: no Listen, Play or timer buttons; no card of layer switches; no treatment panel; one solid button per step (D-035). The model only chooses among the animations that were made beforehand, from what the doctor says, while they say it; it never makes one up (D-029).
Replaces: the treatment panel and the doctor picking the treatment in it (FRONTEND.md "Two parts"); the show/hide switches and the pull-apart slider of the live visit; of D-028 and D-032, "the doctor picks, the app never guesses" as far as choosing which ready animation to play: the doctor's words now choose it. Their other rules stand: hand-written movements, no numbers, nothing called a simulation.
Open: how the choice is shown to be the model's and corrected by the doctor when it picks wrong is not decided.
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md "The flow and the rules now"

## D-034 — The take-home is one screen: the knee on the left, a pen-drawn slide deck on the right that replays the visit
Rationale: "take-home: one screen, knee only left animating, HUD-tilted pen-drawn slide deck right replaying the visit (problem then treatment, a summary slide per moment), page-turn, max 10 slides, 'All slides' overview, ask input creates new slides from visit data, 3 one-line fact boxes; no dashboard/tabs/transcript/chat" (Philipp, 2026-11-28, relayed by Firstmate). And earlier the same day: the patient's replay "plays back exactly that recording ... they see through what the doctor showed, not a new generated explanation".
Rules: one screen, no tabs. Left: the knee alone, animating with the slide. Right: one deck of pen-drawn slides, tilted like the other side panels (D-035), that goes through the visit in its order, the problem then the treatment, one summary slide for each moment; pages turn; ten slides at most; an `All slides` overview. An ask box makes new slides, only from what the visit holds. Three fact boxes of one line each.
Replaces: the two pages `Your visit` and `Explore` (FRONTEND.md 3.3), the dashboard of cards, the transcript page and the chat.
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md "The flow and the rules now"; the visit's recording: web/src/stage/recording.ts

## D-035 — The look, in one list: Lilac air, one glass card, tilted side panels, sentence case, one solid button per step
Rationale: decided piece by piece on 2026-11-28 and collected here on Philipp's request ("put EVERYTHING we decided into the notes"): the palette pick ("Lilac air ... looks amazing"), "one consistent card style instead of the mixed white/lilac cards", the "game-HUD feel ... cards tilted in 3D toward the centre", buttons named for what they do, and D-031.
Rules: palette Lilac air (tokens in `web/src/styles/tokens.css`). One card style, the home menu's glass card (`web/src/kit/GlassList.tsx`): small title, plain rows of label and value, hairlines between rows, no bullets or icons in rows. Panels beside the body are tilted towards the middle (`hud-left`, `hud-right` in `web/src/styles/hud.css`; `--hud-tilt`, `--hud-depth`); nothing changes shape under the pointer. Buttons say what they do, in sentence case; one solid button per step, the rest quiet. The profile's body is see-through with the region solid; only the home screen shows the solid body. The external genitals are left out of the body on every screen. No disclaimer, hint, sample or warning text (D-031).
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md "The flow and the rules now" and 4

## D-036 — `philipp_ui` is the source of truth for the UI; a merge into `main` keeps its UI and takes only the backend from `main`
Rationale: "philipp_ui is the UI source of truth; merging to main keeps our UI and takes only backend from main" (Philipp, 2026-11-28, relayed by Firstmate), after merges in both directions had brought older screens back.
Rules: stage work lands on `philipp_ui` first. When `philipp_ui` and `main` are merged, everything under `web/src/stage`, `web/src/body3d`, `web/src/kit` and `web/src/styles` is taken as `philipp_ui` has it; from `main` come the server, the routes, the data and the tools. A change to the UI made on `main` is carried over by hand or not at all.
Clash: D-004 says to push straight to `main`. That still holds for everything that is not the UI.
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: README.md "Branches"

## D-037 — Problems and treatments are a library of entries, played on the one stage
Rationale: "problems and treatments are a LIBRARY, not separate pages or picker cases. Each entry = a problem animation + its treatment animation ... the AI picks the matching entry from what the doctor said + the patient's input ... and starts explaining it on the same stage with the same controls" (Philipp, 2026-11-28, relayed by Firstmate).
Rules: one entry per problem: the region it belongs to, the words and the findings that point to it, the lane that keeps it, a problem player and a treatment player. Each player hands back the steps of a script (D-029) and how each step is shown (in the stage's knee, or in the knee drag). The live visit picks the entry from the patient's region, their findings and the doctor's words; with none pointing to one, the stage shows its own movement of what is damaged. Every entry plays with the same controls: the whole person, the zoom to the region, `Show the problem`, `Next: treatment`, the steps moving on with the doctor's words or a quiet `Next step`. The registry is `web/src/stage/library.ts`; other lanes add an entry there. Entry 1 is the ACL tear and its reconstruction (Vitor's scripts). Planned: tibial shaft fracture with an intramedullary nail and locking screws (Artem), the spine (Amina, Vitor).
Open: the take-home replaying an entry the same way is not built yet.
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: FRONTEND.md "The library of explanations (D-037)"

## D-038 — A visit filed under a region stays on it; other parts of the body that come up are kept for the take-home
Rationale: "if the injury is on the right knee and I say right shoulder it moves there, i beleive that the agent should only move the scren and the focus to wahtever is relevant to the injury", then "let's keep it for home" (Vitor, 2026-11-28). Before, `POST /api/live/prompt` answered `region: "body"` when nothing said pointed into the visit's region, and the stage left the knee. Now the answer keeps the region and returns those marks apart, in `elsewhere`; `POST /api/live/summary` passes them on and the take-home deck closes with one "Also mentioned in your visit" slide. This narrows D-026: the whole body is still where a visit with no region points. Tried against Gemini on 28 Nov: "your right shoulder has been sore" on a right-knee visit left the region on the knee and listed the humerus, scapula and clavicle; the summary kept them out of "what you have".
Rejected: letting Gemini unlock the view when it judges the remark relevant (a wrong unlock moves the camera off the knee in front of the patient, and it needs a second model call on every update); dropping the remark (the patient loses something the doctor said)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: CONTRACTS.md "Transcript to the structures to point at", "Summarise a visit for the patient"

## D-039 — For the demo a visit opens with a fixed code; no SMS is needed to show it
Rationale: "i think for demo we can do fixed code, its chill" (Vitor, 2026-11-28), after the choice was put as a fixed demo code against a real SMS code: the Vonage account has little credit left (docs/PLATFORM_CONSTRAINTS.md) and a text message that does not arrive would end that part of the demo on stage. The roles stay as plain as they are: the doctor is whoever runs the visit, the patient whoever opens it with the code; no accounts and no database, the record stays in the JSON files of `server/routes/record.mjs`.
Rules: the fixed code is the stage's sample code (`SAMPLE_VISIT_CODE` in `web/src/stage/sample.ts`) and is marked as sample in the code that accepts it (AGENTS.md: sample data is labelled as sample, in code and docs since D-031); it opens only visits the stage created, through the same check every other read goes through (`isUnlocked`), never around it; the save at `Finish visit` and the unlock use one visit id. The real path, the doctor's handover PIN and then the Vonage code (branch `amina/vonage-stage-2fa`), stays and is what is described as the product; whoever presents says the fixed code is for the demo.
Open: how the two live side by side (a server setting, or the handover PIN alone opening a demo visit) is for the lane that owns `server/routes/visits.mjs`; the stage's call that saves the record is with the frontend lane (LANES.md section 5).
Rejected: a database for two roles (nothing to query yet); the browser's local storage (the patient opens the visit on another device)
Source: user, 2026-11-28 · Decided: 2026-11-28 · Detail: CONTRACTS.md "Phone code" and "Take-home record"

## D-040 — The live visit shows one knee, is moved by one slider, and gives the doctor a panel to take the knee apart
Rationale: "its different versions which is super confusing, its not consistent"; "the leg movement is too zoomed in, you cant see it"; "no next step, only the drag would go to next step, or before - we keep it simple, and no replay button, only the slider"; "it should start to show its treatment right away"; "when the knee is showing, the doctor has no control, its just something they look at ... a box at the right side where we put the knee apart, deselect something to see more, so the doctor can use the time to actually analyze it instead of watching a prerecorded video" (Philipp, 2026-11-29, after trying the live visit on `philipp_ui`).
Rules:
- One knee look from the profile to the take-home. The same model, colours and see-through level in every step of the problem and the treatment; a step never swaps the see-through leg for the bare knee or back. Proposed look, for Philipp to confirm on screen: the detailed knee (bones white, ligaments coloured, the torn one red) inside the faint outline of the leg.
- The way in is one move: from the whole body the camera flies to the knee and the leg fades to its outline. No cut.
- A movement is framed so it can be seen: the camera is far enough back to show thigh and shin while the leg moves, and the angle does not switch during a movement.
- One slider per part moves through its steps, forwards and backwards. No `Next step` button and no `Replay` button; the small play and pause sign at the slider stays. What the doctor says still moves the slider on (D-033).
- The treatment starts playing as soon as the treatment part opens.
- The doctor's panel stands on the right during the live visit: pull the knee apart, and hide or show groups of structures. It works while an animation is paused or playing, so the doctor examines the knee instead of watching a film.
- One solid button per part stays: `Next: treatment`, then `Finish visit`.
Open: whether pulling the knee apart is also a step of the problem's own walk, or only a control in the panel (Philipp: "idk if we need this"); until decided it is only in the panel.
Order: this polish of the knee comes before any other case. The voice-driven spine flow (Vitor, branch `vitor/spine-voice`) is not merged into `main` or `philipp_ui` until it is done.
Replaces: in D-033 the `Replay` buttons and the quiet `Next step`; in D-033's "not there" list the card of layer switches and the pull-apart slider, which come back as the one doctor's panel
Rejected: keeping two knee looks, one for movement and one for detail (the change between them is what confuses); buttons to step through the walk (the slider does both directions)
Source: user, 2026-11-29 · Decided: 2026-11-29 · Detail: FRONTEND.md "Polish of the live visit (D-040)"
Changed 2026-11-29 (Vitor: "the leg is completely invisible", "make the leg way visible but transparent"): in the live visit the leg round the open knee is its skin, drawn as a see-through shell with the faint skeleton inside it, where it was the faint skeleton alone (`LEG_SKIN` in `web/src/body3d/stageScene.ts`). The panel's `Leg` switch takes both out. The take-home's quiet knee and a scan's pictures on the home screen are as they were.

## D-041 — Aikido side track: no more planted risks; the goal is the fewest open findings in the final scan
Rationale: Aikido's challenge page for this edition says "The team with the fewest remaining security vulnerabilities in their hackathon project wins, subject to submission verification", shown by screenshots of the final scan and checked on site in the workspace (https://aikido-dev.notion.site/Aikido-Challenge-4245cb88a3828043a080fa7e9c416185, read by a research agent on 2026-11-28; three other teams' copies of the organiser manual say "the most secure build wins"). Fix counts, tool counts and planted rounds do not score, and a plant open at the deadline counts against us. Our own log shows Aikido flagged 6 of 22 plants; the rest left no trace in the workspace.
Rules: the red agent is stopped (last plant: round 22, 28 Nov 23:29, fixed 23:55). Blue and the lane owners close the real open findings; an ignore needs a short reason a reviewer accepts. A commit subject names an Aikido tool only when that tool detected the issue. Proposed for the team: code freeze at 11:30 on 29 Nov, then a full rescan of the latest commit and the screenshots with the repository name visible.
Kept: the log of the 22 rounds in AIKIDO_SIDETRACK.md, as an honest table of what each tool caught and missed; it is the story for a tie, not the main case.
Open: how remaining findings are counted, whether ignored and pentest findings count, and the tie-break at zero (Q-006, Q-008): a person asks Aikido.
Replaces: D-006's "many fixes and many tools over time is the winning point"; the targets of D-011 and D-013
Rejected: planting what the scanners catch, for volume (it scores nothing under the rule and reads as gaming)
Source: user, 2026-11-28 ("yes tell her agent to execute this plan"); Amina told her agents to stop red and fix the open findings (her monitor agent, 29 Nov 00:04) · Decided: 2026-11-29 · Detail: AIKIDO_STRATEGY.md

## D-042 — The take-home answers questions with the model, every time
Rationale: "The questions in the take-home ask box seem deterministic and the slides don't seem to generate. A question that is not in the visit summary should be generated on the spot." Then, firm: "any question that goes beyond the visit summary must be a REAL AI call every time - never a ready-made/deterministic sample answer, not even as a silent fallback" (Philipp, 2026-11-29, through Firstmate). Measured the same morning: the take-home opened on the doctor's screen never unlocked the saved visit on the server, so the summary and every answer came back 403 and the sample's ready boxes and the "Not covered in this visit" card stood in.
Rules:
- The code typed on the doctor's screen opens the visit on the server too, as on the patient's own device.
- Every question asked in the take-home goes to the model, chips included, and its answer is drawn as a new presentation with its sources.
- One retry when the model fails or is slow, with a wait well above the model's own; then a calm "could not answer right now" slide with a way to ask again. Never a ready-made answer for a question the visit summary does not literally hold.
- A sample explanation may stand in only for one of the sample's own questions, word for word, whose boxes restate the sample doctor's sentences.
- While the answer is on its way, its slide is already up with the question as its title and a few calm words saying it is being drawn (allowed here, D-031).
Replaces: in Stage.tsx, drawing the sample's ready explanation at once when no model had answered the visit, and the sample's "Not covered in this visit" card as a fallback answer
Source: user, 2026-11-29 · Decided: 2026-11-29

## D-043 - Gradium transcribes the doctor's live microphone
Superseded by D-044.

The stage and `/live/` send the doctor's phrases to the Gradium route used by patient voice questions. Gemini continues to interpret the transcript for anatomy and stage routing. The stage keeps browser speech recognition as its startup fallback.
Source: Amina, 2026-11-29. Replaces the doctor transcription choice in D-024. Detail: CONTRACTS.md "Hear the doctor".

## D-044 - Gemini transcribes speech and Gradium generates playback

In a 48-phrase paired holdout with generated speech, Gemini Flash-Lite preserved every required phrase on 45 clips and Gradium on 33. Gemini was faster on all 48 clips. Amina chose Gemini for doctor and patient transcription and Gradium for read-aloud audio on 29/11/2026.

## D-045 — The knee's two parts wait at each step's end for the doctor's word
Rationale: "we will stop after each step and allow the doctor to trigger the next step with the proper keywords ... so that the doctor has more control over the demo"; "each step goes over a pretty clear part of the video, so we can have some clear keywords to trigger the next steps" (Vitor, 2026-11-29). Before, each step ran seven seconds on a clock whether or not the doctor had finished the sentence, and a sentence moved the walk on only when it shared two words with one of the next two steps.
Rules:
- In the live knee visit (the ACL entry of D-037) each step of the problem and of the treatment plays to its end and holds there. It moves on when a finished phrase from the microphone holds a cue word of the next step (`CUES` in `web/src/stage/liveAnimation.ts`). Only the next step listens: a phrase moves one step, never two and never back, and a cue said before its step is up is lost.
- Each part also opens on the doctor's word, with no button pressed ("i dont want to click show the problem, i want it to start automatically when I say where the ACL is"; "same for the treatment", Vitor, 2026-11-29): the problem when a phrase says where the ACL is and nothing has been shown yet, the treatment when a phrase names the operation or its keyhole and the problem has reached its last step (`opensPart`). Naming the ligament alone ("your ACL is torn") opens nothing. `Show the problem` and `Next: treatment` stay as the way in by hand. A part opened this way is, like one opened by hand, not turned back by the transcript route's answer for the talk before it.
- "Let's go to the next step", or a like plain ask to move on, moves the visit one step whatever that step is, and opens the part that comes next between parts (`asksForNext`): the spoken way on when a step's own cue was missed ("in case the proper thing doesnt work we can say to move forward", Vitor, 2026-11-29). Plain phrases and not the model, so it answers as fast as a cue and needs no server change.
- The model no longer turns the visit back from the treatment to the problem ("let's stop going back", Vitor, 2026-11-29): the route judges the last sentence alone, and a sentence in the treatment that reads as the problem started the problem over from its first step. `Back to the problem` is the way back. The model may still open the treatment when an operation is named.
- Nothing said moves a part back to an earlier step either ("if I go to the 2nd step of the problem, i shouldnt be allowed to move back to the 1st step, this creates a better sotry for the demo", Vitor, 2026-11-29). Cue words never did. Two moves of the model are closed: how it happened told again once the problem's walk is up no longer shows the injury alone in the walk's place, and a graft named after the treatment has left its first step no longer starts the treatment over. Going back stays possible by hand only: the slider, the play sign at a part's end, `Back to the problem`.
- By hand: the right arrow or Page Down, or the play sign at the waiting slider, moves one step on, so a word the transcript missed never leaves a part unfinished with its button away.
- While a part waits, a step plays in half the time, 3.5 s where it took 7, the movement itself at twice the speed ("can we speed up the animation in 2x? it is a bit too slow now", Vitor, 2026-11-29): the camera still gets about a second to arrive, and the dwell to read at the step's end is gone, because the step stands until the doctor moves on. Played through, the pace is as before, with its dwell.
- It waits only while words can come. With the microphone off, the voice switch off, the visit's own recording playing, or `?autoplay=1` in the address, both parts play through as before. Every other entry of the library plays through.
- The cue words are hand-written from the step sentences of `server/treatments/knee.json` (D-029). A word several steps share ("graft", "tendon", "torn") is not a cue.
- The doctor says the cue as a short phrase and then pauses: the words arrive only when a phrase ends (`web/src/live/phrases.ts`).
Measured 2026-11-29 with generated speech (macOS voices: a sample, not a person) through `POST /api/live/transcribe`, 825 phrases: with three English voices the step's cue was still in the text for 162 of 165 phrases in quiet, 153 of 165 with hall chatter mixed in, 163 of 165 spoken fast; the route answered in 1.2 to 1.3 s at the median and 2.5 s at worst. A German and a Brazilian voice reading the English came back partly in their own language (Q-026). On four written ways of telling the visit the table opens no step early and stalls on none, except where the doctor previews the next step in the current one, which no word list can tell apart.
Replaces: in D-033 the button as the only way to start each animation, and the talk turning the visit back to the problem (CONTRACTS.md `topic`); in D-040 "The treatment starts playing as soon as the treatment part opens" after its first step, and the problem playing through by itself (Vitor, the morning of 2026-11-29). Settles Q-024 as a hold on every step of both parts.
Rejected: five anchors with the slider flowing on between them (Q-024): two rules for the doctor to keep in mind where one will do.
Source: user, 2026-11-29 · Decided: 2026-11-29 · Detail: `web/src/stage/liveAnimation.test.ts`, `server/test/live_cues_eval.mjs`

## D-046 — The knee reader can be lent by Vitor's Mac mini, at a public address
Rationale: "i want to export an endpoint on my macmini ... that exposes the knee scanning model so that we dont rely on exxternal compute"; "i want someone outside of my network to be able to access it" (Vitor, 2026-11-29). The reader needs Python, PyTorch and 0.9 GB of weights (`mri/knee/README.md`); the Docker image is Node only, and a teammate's machine has the reader only after `mri/knee/setup.sh`.
Rules:
- The lending machine runs `mri/serve/server.mjs`: the three routes of `server/routes/mri_read.mjs` and nothing else, on its own loopback port, made public by a tunnel that starts on that machine (Tailscale Funnel in `mri/serve/setup.sh`). No port is opened on a router.
- Every call but the health check needs the machine's token (`MODEL_TOKEN`, 32 characters or more, in that machine's `.env`). The service does not start without one. A caller without it is refused before its upload is read.
- A server borrows the reader with `MODEL_URL` and `MODEL_TOKEN` in its `.env` ("an .env that has a MODEL_URL that we can set, if unset we drfault to local", Vitor, 2026-11-29). Set, knee scans go to the lending machine; unset, every scan is read on the server itself, as before. Spine scans always stay on the server. The browser never sees the address or the token.
- With `MODEL_URL` unset nothing in the server behaves differently: that is the condition on which it is on main ("u can keep in main but w the url", Vitor, 2026-11-29, after "do not change my code").
- When the lending machine gives no answer, the server's own reader reads the scan if it is installed; otherwise the answer is 502 `reader_unreachable`.
- The lending machine holds no partner key. The check of which body part a sent-in scan shows (Gemini) stays on the borrowing server.
- A sent-in scan is deleted on the lending machine when its answer is sent, as on any server (CONTRACTS.md "AI pre-read of a scan"); the borrowing server holds it in memory only.
- The pre-read stays what D-027 made it: research use, labelled, for the doctor to confirm (R3). The model's licence question is unchanged (Q-016).
Source: user, 2026-11-29 · Decided: 2026-11-29 · Detail: `mri/serve/README.md`, `server/test/mri_lend.test.mjs`
