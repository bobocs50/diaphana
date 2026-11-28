# Product

<!--
Status: current - changes when the goal, the users or a non-goal changes
Checked against: 39211b5
-->

## 1. Goal
Doctors explain once. Patients understand at their own pace, at their own level (D-003).
For the hackathon: win the Open Innovation track on creativity and technical complexity, with partner tech as a bonus (D-021), and the Aikido side track with many fixes over time (D-006).

### 1.1 Why medical
Judges reward a wow effect in a space nobody has thought of yet, and technical depth (D-021). Education is saturated, so we take vector diagrams into the doctor-patient moment (D-008). Every demo choice should make a judge think "I never saw diagrams used this way".

## 2. The problem
- A visit is short. The patient hears a diagnosis like "partial ACL tear" once, in jargon, and forgets most of it.
- At home they search the web and get generic, scary or wrong pictures that do not show *their* problem.
- The doctor never learns what the patient did not understand until the next visit.

## 3. Users
| User | Wants | Gets |
|---|---|---|
| Doctor | Explain fast, be sure the patient understood | A 2-minute marking step, a send link, a dashboard of what stayed unclear |
| Patient (kid, teen, adult, senior) | Understand their own body problem without jargon | Their doctor's diagram, a 3D view, answers at their level |
| Family / carer | Help the patient | The same link, same level slider |

## 4. The two modes (D-009)

### 4.1 Live mode: the doctor's dashboard, during the visit
The doctor just talks; the live transcript becomes the F13 prompt, the SVG and then the 3D view (D-010, ARCHITECTURE.md 2.5). The doctor talks the patient through it on one screen (look: frontend_references/01, 03).
- Left: the F13 diagram of this diagnosis. The doctor draws a circle around the problem, taps parts red or yellow, pins a word.
- Centre/right: the 3D body (human-atlas). Every mark lights up the same structure in 3D, the rest fades, the camera turns to it. The doctor rotates it to show "this is how it looks in your knee".
- Side panel: plain-language facts, what happens next, trusted sources (Tavily), the age style picker.
- End: "Send to patient" makes the link or QR code.

### 4.2 Exploration mode: the patient at home
The patient opens the link and finds the same diagram, 3D view and notes, now at their own pace.
- Age slider restyles the same board (look: frontend_references/02).
- "Why?", "Simpler please", tap a part: a new checked board each time; board map to go back.
- Every tap and question goes back to the doctor's dashboard.

## 5. How human-atlas is used
human-atlas is the 3D body for both modes. We do not build anatomy ourselves.
1. F13 part id (`acl`) → anatomy name ("Anterior cruciate ligament") → atlas mesh ids (ARCHITECTURE.md 2.4).
2. Marked meshes glow red/yellow, everything else fades to a ghost, camera frames them.
3. Zoom out = show more systems around it (knee → leg → muscles).
4. Optional look: render the body as particles like frontend_references/03 and 11.

## 6. What it is (summary)
- A diagram of exactly this diagnosis, drawn by F13 as live SVG with one named part per structure (R1).
- Marking in 2D (tap red/yellow, circle, pin) that lights up the same structures in 3D (human-atlas).
- An age slider that restyles the same content from picture book to senior.
- Exploration boards ("Why?", "Simpler please", tap a part) built by a planner, builder and checker agent.
- A board map and a doctor dashboard.

## 7. What it is not
Standing non-claims are owned by OVERVIEW.md 4. In short: not medical advice, does not diagnose, one reference anatomy.

## 8. Why F13 and not an image model
Every part is a named SVG group, so it can be tapped, coloured, pinned, mapped to 3D and restyled while keeping the same ids. A flat image cannot do any of this (notes/F13.md).

## 9. Success for the demo
The 2-minute demo script in F13_TRACK.md runs end to end on the knee case (Q-004), live against F13.
