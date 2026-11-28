# Product

<!--
Status: current - changes when the goal, the users or a non-goal changes
Checked against: 39211b5
-->

## 1. Goal
Doctors explain once. Patients understand at their own pace, at their own level (D-003).
For the hackathon: win the F13 track on creativity (70%) and a real problem (30%) (R1, R2), and the Aikido side track with many fixes over time (D-006).

### 1.1 Why medical
Judges reward a wow effect in a space nobody has thought of yet; creativity is 70% (R2). Education is saturated, so we take vector diagrams into the doctor-patient moment (D-008). Every demo choice should make a judge think "I never saw diagrams used this way".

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

## 4. What it is
- A diagram of exactly this diagnosis, drawn by F13 as live SVG with one named part per structure (R1).
- Marking in 2D (tap red/yellow, circle, pin) that lights up the same structures in 3D (human-atlas).
- An age slider that restyles the same content from picture book to senior.
- Exploration boards ("Why?", "Simpler please", tap a part) built by a planner, builder and checker agent.
- A board map and a doctor dashboard.

## 5. What it is not
Standing non-claims are owned by OVERVIEW.md 4. In short: not medical advice, does not diagnose, one reference anatomy.

## 6. Why F13 and not an image model
Every part is a named SVG group, so it can be tapped, coloured, pinned, mapped to 3D and restyled while keeping the same ids. A flat image cannot do any of this (notes/F13.md).

## 7. Success for the demo
The 2-minute demo script in F13_TRACK.md runs end to end on the knee case (Q-004), live against F13.
