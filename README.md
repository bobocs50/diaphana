<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-on-dark.svg">
  <img src="docs/brand/lockup-on-light.svg" width="320" alt="diaphana">
</picture>

**Doctors explain once. Patients see through.**

Built at Big Berlin Hack 2026 (Open Innovation track + Aikido side track). An MRI is pre-read by validated clinical ML, the doctor talks while a 3D glass model animates hands-free, and the patient takes the same visit home with narrated slides and voice Q&A.

</div>

## What it does

| Part | What happens |
| --- | --- |
| Profile and MRI | The patient's case and scan. `Submit an MRI` sends a knee volume to a validated volumetric ML reader on the server, pre-highlighting the ACL for the doctor to confirm (not a diagnosis, R3; [mri/knee/README.md](mri/knee/README.md)). |
| Live visit | The doctor talks; the stage follows the words hands-free from the whole body into the region, through injury, instability, and treatment. One timeline slider scrubs every step; a side panel pulls the knee apart and hides structures (D-040). |
| Take-home | A Vonage SMS 2FA code unlocks the visit on any device: the same 3D anatomy synced to narrated, pen-drawn slides, hold-to-talk voice Q&A, and verified medical sources. |

## Benchmarks & clinical grounding

- **Volumetric MRI pre-readers (D-027, [docs/MODEL_ACCURACY.md](docs/MODEL_ACCURACY.md)):** Zero-shot Gemini vision flagged 6–9 of 10 healthy knees and found only 1 of 8 herniated lumbar discs, so we built/validated volumetric readers instead:
  - **Knee ACL** (`Volkopat/rsna-knee-2026-c9cu`, 8-member ensemble): **0.891 AUC** injured vs. healthy and **0.936 AUC** complete rupture on **757 unseen KneeMRI knees** (87% overall; 43/44 ruptures flagged).
  - **Lumbar spine** (custom geometry + logistic regression on SPIDER): **0.877 per-disc CV AUC** (0.962 held-out); herniated level ranked **1st in 66%** and **top-2 in 93%** of single-level patients.
- **Benchmarked multi-model Gemini routing (`server/routes/live.mjs`):** `0.4 s` pause cutting with non-blocking phrase dispatch:
  - Live transcription on `gemini-3.5-flash-lite` (`MINIMAL` thinking): **20/20** sample phrases exact in **0.9 s** (down from 2.6 s).
  - Live 3D structure & stage routing on `gemini-3.1-flash-lite` (`MINIMAL` thinking): matched `gemini-3.8-flash` across the eval suite in **under 1/3 the latency** (avoiding 4/48 misses seen on `3.5-flash-lite`), strictly allowlisted to shipped anatomy manifests (**48** SPL knee parts, **2,126** BodyParts3D whole-body structures).
  - Patient Q&A & summaries on full `GEMINI_MODEL`, with server-side phrase verification on Tavily citations.
- **Zero-hallucination guardrails (D-025, D-029, D-038):** Treatment scripts are hand-authored, never LLM-generated — **81/81** claims in `server/treatments/knee.json` (plus 4 in `spine.json`) are quote-verified against live public pages (`tools/check_treatment_quotes.py`). Uncovered questions return *"ask your doctor"* (`askDoctor: true`), and other body parts mentioned mid-visit stay off the knee view and appear on an *"Also mentioned in your visit"* slide.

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
