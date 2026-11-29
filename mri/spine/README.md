# Lumbar spine reader (spine-geometry-v1)

A small tool that reads a sagittal T2 MRI of the lower back.
It measures each disc from L1-L2 down to L5-S1 (and T12-L1 when the scan shows it).
It ranks the levels by how much each disc looks like a herniation.
It prints one JSON object. It is a research sample, not medical advice (R3).

It belongs to the MRI step of the demo (D-022).
The app shows what it finds as an AI pre-read for the doctor to confirm, apart from the report's findings (D-027, which settled Q-014).

```mermaid
flowchart LR
  A[T2 volume .mha / .nii.gz] --> B{--mask given?}
  B -- yes --> C[mask in SPIDER labels<br/>or TotalSpineSeg labels]
  B -- no --> D[spineseg.py<br/>TotalSpineSeg on mps or cpu<br/>about 2.5 min]
  D --> C
  C --> E[spinefeat.py<br/>per-disc geometry and signal]
  E --> F[spinemodel.py<br/>4 logistic regressions<br/>model/spine_model.json]
  F --> G[read.py<br/>rank, flag, measurements, caveats]
  G --> H[one JSON object on stdout]
```

## Run it

```sh
mri/spine/setup.sh                 # packages + the three demo scans with their expert masks (about 13 MB)
mri/spine/setup.sh --segmenter     # also TotalSpineSeg and its checkpoints (2.1 GB download, 1.1 GB kept)

mri/.venv/bin/python mri/spine/read.py mri/data/spider/4_t2.mha --mask mri/data/spider/masks/4_t2.mha
mri/.venv/bin/python mri/spine/read.py mri/data/spider/57_t2.mha            # no mask: TotalSpineSeg draws it
mri/.venv/bin/python -m pytest mri/spine/test_read.py -q                     # free, no network, about 2 s
```

`setup.sh` is safe to run again. It creates `mri/.venv` only if it is missing. The knee reader shares that venv.
Downloads go to `mri/data/spider/` and `mri/spine/weights/`. Both are gitignored.
Each file is checked against the zip's CRC-32 and size; each archive against its published size; the demo scans
against sha256 values pinned in `fetch.py`.

Options of `read.py`:

- `--mask <file>`: a label volume on the same grid as the image.
- `--mask-kind spider|totalspineseg`: the label numbering of `--mask`. Default `spider`.
- `--device auto|mps|cuda|cpu`: where TotalSpineSeg runs. `auto` takes the Apple GPU if there is one.
- `--save-mask <file.nii.gz>`: keep the TotalSpineSeg mask. Pass it back later with `--mask-kind totalspineseg`.

Measured on the team Mac, 2026-11-28 (TotalSpineSeg on the Apple GPU via mps):

| Run | Wall time |
|---|---|
| Patient 4, 12, 57 with the expert mask | 0.4 to 0.6 s; 3.9 s on the very first run (cold imports) |
| Patient 57 without a mask (TotalSpineSeg on mps) | 163.8 s and 138.4 s (two runs), of which TotalSpineSeg 156.6 s and 131.8 s |
| Patient 4 without a mask | 158.5 s, of which TotalSpineSeg 152.3 s |
| Patient 12 without a mask | 139.6 s, of which TotalSpineSeg 134.1 s |
| Patient 57 again with the saved TotalSpineSeg mask | 0.6 s |
| `setup.sh` (demo scans) | 7.3 s |
| `setup.sh --segmenter` (packages + checkpoints) | 2 min 25 s |

## Output

Patient 4, one level shown, measurements shortened:

```json
{"region": "lumbar-spine", "reader": "spine-geometry-v1", "mask_source": "expert", "seconds": 0.5,
 "levels": [{"level": "L3-L4", "rank": 1, "herniation": 0.994, "flag": true, "bulging_or_herniation": 0.995,
             "narrowing": 0.999, "pfirrmann_ge4": 0.929,
             "measurements": {"protrusion_mm": 5.9, "canal_ratio": 0.88, "disc_height_mm": 3.7}}],
 "caveats": ["Research sample, not medical advice. The doctor's reading of the scan comes first."]}
```

