<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-on-dark.svg">
  <img src="docs/brand/lockup-on-light.svg" width="320" alt="diaphana">
</picture>

**Doctors explain once. Patients see through.**

Built at Big Berlin Hack 2026 (Open Innovation track + Aikido side track). An MRI is pre-read by models benchmarked on public scans and routed to its region, with the finding left as the doctor's call. The doctor talks while a 3D glass model animates hands-free, and the patient takes the same visit home with narrated slides and voice Q&A.

</div>

## What it does

| Part | What happens |
| --- | --- |
| Profile and MRI | Drop an MRI anywhere on the home screen (or try an example): the server runs a volumetric ML pre-read benchmarked on public datasets ([docs/MODEL_ACCURACY.md](docs/MODEL_ACCURACY.md)) and routes the scan to its region, knee or lumbar spine. The stage shows the scan's pictures and marks nothing the reader found: what is on them is the doctor's to say (not a diagnosis, R3; [mri/knee/README.md](mri/knee/README.md)). |
| Live visit | The doctor talks; the stage follows the words hands-free from the whole body into the region, through injury, instability, and treatment. One timeline slider scrubs every step; a side panel pulls the knee apart and hides structures (D-040). |
| Take-home | A Vonage SMS 2FA code unlocks the visit on any device: the same 3D anatomy synced to narrated, pen-drawn slides, hold-to-talk voice Q&A, and verified medical sources. |

## Technical overview

diaphana is split into three tightly decoupled layers connected by strict manifest-ID contracts ([docs/CONTRACTS.md](docs/CONTRACTS.md)):

- **Frontend (`web/`):** React 19, TypeScript, Vite 8, Three.js (`0.187`), and Motion (`14`). A single continuous 3D stage renders a particle-to-solid whole-body atlas (**2,126** BodyParts3D structures) and an MRI-derived knee (**48** SPL Knee Atlas structures) with a unified glass shader, coupled soft-tissue bending, lumbar spine neural/disc mechanics, a scrubbing timeline slider, a doctor pull-apart/layer panel (D-040), and a modular explanation library (`web/src/stage/library.ts`, D-037).
- **API server (`server/`):** Zero-dependency `node:http` server (`server/server.mjs`) with one route module per capability (`server/routes/*.mjs`). Enforces manifest-ID allowlisting on all LLM outputs, server-side citation phrase verification, write-token protected take-home persistence, per-IP rate budgets, and optional Aikido Zen runtime protection (`server/package.json`).
- **Volumetric MRI readers (`mri/`):** Isolated Python 3.12 environment invoked by the Node server over a structured JSON subprocess contract (`mri/knee/read.py`, `mri/spine/read.py`). Checkpoints are SHA-256 verified and loaded with `weights_only=True` (and a numpy-only unpickler for `.pck` volumes).

## How it flows

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/flow-on-dark.svg">
  <img src="docs/brand/flow-on-light.svg" alt="diaphana end-to-end flow: MRI ML pre-read, hands-free Gemini live visit, 3D glass stage, Vonage SMS handover, Gradium narrated take-home, and grounded voice Q&A">
</picture>

## In action

Captured live from the running app using sample patients and public KneeMRI (`482432-6.pck`) / SPIDER scans.

| **1. Drop an MRI on the home stage** | **2. Patient profile & real sagittal MRI scan** |
| :---: | :---: |
| ![Home screen with 3D body and MRI drop zone](docs/screenshots/01_home.png) | ![Profile with tilted glass HUD cards, translucent 3D body, and knee MRI slices](docs/screenshots/03_profile.png) |
| **3. Live 3D problem & instability (doctor talks)** | **4. Live 3D ACL reconstruction (tunnels, graft, screw & button)** |
| ![Live 3D knee showing torn ACL, doctor panel, and live transcript ribbon](docs/screenshots/04_live_problem.gif) | ![Live 3D ACL reconstruction animation with timeline scrubber and pull-apart panel](docs/screenshots/05_live_treatment.gif) |
| **5. Narrated pen-drawn take-home & voice Q&A** | **6. Second region: lumbar spine herniation (`?demo=spine`)** |
| ![Take-home screen with pen-drawn slides sketching in sync with the 3D knee and voice ribbon](docs/screenshots/06_takehome.gif) | ![Lumbar spine 3D view showing L3-L4 herniated disc fragment, cauda equina, and deflecting nerve root](docs/screenshots/07_spine_3d.png) |

## Benchmarks & models

### Why we evaluated and trained our own models

Off-the-shelf multimodal LLMs and existing open spine models were not reliable enough for a pre-read: zero-shot Gemini Vision called 6–9 of 10 healthy knees injured and missed 7 of 8 herniated lumbar discs, while SpineNetV2 flagged a disc in 73% of healthy spines and carries a non-commercial licence.

We therefore **trained our own models and benchmarked them** alongside open candidates on held-out public MRI datasets (D-027, full tables in [docs/MODEL_ACCURACY.md](docs/MODEL_ACCURACY.md)):

