# Knee MRI reader

A research pre-read of one knee MRI. It gives one score for the anterior cruciate ligament (ACL) and puts it in a band:
`none`, `possible` or `likely`. A doctor confirms it. It is not a diagnosis and not medical advice (R3).

The scores come from an open model, [Volkopat/rsna-knee-2026-c9cu](https://huggingface.co/Volkopat/rsna-knee-2026-c9cu).
We run 8 of its 64 members (the `soups2` bag) and average them. Chosen in D-027.

## Run it

```sh
sh mri/knee/setup.sh                                          # venv, pinned packages, weights, 3 demo knees
mri/.venv/bin/python mri/knee/read.py mri/data/kneemri/482432-6.pck
mri/.venv/bin/python mri/knee/read.py some_volume.npy --side left
mri/.venv/bin/python mri/knee/read.py path/to/one_sagittal_dicom_series/
mri/.venv/bin/python -m pytest -q mri/knee/test_read.py        # add -k "not RealModel" to skip the model run
```

- Input: a `.npy` or KneeMRI `.pck` array shaped (slices, rows, cols), or a folder with one sagittal DICOM series.
- A `.pck` is opened with an unpickler that accepts numpy arrays and nothing else. A `.npy` is read without pickles.
- An array needs `--side`, unless it is one of the demo knees: those use the dataset's `kneeLR` flag to order the slices.
- Output: one JSON object on stdout. Logs go to stderr.

```json
{"region": "knee", "reader": "rsna-knee-c9cu-soups2-x8", "seconds": 8.1, "device": "mps",
 "acl": {"score": 0.935, "band": "likely", "cutoffs": {"possible": 0.5, "likely": 0.7}},
 "unvalidated": {"mcl": 0.619, "medial_meniscus": 0.789, "...": "11 scores"},
 "caveats": ["..."], "input": {"kind": "pck", "slices": 33, "pixel_mm": 0.56, "...": "..."}}
```

- On failure: `{"error": {"code": "...", "message": "..."}}` and a non-zero exit.
- Codes: `usage`, `not_found`, `unsupported_input`, `unsafe_pickle`, `bad_volume`, `side_unknown`, `no_dicom`,
  `not_sagittal`, `several_series`, `unreadable_pixels`, `not_installed`, `bad_weights`, `bad_device`, `internal`.

## What we measured

Two sets of KneeMRI knees. The model card says it was trained only on the RSNA 2026 challenge data, so all of them
were new to it.

**The clean set: 757 knees** (575 healthy, 138 partial tears, 44 complete ruptures). These are all the knees outside
the first 160 of the archive. Nothing was chosen on them: the cut-offs below were fixed before this run (2026-11-28,
on an Apple M4).

| ACL score | AUC | 95% CI (bootstrap) |
|---|---|---|
| injured (partial or ruptured) vs healthy | 0.891 | 0.861 to 0.918 |
| complete rupture vs the rest | 0.936 | 0.917 to 0.953 |
| partial tear vs healthy | 0.858 | 0.820 to 0.894 |

Bands at the cut-offs 0.5 (`possible`) and 0.7 (`likely`), on the clean set:

| Knees | none | possible | likely |
|---|---|---|---|
| healthy (575) | 533 (93%) | 37 (6%) | 5 (1%) |
| partial tear (138) | 52 (38%) | 16 (12%) | 70 (51%) |
| complete rupture (44) | 1 (2%) | 5 (11%) | 38 (86%) |

- About 1 healthy knee in 14 is marked (42 of 575 at 0.5 or above), and about 1 in 100 as `likely`.
- `likely` does not catch every rupture: 38 of 44 did, 5 more were `possible`, and one scored 0.461 and was not marked.
- More than a third of partial tears are not marked at all (52 of 138).

**The first 160 knees** (115 healthy, 34 partial, 11 ruptured), where the cut-offs were picked, looked better on
ruptures and are kept here only to show the difference: AUC 0.889 and 0.962, and all 11 ruptures scored `likely`.
On all 917 knees together the AUCs are 0.891, 0.941 and 0.858.

- Thresholds are not stable: fitted on one half of the knees, the best cut-off was 0.39; on the other half, 0.55.
- Speed, one knee, wall time with model loading: about 8 to 9 s on Apple MPS (13 to 17 s on a cold start in our runs),
  30 to 40 s on CPU. CPU and MPS gave the same 12 scores to 3 decimals on the 3 demo knees.

## What it can and cannot say

- Only the ACL score is validated. KneeMRI has ACL labels only.
- The 11 other scores sit under `unvalidated`. We have no labels to check them. The server does not show them (D-027).
- Partial tears are the weak spot: 52 of 138 scored in `none` on the clean set.
- Scores are rankings, not probabilities. The model card says so too.
- One sagittal series only. The model was built for up to six series (sagittal, coronal, axial; with and without fat
  suppression). The other five inputs are masked.
- A DICOM series is assumed to be fat-suppressed and fluid-sensitive, like KneeMRI. The reader does not check this.
- One hospital: KneeMRI comes from one Siemens Avanto 1.5 T scanner in Rijeka (2006 to 2014).
- Pixel spacing is assumed for arrays: 0.56 mm in-plane, 3.6 mm between slices. KneeMRI ships no geometry. These values
  come from a secondary source (PMC8617867, section 2.1). DICOM input uses its own headers.
- Side: the model mirrors left knees. If the side or the slice order is wrong, medial and lateral scores may swap.
  KneeMRI's `kneeLR` flag orders the slices, but the dataset does not say which value is the left knee. So no side is
  claimed for the demo knees (`"side": null`).
- We run 8 of the 64 members and skip the card's Synovitis adjustment. Our numbers are for this setup only.
- The model learned from labels that language models made from reports, not from radiologists (model card).

## Other options we measured (not shipped)

- **Our own classifier, averaged with this model.** On the same 160 knees (classifier scores from models that never saw
  the knee: 131 out-of-fold, 29 held-out), the average of rank-normalised scores reached AUC 0.912 for injured vs healthy
  against 0.889 for this model alone. The gain was +0.023, 95% CI -0.007 to +0.056. For rupture vs rest it was -0.004
  (CI -0.038 to +0.029). The gain is within noise, so the classifier is not part of the reader. Its weights would also
  raise an open question: it was trained on KneeMRI, which is NoDerivatives.
- **Gemini 4 Hydrogen with 12 labelled example crops**, given our classifier's predicted ACL box instead of the
  hand-drawn one: AUC 0.826 (CI 0.70 to 0.93) on its 50 held-out knees (25 healthy, 18 partial, 7 ruptured), against
  0.858 with the hand-drawn box. Difference -0.031, CI -0.112 to +0.038. It flagged 5 of 7 ruptures. 50 calls.

## Files

| File | What |
|---|---|
| `read.py` | the reader |
| `setup.sh` | idempotent setup: venv, packages, weights, demo knees |
| `requirements.txt` | pinned packages |
| `weights.sha256` | the model files and their sha256, at a pinned revision of the model repo |
| `fetch_demo.py` | streams 3 KneeMRI volumes from Zenodo into `mri/data/kneemri/` |
| `test_read.py` | free tests; one more runs the model when it is installed |

- The model code and weights are downloaded into `mri/knee/weights/` (gitignored), never committed (Q-016).
  The code is sha256-checked before it is imported. Each checkpoint's pickle is checked to reference only tensors
  and an OrderedDict, then loaded with `weights_only=True`.
- The demo knees go into `mri/data/kneemri/` (gitignored), never committed (Q-015). Each is the knee whose score sat
  closest to its label's median, so the demo shows typical knees, not the best ones:
  `1007800-5` healthy (0.297, `none`), `1026420-5` partial (0.56, `possible`), `482432-6` ruptured (0.935, `likely`).
- `cases.json` there holds each file's label and `kneeLR`, taken from the dataset's `metadata.csv`.
- Disk: 0.9 GB weights, 21 MB demo knees, plus the venv it shares with the spine reader (1.1 GB today).

## Licences, as read on 2026-11-28

Model ([model card](https://huggingface.co/Volkopat/rsna-knee-2026-c9cu), revision `e01bced`):

> CC BY-NC 4.0 (Creative Commons Attribution-NonCommercial 4.0 International), for the weights and code in this
> repository. This is the license type of the competition's winner license, and the RSNA data terms do not allow
> monetization. The timm library and the ConvNeXt ImageNet weights the trunk started from are Apache-2.0.

> **Research use only. Not for clinical use or diagnosis.** These models have not been reviewed or cleared by the FDA or
> any other regulator. They were trained on labels produced by language models, not by radiologists (see *Training
> data*). The competition data terms (RSNA MIRA) allow research use only.

Data ([KneeMRI on Zenodo](https://zenodo.org/records/14789903)):

> This dataset is licensed under a Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International License
> (CC BY-NC-ND 4.0).

It asks users to credit the Clinical Hospital Centre Rijeka, Croatia, and to cite: I. Štajduhar, M. Mamula, D. Miletić,
G. Unal, Semi-automated detection of anterior cruciate ligament injury from MRI, Computer Methods and Programs in
Biomedicine 140 (2017) 151–164, https://doi.org/10.1016/j.cmpb.2016.12.006.

Whether a non-commercial research model may be shown in the pitch is still open for the team (Q-016).