- `levels` run from the top of the spine to the bottom.
- `rank` 1 is the highest herniation score in this scan.
- `herniation`, `bulging_or_herniation`, `narrowing`, `pfirrmann_ge4` are scores from 0 to 1. They rank discs. They are not probabilities.
- `flag` is true when the herniation score reaches the experiment's conservative cut-off (0.907). Few levels reach it.
- `mask_source` is `expert` for a mask given in SPIDER labels (for the demo cases, the dataset's own mask), else `totalspineseg`.
- `segmenter` appears only when TotalSpineSeg ran: weights release, device, seconds.
- On failure: `{"error": {"code": "...", "message": "..."}}` and exit code 1.
  Codes: `usage`, `image_not_found`, `mask_not_found`, `bad_image`, `bad_mask`, `mask_mismatch`, `no_discs`,
  `segmenter_unavailable`, `segmenter_failed`, `model_missing`, `internal`.

Measurements (mm values end in `_mm`; the rest are ratios):

| Key | What it is |
|---|---|
| `protrusion_mm` | How far the back of the disc reaches past the line joining the back corners of the vertebral bodies above and below. Largest value within 12 mm of the canal centre. |
| `protrusion_left_mm`, `protrusion_right_mm` | The same, on the slices left or right of the centre. |
| `protrusion_offset_mm`, `protrusion_side` | Where the largest protrusion sits, sideways from the canal centre (+ = the patient's left). Not validated. |
| `canal_depth_mm` | Front-to-back depth of the canal at the disc, central slices. |
| `canal_ratio` | That depth divided by the canal depth at the middle of the vertebrae above and below. Below 1 means narrower at the disc. |
| `canal_area_ratio` | The same idea, summed over the slices near the centre. |
| `disc_height_mm` | Mean disc height on the central slices. |
| `disc_height_vs_neighbours` | Disc height divided by the mean height of the discs above and below. |
| `disc_back_to_front_height` | Height at the back of the disc divided by height at the front. |
| `disc_depth_vs_vertebra` | Front-to-back length of the disc divided by that of the vertebral body above. |
| `disc_signal_vs_csf`, `nucleus_signal_vs_csf` | T2 brightness of the disc, and of its middle, divided by the fluid in the canal next to it. |

## How it was trained and tested

All numbers below are copied from the experiment's `results/results.json` and `results/tables.txt` (2026-11-28).

- Data: SPIDER, 218 patients with lumbar MRI and grades per disc level. 210 have a plain T2 series.
  Patients 107 and 152 were dropped: their grade rows and mask labels number the discs differently.
- Split by patient: 50 patients held out and never used for any choice (49 after dropping patient 152);
  the other 159 patients split into 5 folds for cross-validation. The split is in `model/split.json`.
- Features: geometry from the mask (protrusion, canal, heights), signal ratios, the disc's level, and each disc
  compared with the patient's other discs.
- Model: one class-balanced logistic regression per target. Herniation uses geometry and level only; the other three
  also use the signal ratios. The variants were chosen on cross-validation only.
- The final model was fitted on the 159 development patients. The demo patients 4, 12 and 57 are all held out.

Herniation, per disc:

| | Cross-validation (159 patients, 1,094 discs, 55 herniated) | Held out (49 patients, 344 discs, 16 herniated) |
|---|---|---|
| AUC | 0.877 | 0.962 (95% CI 0.94 to 0.98) |
| AUC of the level-only baseline | 0.766 | 0.819 |
| Patients with one herniated level: top-ranked level is it | 29 of 44 | 14 of 14 |
| ... it is in the top two | 41 of 44 | 14 of 14 |
| ... baseline top-ranked level is it | 20 of 44 | 8 of 14 |
| ... it is ranked first and flagged | 21 of 44 | 7 of 14 |
| Patients with no herniation: nothing flagged | 63 of 110 | 28 of 34 |
| Any herniation in the patient at all (patient-level AUC) | 0.694 | 0.753 |

Other scores, per disc AUC (cross-validation / held out):
bulging or herniation 0.941 / 0.945; narrowing 0.946 / 0.929; Pfirrmann grade 4 or 5: 0.939 / 0.947.

Checks on the masks:

- Growing or shrinking the expert masks by one voxel kept the held-out herniation AUC between 0.961 and 0.964, and top-1 at 14 of 14.
- On 22 patients scored with both the expert mask and a TotalSpineSeg mask: herniation AUC 0.826 vs 0.827,
  same top level in 18 of 22, protrusion differing by 0.62 mm on average, median disc Dice 0.886.
  On the 15 of them TotalSpineSeg was not trained on: AUC 0.733 vs 0.721, same top level in 12 of 15.

Where it is weaker (cross-validation and held-out scores pooled):

- L4-L5 herniation AUC 0.744 (33 herniated discs), against 0.910 at L5-S1 and 0.823 at L3-L4.
- SPIDER's own validation subset (36 patients) 0.757, against 0.918 on its training subset (172).
- The 20 series stored with a permuted direction matrix 0.737.

Demo cases, read with this tool (expert masks; the graded level is from SPIDER's `radiological_gradings.csv`):

| Patient | Graded herniation | Top-ranked level | Score | Flag |
|---|---|---|---|---|
| 4 | L3-L4 | L3-L4 | 0.994 | on |
| 12 | L4-L5 | L4-L5 | 0.687 | off |
| 57 | L4-L5 | L4-L5 | 0.842 | off |
| 4 via TotalSpineSeg | L3-L4 | L4-L5 (L3-L4 second, 0.952, also flagged) | 0.970 | on |
| 12 via TotalSpineSeg | L4-L5 | L4-L5 | 0.773 | off |
| 57 via TotalSpineSeg | L4-L5 | L4-L5 | 0.912 | on |

Patient 4 through TotalSpineSeg puts the graded level second. The experiment saw the same (its score 0.970 too).
With its expert mask, patient 4 gets the graded level first.

## What it can and cannot say

It can say which levels of one scan look most like a herniation, and show the measurements behind that.
It cannot say whether a herniation is there at all: the patient-level AUC is only 0.69 to 0.75.
So the product shows a ranked list with measurements. It never shows a "no herniation" result.

## Caveats

- One dataset. Every number comes from SPIDER. Other scanners and protocols are untested.
- Scores are rankings, not probabilities. A score of 0.8 does not mean an 80% chance.
- Never a "no herniation" verdict. An unflagged level, or a low score, can still be herniated.
- The side of a protrusion comes from the image header. SPIDER has no side label, so it was never checked.
- Only the disc within 12 mm of the canal centre is measured. A far-lateral herniation is outside that window.
- TotalSpineSeg's own training list names sub-004 and sub-012, which the experiment read as SPIDER patients 4 and 12.
  Their TotalSpineSeg masks may look better than on a new scan. Patient 57 is not on that list.
- A transitional sixth lumbar vertebra has no SPIDER number. TotalSpineSeg's L6 labels are dropped.
- Discs above T12-L1 are measured, because the model compares each disc with the others, but they are not listed.

## The segmenter

`spineseg.py` runs TotalSpineSeg 20261119 (weights release r20260730) through its Python API, in a child process,
so nnU-Net can use the Apple GPU and its progress output stays off stdout.
The pin is torch 2.15.0, shared with the knee reader. The earlier pin, 2.8.0, lacked one 3D pooling operation on the
Apple GPU, so the child sets `PYTORCH_ENABLE_MPS_FALLBACK=1` and such an operation runs on the CPU; the setting is kept.
On patient 4 the reader gave the same six levels, scores and millimetres with 2.8.0 and with 2.15.0.
The mask it produced for patient 57 was identical, voxel for voxel, to the experiment's mask made with torch 2.15.
`fetch.py` keeps only the fold-0 checkpoints and drops their optimizer state. It loads them with
`weights_only=True`, so the copy on disk holds only tensors and plain values.

## Retrain

`train.py` rebuilds `model/spine_model.json`. It needs the full SPIDER dataset, not the three demo scans:
the 210 T2 series (`images/<N>_t2.mha`, about 1.1 GB), their masks and `radiological_gradings.csv`
from https://zenodo.org/records/10159290.

```sh
uv pip install --python mri/.venv/bin/python -r mri/spine/requirements-train.txt
mri/.venv/bin/python mri/spine/train.py --images <dir> --masks <dir> --gradings radiological_gradings.csv
```

It keeps the experiment's split and choices and prints the cross-validated and held-out AUCs.
Run on the experiment's feature table, it reproduced the shipped model exactly and printed 0.877 / 0.962 and 29/44 / 14/14.

## Files

| File | Role |
|---|---|
| `read.py` | The command. One JSON object on stdout, logs on stderr. |
| `spinefeat.py` | Per-disc features. Same arithmetic as the experiment; the features matched its table exactly. |
| `spinemodel.py` | Scores the JSON model. No pickle, no scikit-learn. |
| `model/spine_model.json` | The four fitted models as numbers, with thresholds and the patient lists. |
| `model/split.json` | Which patients were held out, and the cross-validation folds. |
| `spineseg.py` | TotalSpineSeg wrapper and its label map. |
| `fetch.py` | Downloads for `setup.sh`, with the checks above. |
| `train.py` | Retraining (full dataset only). |
| `test_read.py` | A synthetic spine with one bulging disc; plus patient 4 when it has been fetched. |
| `requirements*.txt` | Pinned packages: reader, segmenter, training. |

The model was fitted with scikit-learn 1.9.1. Saved as plain numbers, it no longer depends on that version:
scored here, it matched scikit-learn's output within 5e-16 on all 1,454 discs of the experiment's table.

## Licences and credit

- SPIDER: CC BY 4.0. J. W. van der Graaf, M. L. van Hooff, C. F. M. Buckens, M. Rutten, J. L. C. van Susante,
  R. J. Kroeze, M. de Kleuver, B. van Ginneken, N. Lessmann. "SPIDER - Lumbar spine segmentation in MR images:
  a dataset and a public benchmark". Zenodo, doi:10.5281/zenodo.10159290; described in doi:10.1038/s41597-024-03090-w.
  The model's numbers are fitted on this data. The demo scans are unmodified SPIDER files.
- TotalSpineSeg: code LGPL-3.0 (https://github.com/neuropoly/totalspineseg). The licence of its released weights
  was not verified; treat them as an open licence question like Q-016 before they ship anywhere public.
- nnU-Net v2: Apache-2.0. SimpleITK: Apache-2.0. numpy, scipy, scikit-learn, torch: BSD-3-Clause. pytest: MIT.
- No ImageNet weights are used. The experiment tried a frozen ImageNet CNN; it was not kept.
