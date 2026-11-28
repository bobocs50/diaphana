# Knee requests to F13 Espresso: what comes back

<!--
Status: current - measured 28 Nov 2026, 82 calls (2 of them 429), sequential, >= 650 ms apart
Checked against: d361c09
-->

For the lane "Transcript to F13 request" (docs/LANES.md): which `f13Prompt` wordings give the fast
`<g data-part="…">` diagram, and which `data-part` names it holds, so `marks[].partId` can match (D-010, D-017).
Every row below is from calls made today. n = calls with that exact wording. Machine-readable: `server/test/fixtures/knee_f13_parts.json`;
one SVG per diagram: `server/test/fixtures/f13/`. Eval: `node server/test/live_eval.mjs`.

## The short version

- F13 has exactly **two** knee diagrams in the fast format. Every fast knee reply was byte-identical to one of them
  (apart from a random id prefix and the accent colours below). Wording only chooses which one.
- **Anterior** ("The knee joint from the front", viewBox `-322 -236 640 472`, a right knee, kneecap taken away and drawn dashed):
  `fibula, femur, posterior-cruciate-ligament, tibia, anterior-cruciate-ligament, articular-cartilage, patella, lateral-meniscus, medial-meniscus, lateral-collateral-ligament, medial-collateral-ligament`.
  `femur` is **two** `<g data-part="femur">` groups: paint with `querySelectorAll`, not `querySelector`.
- **Lateral / section** ("The knee joint in section", viewBox `-327 -236 640 472`):
  `synovial-fluid, joint-capsule, synovial-membrane, meniscus, articular-cartilage, femur, tibia, quadriceps-tendon, patellar-ligament, patella`.
- Part names **cannot be steered** by the request. "ACL", "ACL (id acl)", "MCL" all still give `anterior-cruciate-ligament` etc.
  "Names follow the words of the request" (PLATFORM_CONSTRAINTS) holds only in the sense that the words pick a canned diagram.
- Anything F13 has no canned diagram for (an injury word, posterior/medial/top views, a German or Spanish request) is
  drawn **freehand**: 4–22 s on the first call, `<g id="component-N">` with a `<!--name-->` comment, no `data-part`, no `<text>` labels at all.
- Repeating an exact request returns the identical SVG, often in 0.2–0.4 s, freehand ones too (c620a794 three times in 0.8–1.6 s
  after a 14.4 s first call). Looks like a response cache on F13's side (inference from the timings and hashes, not documented).
  So the first call of a novel freehand wording is the slow one; fixed wordings stay fast.

## Use these

| Request wording | Diagram | Typical s | Stable | Notes |
|---|---|---|---|---|
| `anterior view of the human knee joint, labelled` | anterior | 0.3 (first call earlier today 1.2–2.4) | 6/6 identical | incl. `language` de/tr/ar and `labels: true` |
| `anatomy of the knee joint, labelled` | anterior | 0.3 | 3/3 | incl. `language: de`, `labels: true` |
| `lateral view of the human knee joint, labelled` | lateral | 0.3 | 5/5 | incl. `language: de` + `labels` |
| `anatomy of the knee joint, labelled, with the anterior cruciate ligament highlighted` | anterior + accent on both cruciates | 0.3 | 5/5 | |
| `anatomy of the knee joint, labelled, focusing on the medial meniscus` | anterior + accent on both menisci | 0.6 | 4/4 | |

Also fast with the same anterior diagram, n=1 each: `front view …`, `anterior view of a left/right human knee joint, labelled` (still a right knee),
`anatomy of the knee joint` (no "labelled"), `… showing femur, tibia, fibula, patella, ACL, PCL, medial and lateral meniscus`,
`…, labelled. Clean medical illustration.`, `…, labelled: ACL, PCL, MCL, LCL`, `the knee joint, labelled`, `knee anatomy`, `diagram of the knee joint`,
`labelled textbook diagram of the human knee`, `anatomy of the knee joint, bent, labelled`, `the ligaments of the knee, labelled`,
`the tibial plateau with the menisci and cruciate ligaments, labelled`, `Anatomie des Kniegelenks, beschriftet` (n=2, English labels).
Fast with the lateral diagram, n=1 each: `side view …`, `sagittal section …`, `cross-section …`, `lateral view of a left knee joint, labelled`,
`the knee joint with the patellar tendon and quadriceps tendon, labelled`, and the contract's own example f13Prompt (see Avoid).

