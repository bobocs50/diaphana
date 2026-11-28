# Model accuracy

<!--
Status: snapshot - measured 2026-11-28; changes when a reader is retrained or re-measured
Checked against: c9f48c3
-->

How well the two scan readers do, measured on public labelled scans. Decision and alternatives: D-027. Details per reader: `mri/spine/README.md`, `mri/knee/README.md`.

Both readers give an AI pre-read for the doctor to confirm. Neither is a diagnosis (R3).

## In one line each

- **Knee reader (ACL):** tells an injured ACL from a healthy one with AUC 0.89; at the cut-off the app uses it is right on 87% of knees (662 of 757).
- **Spine reader (herniated disc):** ranks the herniated level first in 66% of patients and in its top two in 93%; per disc, AUC 0.88.

## Knee reader

Open pretrained model `Volkopat/rsna-knee-2026-c9cu`, first 8 of its 64 members, fed one sagittal series. Tested on 757 KneeMRI knees (575 healthy, 138 partial tears, 44 complete ruptures) that the model was not trained on and on which nothing was tuned.

| Question | AUC | 95% interval |
|---|---|---|
| Injured (partial or ruptured) against healthy | 0.891 | 0.861 to 0.918 |
| Complete rupture against the rest | 0.936 | 0.917 to 0.953 |
| Partial tear against healthy | 0.858 | 0.820 to 0.894 |

What the app marks, at its cut-offs (0.5 "possibly injured", 0.7 "likely injured"):

| Knees | Not marked | Possibly | Likely |
|---|---|---|---|
| Healthy (575) | 533 (93%) | 37 | 5 |
| Partial tear (138) | 52 (38%) | 16 | 70 |
| Complete rupture (44) | 1 | 5 | 38 (86%) |

- Marked at all ("possibly" or "likely"): 129 of 182 injured knees (71% sensitivity); 533 of 575 healthy knees left alone (93% specificity); 662 of 757 right overall (87%).
- Complete ruptures: 43 of 44 marked, 38 of them "likely".
- Weak spot: 52 of 138 partial tears are not marked.
- Only the ACL is validated. The model's other eleven scores have no labels to check against and are not shown.
- Speed: about 3 to 4 s per knee on an Apple M4, 7 to 9 s on the laptop.

## Spine reader

Our own: it measures from the disc and canal outlines how far each disc reaches behind the vertebral line and feeds a small logistic regression. Trained and tested on the SPIDER dataset: 159 patients in 5-fold cross-validation, 49 patients held out.

| Question | Cross-validation | Held out |
|---|---|---|
| Is this disc herniated (per disc, AUC) | 0.877 | 0.962 |
| Sensitivity / specificity per disc, at the reader's threshold | 0.84 / 0.82 | 1.00 / 0.86 |
| Herniated level ranked first (patients with one herniated level) | 29 of 44 (66%) | 14 of 14 |
| Herniated level in the top two | 41 of 44 (93%) | 14 of 14 |
| Herniation or bulging (per disc, AUC) | 0.941 | 0.945 |
| Disc narrowing (per disc, AUC) | 0.946 | 0.929 |
| Advanced degeneration, Pfirrmann 4 or 5 (per disc, AUC) | 0.939 | 0.947 |
| Does this patient have any herniation at all (per patient, AUC) | 0.69 | 0.75 |

- Quote the cross-validation numbers. The held-out set is small (16 herniated discs) and came out on the lucky side.
- It ranks where to look; it cannot say a spine has no herniation (last row). The app therefore always shows a first place to look and never a clean result.
- These numbers use the dataset's own outlines. With outlines from the open segmenter TotalSpineSeg the measured protrusion agrees closely (correlation 0.87, 22 scans); on one scan of the three demo cases the first two levels swap.
- One subgroup of 47 patients does clearly worse (AUC 0.78).
- Speed: under 1 s with outlines; about 2.5 minutes when the segmenter has to draw them first.

## What was tried and not used

| Candidate | Result |
|---|---|
| Gemini reading the pictures, zero-shot | Called 6 to 9 of 10 healthy knees injured; found 1 of 8 herniations |
| Gemini with labelled examples, knee | AUC 0.86 on 50 knees, but only with a hand-drawn box round the ACL (0.83 with a detected box) |
| Gemini with per-disc crops, spine | Right level flagged in 4 of 13 patients |
| SpineNetV2 (open, non-commercial) | Right level first in 36 of 57 patients (63%); flags a disc in 73% of patients with no herniation |
| Our own knee classifier | AUC 0.84 on 184 held-out knees; adding it to the pretrained model gained 0.02, within noise |

## 8 members or all 64 (knee)

Measured on 240 of the 757 knees (44 ruptured, 80 partial, 116 healthy, drawn before any scoring), all 64 members scored, AUCs weighted back to the 757's mix, paired bootstrap against the 8 the app uses.

| Question | 8 members | 64 members | Difference (95% interval) |
|---|---|---|---|
| Injured against healthy | 0.880 | 0.882 | +0.002 (-0.013 to +0.018): noise |
| Partial tear against healthy | 0.844 | 0.846 | +0.001 (-0.018 to +0.021): noise |
| Complete rupture against the rest | 0.938 | 0.946 | +0.009 (+0.003 to +0.016): real, small |

- Ruptures rated "likely": 38 of 44 with 8 members, 41 of 44 with 64. Healthy knees: unchanged.
- Cost on an Apple M4: about 4 s per knee for 8 members, 33 s for 64; weights 0.9 GB against 7.2 GB.
- The app stays on 8: for its main question, whether the ACL is injured, 64 are no better.

## Not measured

- Either reader on scans from another hospital or scanner than its test dataset.
- Gemini naming the region of a scan: right on every scan we sent, but that was a handful of calls, not a test.
