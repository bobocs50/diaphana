# Overview

<!--
Status: current - changes when the idea, the flow or a non-claim changes
Checked against: cef12ea
-->

## 1. The idea
A doctor marks a diagnosis on an F13 diagram, and the patient explores it at home at their own level (D-003).

## 2. The flow
1. Doctor enters diagnosis and profile; F13 draws an SVG with one named part per structure.
2. Doctor taps parts red or yellow, circles a spot, pins a note, sends a link.
3. Patient sees the diagram, a 3D view and notes, restyled by an age slider.
4. Patient asks "Why?", "Simpler please" or taps a part; agents build a new checked board.
5. Doctor sees which boards were opened and what stayed unclear.

Full workflow, build order and demo script: F13_TRACK.md. API shapes: CONTRACTS.md.

## 3. Tracks
- Open Innovation track, judged on creativity and technical complexity with a bonus for partner tech (D-021, JUDGING.md).
- Aikido side track: plant, find, fix over the whole weekend (D-006), plan in AIKIDO_STRATEGY.md.

## 4. Standing non-claims
- Not medical advice; explanations are not checked by a clinician (R3).
- Does not diagnose; it only explains what the doctor marked (R3).
- Anatomy is one adult male reference model, not every body (R5, PLATFORM_CONSTRAINTS.md).
- Planted security risks are deliberate and harmless; the repo is not claimed to be the most secure (D-006).