- **Custom lumbar spine reader (`spine-geometry-v1`, shipped):** Trained on the SPIDER dataset (159-patient 5-fold CV, 49 held-out patients). Given a sagittal T2 volume and anatomical mask (expert mask or generated automatically via **TotalSpineSeg / nnU-Net v2** on Apple MPS/CPU), `spinefeat.py` computes per-disc morphometric geometry (`protrusion_mm` past the posterior vertebral line within 12 mm of canal centre, `canal_ratio`, disc heights and neighbour ratios) plus CSF-normalized T2 signal ratios. Four class-balanced logistic regressions score herniation, bulging, narrowing, and Pfirrmann degeneration. Exported as pure JSON coefficients (`mri/spine/model/spine_model.json`, zero pickle/sklearn runtime dependency, matching scikit-learn within `5e-16`), running in **0.4–0.6 s** once masked.
- **Knee ACL reader (`rsna-knee-c9cu-soups2-x8`, shipped) vs. our own knee classifier:** We trained our own knee ACL classifier on KneeMRI (reaching **0.836 AUC** injured vs. healthy and **0.937 AUC** rupture on 184 held-out knees) and benchmarked it against an 8-member ConvNeXt-trunk ensemble (`soups2` bag from `Volkopat/rsna-knee-2026-c9cu`) over a single sagittal series. On **757 unseen KneeMRI knees**, the 8-member ensemble reached **0.891 AUC** (93% specificity, 87% overall) in ~3–9 s on Apple MPS; combining it with our own classifier only shifted AUC by `+0.023` (within confidence-interval noise), so we shipped the standalone ensemble and suppressed its 11 unvalidated heads (D-027).

### MRI model benchmarks

| Task | Model | Evaluation set | Key result | Shipped? |
| --- | --- | --- | --- | --- |
| **Knee ACL** (injured vs. healthy / rupture) | **`rsna-knee-c9cu-soups2-x8`** (8-member ConvNeXt ensemble) | **757 unseen KneeMRI knees** (clean hold-out) | **0.891 AUC** (rupture **0.936 AUC**) · **87% accuracy** · **43/44** ruptures marked | **Yes** |
| **Knee ACL** | **Our own trained classifier** | 184 held-out KneeMRI knees | **0.836 AUC** (rupture **0.937 AUC**); +0.023 blend gain within noise | Tested, not shipped |
| **Knee ACL** | Gemini 4 + 12 labelled crops | 50 held-out knees | 0.858 AUC (hand-drawn ACL box) · 0.826 AUC (predicted box) | Rejected |
| **Knee ACL** | Gemini Vision (zero-shot) | Sample knees | Called **6–9 of 10 healthy knees injured** | Rejected |
| **Lumbar spine** (herniation per disc) | **`spine-geometry-v1` (ours)** | **SPIDER** (159-patient 5-fold CV / 49 held-out) | **0.877 CV AUC** (0.962 held-out) · **1st in 66%**, **top-2 in 93%** (14/14 held-out) | **Yes** |
| **Lumbar spine** (bulging / narrowing / Pfirrmann ≥4) | **`spine-geometry-v1` (ours)** | **SPIDER** (CV / held-out) | **0.941 / 0.945** · **0.946 / 0.929** · **0.939 / 0.947** per-disc AUC | **Yes** |
| **Lumbar spine** | SpineNetV2 (open, non-commercial) | 57 SPIDER patients | Top-1 in 36/57 (63%); flagged a disc in **73% of healthy spines** | Rejected |
| **Lumbar spine** | Gemini Vision (zero-shot / per-disc crops) | 14 SPIDER scans (8 herniated) | **1/8** herniations zero-shot; **4/13** with per-disc crops | Rejected |

**Knee ACL operating bands on 757 unseen knees** (cut-offs `0.5` possible, `0.7` likely):

| Ground truth | Not marked (`none`) | `possible` | `likely` |
| --- | --- | --- | --- |
| Healthy (575) | **533 (93%)** | 37 (6%) | 5 (1%) |
| Partial tear (138) | 52 (38%) | 16 (12%) | 70 (51%) |
| Complete rupture (44) | 1 (2%) | 5 (11%) | **38 (86%)** |

### Live voice & multi-model Gemini benchmarks

To keep the live room feeling instantaneous, `server/routes/live.mjs` cuts phrases at a `0.4 s` pause and routes each step to the fastest benchmarked Gemini tier:

| Pipeline step | Model & thinking | Measured latency | Accuracy / grounding check |
| --- | --- | --- | --- |
| **Live transcription** | `gemini-3.5-flash-lite` (`MINIMAL`) | **0.9 s** (down from 2.6 s) | **20/20** sample phrases transcribed verbatim |
| **Live 3D structure & stage routing** | `gemini-3.1-flash-lite` (`MINIMAL`) | **< 1/3** of `3.8-flash` | Matched `3.8-flash` across eval suite (avoided 4/48 misses on `3.5-flash-lite`); allowlisted to **48** knee / **2,126** body IDs |
| **Patient Q&A & visit summary** | `GEMINI_MODEL` (`LOW`) | Async in take-home | Grounded to visit transcript + server-side phrase verification on Tavily citations; `askDoctor: true` fallback |
| **Clinical treatment library (D-029)** | Hand-authored JSON (no LLM) | Local (< 1 ms) | **81/81** knee claims + **4** spine claims verified against live public pages (`tools/check_treatment_quotes.py`); D-038 off-region capture |