**Accent.** Naming a structure can make F13 colour one *group* in its accent yellow `#ffcf22`, grey the other soft parts
(`#bfbfbf`, `#e8e8e8`) and add "Picked out in the accent: …" to `<desc>`. Same ids and geometry. Groups seen (n=1 unless above):
cruciates (`the knee joint with the ACL, labelled`, `the cruciate ligaments of the knee, labelled`), menisci (`the menisci of the knee, labelled`),
collaterals (`…, with the medial collateral ligament highlighted`), patella (`…, with the patella highlighted`),
articular cartilage (`…, with the articular cartilage highlighted`), and in the lateral diagram `patellar-ligament` and `quadriceps-tendon`
(`lateral view …, labelled, with the patellar ligament / quadriceps tendon highlighted`). It always picks a group, never one side:
no wording accented the ACL alone or the medial meniscus alone. In the plain anterior diagram the four ligaments are already `#ffcf22`,
so a yellow "important" mark from us may not stand out on them.

## Avoid these

| Request wording | What came back | s (first call) |
|---|---|---|
| `posterior view …`, `back view …`, `the knee joint from behind, labelled` | freehand component drawing | 3.9, 16.1, 21.9 |
| `medial view of the human knee joint, labelled` | freehand | 18.7 |
| `the menisci of the knee seen from above, labelled`; `top view of the tibial plateau showing the medial and lateral menisci, labelled` | freehand, comments `tibial plateau, meniscus` | 14.1, 21.7 |
| `the human knee joint` (no "anatomy"/"labelled"/"diagram") | freehand | 9.8 |
| Injury words: `… with a torn anterior cruciate ligament`, `ACL rupture, …`, `… injured knee …`, `… medial collateral ligament sprain …`, `… torn medial meniscus …`, `… with osteoarthritis …` | freehand; names like `torn ACL`, `ACL`, `meniscus`, `leg`, `skin` | 9.8–16.9 |
| `anatomy of the knee joint, labelled, with the medial meniscus highlighted` | freehand, 4/4 (only `focusing on` works) | 14.4 |
| `anterior view of the extended knee joint with the patella in place, labelled` | freehand | 14.6 |
| `anatomy of the knee joint showing the bursae, labelled` | freehand | 12.8 |
| Request written in German or Spanish: `Vorderansicht des menschlichen Kniegelenks, beschriftet`, `Kniegelenk von vorne / von der Seite / im Längsschnitt, beschriftet`, `anatomía de la rodilla, con etiquetas` | freehand, no labels | 11.2–18.4 |
| The CONTRACTS.md example `Labelled side view of a left knee: femur, tibia, patella, ACL (id acl), PCL (id pcl), medial meniscus (id meniscus-medial). Clean medical illustration.` | fast, but the **lateral** diagram: no ACL, PCL or medial meniscus, so its own example marks (`acl`) can never match | 1.3 |
| `… with the lateral meniscus highlighted` | fast anterior, but no accent at all (n=1) | 1.3 |

## Label language

Tested on the anterior and lateral wordings (n=1 each): body `language: "de"` with and without `labels: true`, `language: "tr"`, `language: "ar"` + `labels: true`,
and the request words `… labelled in German`, `… with German labels`. All came back in 0.2–1.6 s as the **same** fast SVG with **English** `<text>`
labels and English `data-part` ids. A request written in German either gives the same English diagram (`Anatomie des Kniegelenks, beschriftet`, 2/2)
or tips into the slow freehand format with no labels (`Vorderansicht …`, `Kniegelenk von vorne …`). This matches the guide: `labels`/`language` shape drawings only.
**No way found to get non-English labels in the fast format.** So `f13Prompt` should stay English. What the SVG offers instead: each label is
`<g data-label="<part id>">` holding a leader line and one or two `<text data-role="label">` lines, so the frontend can swap those texts for
translated names keyed by `data-label` (not tried). No catalogue entry added for language, since nothing worked.

## Never a named part in either fast diagram

Posterior structures as seen from behind, the popliteus tendon, bursae, the fat pad, the hamstring and quadriceps muscles, bone bruise,
a separate ACL bundle, any meniscus horn, and "skin". In the anterior view: no `patellar-ligament` or `quadriceps-tendon`, and `patella`
is drawn as a dashed outline. In the lateral view: no cruciate or collateral ligaments and only one `meniscus`.
A tendon question (patellar tendon, quadriceps tendon) has to use the lateral diagram.

## Open gaps

- n=1 for most accent wordings and for every freehand wording; the accent groups listed above were not repeated.
- The vendor cache makes repeats look more stable than a cold call; a cold call of the two fixed wordings was 0.3–1.4 s today.
- Freehand drawings were not checked for repeatability across a cache expiry, and not used: they lack `data-part`.
- Not tried: `photo: true`, other body parts, a left knee drawn as a left knee (no wording produced one).
