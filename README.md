<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-on-dark.svg">
  <img src="docs/brand/lockup-on-light.svg" width="320" alt="diaphana">
</picture>

# diaphana

**Doctors explain once. Patients see through.**

*Nothing your doctor says gets lost: every sentence is pinned to the part of your body it was about.*

*Greek* diaphanes, *"transparent".* Built at Big Berlin Hack 2026 in the Open Innovation track.

<br/>

![Big Berlin Hack](https://img.shields.io/badge/Big_Berlin_Hack-2026-121317?style=for-the-badge)
![Open Innovation](https://img.shields.io/badge/Track-Open_Innovation-a896d4?style=for-the-badge)
![Aikido side track](https://img.shields.io/badge/Side_track-Aikido-6551F3?style=for-the-badge)

<br/>

![F13](https://img.shields.io/badge/F13-live_SVG-121317?style=flat-square)
![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Vonage](https://img.shields.io/badge/Vonage-000000?style=flat-square&logo=vonage&logoColor=white)
![ClickHouse](https://img.shields.io/badge/ClickHouse-FFCC01?style=flat-square&logo=clickhouse&logoColor=black)
![Tavily](https://img.shields.io/badge/Tavily-1A1A1A?style=flat-square)
![Gradium](https://img.shields.io/badge/Gradium-voice-3b5bdb?style=flat-square)
![Aikido](https://img.shields.io/badge/Aikido-security-6551F3?style=flat-square)
![React](https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=black)
![three.js](https://img.shields.io/badge/three.js-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white)

</div>

---

diaphana is for orthopaedics. A patient hears "complete ACL tear" once and goes home with questions.
The doctor explains on a 3D knee the patient can see, and every sentence is pinned to the part it was about.
At home the patient opens the same knee, taps a part, reads what was said, and asks more.

## What happens in a visit

1. **Open** the patient: who they are, why they came, their MRI.
2. **Say how it happened.** The doctor or the patient tells it; the knee plays the injury movement.
3. **Show what is broken.** The torn ligament is red in the 3D knee, and what the doctor says is pinned to it.
4. **Show why it gives way.** The healthy knee holds. The torn one lets the shin slide forward and twist.
5. **Show the fix.** The new ligament and its screws go in, and the knee holds again.
6. **Hand over** a code. The patient opens the visit with it.
7. **Take home.** The same knee, and a slide deck that replays the visit and answers new questions.

The doctor talks, and the stage follows what is said. One slider moves through the steps, and a panel lets the doctor pull the knee apart and hide structures while explaining (D-040).

## The core idea

```
0:42  doctor: "This band here, the cruciate ligament, is completely torn"
      -> the sentence is pinned to the anterior cruciate ligament
Home: open the visit -> what your doctor said about it -> ask more
```

Nothing is invented for the patient: an answer is what was said in the visit, a sourced treatment step, or "ask your doctor" (D-025, D-029).

## Reading a scan

`Submit an MRI` on the home screen sends a knee scan to an open research model on the server. It answers with one score for the cruciate ligament, and the knee opens with that part marked. It is an AI pre-read that the doctor confirms, not a diagnosis (D-027). Setup: `sh mri/knee/setup.sh` (about 1.7 GB). Details and measured results: [mri/knee/README.md](mri/knee/README.md).

## Cases

| Case | State |
| --- | --- |
| Knee, torn ACL | The main case: problem, treatment, take-home |
| Lumbar spine, herniated disc | A second case that follows the doctor's voice, opened with `?demo=spine` |

## Partners

| Partner | Job |
| --- | --- |
| Gemini | Reads the transcript, answers questions, writes the summary |
| Gradium | Speech to text for the live transcript; reads answers aloud |
| Vonage | Sends the phone code that opens the patient's visit |
| ClickHouse | Stores what the patient tapped and asked, for the doctor |
| Tavily | Finds patient pages from an agreed list of medical sites |
| F13 | Draws anatomy as vector graphics with named parts |
| Aikido | Scans this repository; findings and what we did with each are in [AIKIDO_SIDETRACK.md](docs/AIKIDO_SIDETRACK.md) |

What each service receives and returns: [docs/CONTRACTS.md](docs/CONTRACTS.md).

## Run it

```sh
node server/server.mjs              # the API, http://localhost:8787
cd web && npm ci && npm run dev     # the app, http://127.0.0.1:5173
```

Node 20 or newer. Copy `.env.example` to `.env` and fill in the keys you have; never commit a key. The live visit needs `GEMINI_API_KEY` to follow what the doctor says.

Checks: `scripts/gate.sh` at the top, `npm test` and `npm run lint` in `web/`.

## Security

Aikido scans every push. The side track is won by the fewest open findings in the final scan, so we fix or justify each one (D-041). Earlier in the weekend we also planted 22 flaws on labelled commits to see what each scanner catches; that table is in the log too.

## Limits

- Two cases, on sample patients. The knee is the finished one.
- The movements are hand-written illustrations, not a simulation. No numbers.
- No clinician has checked the treatment steps yet (Q-018).
- The scan model is for research use and scores the cruciate ligament only.
- Not medical advice. It does not diagnose.

## Team

| Who | Lane |
| --- | --- |
| Philipp | Frontend: the stage in `web/` |
| Artem | 3D anatomy and the server core |
| Vitor | Transcript to structures, MRI pre-read, treatment steps |
| Amina | Keys, phone code, ClickHouse, Tavily, voice assistant, Aikido |

Who owns which files: [docs/LANES.md](docs/LANES.md).

## Branches

- `main`: what everything is merged into.
- `philipp_ui`: the source of truth for the UI (D-036). A merge into `main` keeps its UI and takes the backend from `main`.
- Other lanes work on branches of their own.

## More

- [docs/FRONTEND.md](docs/FRONTEND.md): the flow and the look in detail.
- [docs/DECISIONS.md](docs/DECISIONS.md): every settled choice and its reason.
- [backend/README.md](backend/README.md): the pictures-to-3D pipeline (D-014) and the first prototype.

## Third-party work

- **Anatomy geometry:** BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- **Simplified, browser-ready form of that geometry:** the human-atlas project (MIT code), https://github.com/ashemag/human-atlas. `tools/extract_heart.py` reads its model files and writes the heart and great vessels (17 groups, about 85,000 triangles) into `prototype/heart.json`. Our changes: selection of heart structures, recentring, scaling and packing.
- **Knee anatomy:** SPL Knee Atlas, Surgical Planning Laboratory, Brigham and Women's Hospital (Harvard), via Open Anatomy, under the 3D Slicer License (research use). `tools/knee_atlas_pack.py` turns its 48 MRI-derived structures into `frontend/public/anatomy/knee.glb`. Details: `frontend/public/anatomy/ATTRIBUTION.md`.
- **Sample knee MRI:** Shahare P, Dwidmuthe S, Das D, Reddy H. "A Unique Presentation of Bilateral Posterolateral Corner Injury With Right Posterior Cruciate Ligament and Left Anterior Cruciate Ligament Tears", Cureus 2026, https://doi.org/10.7759/cureus.106046, Figure 3, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Cropped into four panels; the red marks are the authors'. In `web/public/samples/mri/knee-acl-left/`; its one-line report is sample text we shortened from the article, not a radiologist's report.
- **Sample lumbar spine MRI:** SPIDER lumbar spine MRI dataset, van der Graaf et al., CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), https://zenodo.org/records/10159290. Five middle sagittal T2 slices of patient 4 and of patient 12, cut and rescaled by `tools/mri_slices.py`, in `web/public/samples/mri/spine-spider-4/` and `web/src/live/samples/mri/`. The spine reader in `mri/spine/` was trained and tested on this dataset; its report texts in `web/src/live/samples/mri/` are sample text written from the dataset's grades, not a radiologist's report.
- **Sample knee MRI for the knee reader:** KneeMRI dataset, Clinical Hospital Centre Rijeka, Štajduhar et al. 2017, https://zenodo.org/records/14789903, CC BY-NC-ND 4.0 (https://creativecommons.org/licenses/by-nc-nd/4.0/). Five middle sagittal slices of volume 482432-6 in `web/public/samples/mri/knee-kneemri-482432/`, unchanged apart from contrast scaling and resizing; non-commercial use.
- **Scan readers:** the knee reader runs the open model Volkopat/rsna-knee-2026-c9cu (CC BY-NC 4.0, research use, https://huggingface.co/Volkopat/rsna-knee-2026-c9cu); its weights are downloaded by `mri/knee/setup.sh` and are not in this repository. The optional spine segmenter is TotalSpineSeg (LGPL-3.0, https://github.com/neuropoly/totalspineseg), fetched by `mri/spine/setup.sh --segmenter`. Details and measured results: `mri/knee/README.md`, `mri/spine/README.md`.
- **3D rendering:** three.js r128 (MIT), loaded from a CDN.
- **Brand:** the diaphana mark (the "one-line knee") was drawn for this project; files in `docs/brand/`. The word in the lockup is set in Figtree Medium (SIL Open Font License 1.1) and turned into outlines, so the files need no font.

More organs can be packed the same way by extending the group list in the tool.

## Not medical advice

This is a hackathon project. The explanations are illustrative, are not checked by a clinician, and the tool does not diagnose.

---

<!-- harness:start -->
## Harness

How agents are kept safe in this repo.

### Rules

| Topic | Description |
|---|---|
| [AGENTS.md](AGENTS.md) | The working agreement every agent reads first |
| [CLAUDE.md](CLAUDE.md) | Loads AGENTS.md into Claude Code |

### Register

| Topic | Description |
|---|---|
| [REQUIREMENTS.md](docs/REQUIREMENTS.md) | What the submission must do, so nobody drops a rule |
| [DECISIONS.md](docs/DECISIONS.md) | Every settled choice with its reason, so it is not argued again |
| [OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md) | What is still undecided and the exact step that settles it |
| [PLATFORM_CONSTRAINTS.md](docs/PLATFORM_CONSTRAINTS.md) | Vendor facts marked checked or unchecked, so nobody builds on a guess |

### Checks

| Topic | Description |
|---|---|
| [boundary_check.py](scripts/boundary_check.py) | Fails on a cited id or doc path that does not exist, or a tracked secret |

### Gate

| Topic | Description |
|---|---|
| [gate.sh](scripts/gate.sh) | The free checks to run before every commit |

### Docs

| Topic | Description |
|---|---|
| [docs/README.md](docs/README.md) | The owner index: which doc owns which fact |
| [PRODUCT.md](docs/PRODUCT.md) | Goal, users and what the product is not |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | The map every agent builds from |
| [DESIGN.md](docs/DESIGN.md) | The look every screen follows |
| [OVERVIEW.md](docs/OVERVIEW.md) | The whole idea on one page and what it does not claim |
| [PLANS.md](docs/PLANS.md) | Work that spans sessions and its log |
<!-- harness:end -->