## Partner technologies

| Partner | Scope | Role |
| --- | --- | --- |
| **Gemini** | Live in stage | Multi-model live transcription (`gemini-3.5-flash-lite`), real-time 3D routing (`gemini-3.1-flash-lite`), grounded Q&A & summaries |
| **Gradium** | Live in stage | Narrates take-home slides aloud (`POST /api/speak`) and powers hold-to-talk patient voice Q&A (`POST /api/transcribe` + `/api/speak`) |
| **Tavily** | Live in stage | Pre-warms and fetches patient pages from allowlisted clinical sites (NHS, Mayo Clinic, Cleveland Clinic, AAOS OrthoInfo, MedlinePlus, NIAMS, Healthdirect), shown on take-home slides with verified citations |
| **Vonage** | Live SMS 2FA | Sends and verifies the 6-digit SMS code that unlocks the patient's take-home visit (`server/routes/visits.mjs`) |
| **Aikido** | Repo & runtime | Scans every push plus optional Zen runtime firewall (`server/package.json`); findings triaged toward fewest open issues ([docs/AIKIDO_SIDETRACK.md](docs/AIKIDO_SIDETRACK.md), D-041) |
| **ClickHouse** | Backend API | Stores visit metadata and exploration events (`POST`/`GET /api/events` in `server/routes/events.mjs`); doctor follow-up dashboard not yet wired into the main stage |
| **F13** | Backend API | Live vector SVG generation route (`POST /api/diagram` in `server/routes/f13.mjs` and `backend/`); main take-home slides use whiteboard sketches |

## Run it

Node 20 or newer. The API and the app run in two terminals.

```sh
cp .env.example .env                # fill in the keys you have; never commit .env
node server/server.mjs              # terminal 1: the API on http://127.0.0.1:8787
cd web && npm ci && npm run dev     # terminal 2: the app on http://127.0.0.1:5173
```

The live visit needs `GEMINI_API_KEY` to follow what the doctor says; `GRADIUM_API_KEY`, `TAVILY_API_KEY`, and `VONAGE_API_KEY`/`VONAGE_API_SECRET` power voice narration/Q&A, trusted medical sources, and SMS 2FA. The knee scan reader is set up once with `sh mri/knee/setup.sh` (~1.7 GB).

Before a commit: `scripts/gate.sh`. In `web/`: `npm test`, `npm run lint`.

## The demo

1. Open http://127.0.0.1:5173 and pick Lukas (or `Submit an MRI`), then `Start live visit`.
2. The camera flies from the body into the knee as the doctor talks. Click `Show the problem` or speak naturally.
3. Scrub the slider or press play; use the panel on the right to pull the knee apart or hide parts.
4. Move to `Next: treatment` (plays tunnels, graft, screw, and button automatically), then `Finish visit`.
5. Unlock the take-home with the Vonage SMS code, listen to the narrated slides synced to the 3D knee, and hold the mic to ask a question out loud.

Cases in the explanation library (`web/src/stage/library.ts`, D-037): ACL tear (main end-to-end case), lumbar spine herniated disc (`?demo=spine`), and tibial shaft fracture (intramedullary nail fixation).

## Limits

- Sample patients; movements are hand-written illustrations, not biomechanical simulations, and no clinician has signed off on the treatment scripts yet (Q-018).
- The knee reader (`Volkopat/rsna-knee-2026-c9cu`, `CC BY-NC 4.0`) is research-only and scores the ACL only; the spine reader ranks disc levels and cannot rule out herniation.
- Not medical advice; does not diagnose (R3).

## Repository

| Path | What is in it |
| --- | --- |
| `web/` | The app: the stage (`web/src/stage/`), the 3D anatomy (`web/src/body3d/`) |
| `server/` | The API (`server/server.mjs`, one file per route in `server/routes/`) |
| `mri/` | The scan readers and their setup |
| `docs/` | Decisions, contracts, lanes, design: the details |
| `scripts/` | `gate.sh` and the checks it runs |
| `tools/` | Scripts that pack the anatomy models |

## More

- [docs/MODEL_ACCURACY.md](docs/MODEL_ACCURACY.md): full MRI reader accuracy tables and methodology.
- [docs/FRONTEND.md](docs/FRONTEND.md): the flow and the look.
- [docs/CONTRACTS.md](docs/CONTRACTS.md): what each service receives and returns.
- [docs/DECISIONS.md](docs/DECISIONS.md): every settled choice and why.
- [docs/LANES.md](docs/LANES.md): who owns which files.
- [docs/AIKIDO_SIDETRACK.md](docs/AIKIDO_SIDETRACK.md): the security findings and what was done with each.
- [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md): anatomy, scans, models and fonts we use, and their licences.
- [docs/README.md](docs/README.md): the index of all docs. Agents start at [AGENTS.md](AGENTS.md).
