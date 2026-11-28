<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-on-dark.svg">
  <img src="docs/brand/lockup-on-light.svg" width="320" alt="diaphana">
</picture>

# diaphana

**Doctors explain once. Patients see through.**

*Nothing your doctor says gets lost: every sentence is pinned to the part of your body it was about.*

*Greek* diaphanes, *"transparent".* Built at Big Berlin Hack 2026 in the Open Innovation track, drawn with F13.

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

diaphana is for orthopaedics: it helps patients understand what their doctor found in their own body. They hear the result once and go home with questions; diaphana shows them the body part, marked by their doctor, and answers what they did not understand.

## The core idea (D-025)

**Every sentence the doctor says is remembered and pinned to the body part it was about.** While the doctor explains, they talk and mark on a live diagram at the same time; each sentence of the transcript is tied to the parts they marked or named while saying it. The 3D body then shows those sentences on their parts, and at home the patient taps a part and reads exactly what was said about it, in their own language, before asking more. So the patient leaves with the same understanding they had in the room, and can explore further.

```
0:42  doctor: "This band here is partly torn"   + circles the ACL on the diagram
      -> the sentence is pinned to the anterior cruciate ligament
3D:   the ACL glows red, with the doctor's sentence as a label
Home: tap the ACL -> what your doctor said about it (translated) -> Ask more
```

Our demo and test case is the knee MRI result talk at the orthopaedist or sports doctor (D-017): a patient hears "complete ACL tear", matching the sample knee MRI the stage shows. The patient's own MRI report is a second way in.

The doctor explains it once, on a live diagram of exactly this problem; the patient then explores the same stage and keeps asking.
Every diagram is real vector graphics with named parts, so it can be tapped, marked and lit up in 3D. This is not medical advice and it does not diagnose.

## The app today

One page, one stage: the 3D body stays in the middle and the steps move around it. No routes, no links. It runs on a labelled sample patient (Maria, left knee).

1. **Home.** The body builds itself out of points and becomes the solid anatomy model. A small menu picks the patient and the case, or starts the demo.
2. **Profile.** Who the patient is, what this visit is for, their problems, and the MRI pictures. The body turns into an x-ray with the knee solid in it.
3. **Mark in 2D.** The doctor talks and marks a drawing of the knee with a pen. Each mark keeps the moment it was made, so it belongs to the sentence said then.
4. **Live in 3D.** The knee opens in 3D inside the see-through leg. What the doctor named is listed and labelled on the structure itself, the damaged one in red. Groups of structures can be switched off, and the knee can be pulled apart into its pieces.
5. **Voice band.** Through steps 3 and 4 the foot of the stage shows the voice as a line and, just above it, what is being said as subtitles: the current sentence and the one before it.
6. **Visit code.** After the visit the doctor gets a code to hand to the patient.
7. **Take home.** *Your visit*: the summary, the doctor's own words and the patient's questions as a chat beside the 3D knee, each answer sketched on a board next to it. From there the patient goes on in the Explore deck (`web/src/patient/`), board by board, with the body in 3D.

Everything shown as an answer is either what was said in the visit or what the server returned for it. The screen carries no disclaimers, hints or sample labels (D-031); what is sample data is flagged in the code.

### Run it

```sh
node server/server.mjs              # the API, http://localhost:8787
cd web && npm ci && npm run dev     # the app, http://127.0.0.1:5173 (it sends /api to the server on 8787)
```

Keys are optional for a first look: copy `.env.example` to `.env` to use the partner services; without keys the transcript route and the summary answer from labelled samples. `cd web && npm run build` builds the app into `web/dist`, which the server then serves at http://localhost:8787. Checks: `scripts/gate.sh` at the top, `npm test` and `npm run lint` in `web/`.

### Branches

- `main`: what everything is merged into.
- `philipp_ui`: the frontend, the stage in `web/`. New stage work lands there first and is merged into `main`.
- Other lanes work on branches of their own; who owns what is in [docs/LANES.md](docs/LANES.md).

## What we do, step by step

This is the whole product we are building, shown on the knee demo case; the section above is the part that runs today. [docs/FRONTEND.md](docs/FRONTEND.md) has the full walkthrough and the build steps.

> **Update (D-030):** the live visit is now one draggable 3D knee, with no 2D drawing step. The doctor clicks what is broken, talks (every sentence is pinned to that part), drags the shin to show why the knee gives way, and shows the fix holding; the patient takes the same knee home. Steps 2 to 4 below describe the earlier plan; see [docs/FRONTEND.md](docs/FRONTEND.md) "Live flow now".

> **Update (D-030):** the live visit is now one draggable 3D knee, with no 2D drawing step. The doctor clicks what is broken, talks (every sentence is pinned to that part), drags the shin to show why the knee gives way, and shows the fix holding; the patient takes the same knee home. Steps 2 to 4 below describe the earlier plan; see [docs/FRONTEND.md](docs/FRONTEND.md) "Live flow now".

**At the visit (live mode)**

1. **Talk.** The doctor explains the MRI result as usual. A live transcript runs underneath the whole time, translated for the patient if needed (English to Polish in the demo, D-019).
2. **Draw.** The transcript becomes an F13 request. F13 draws the knee as a vector diagram, with structures such as the ACL, the menisci and the femur as named, tappable parts.
3. **Mark while talking.** While explaining, the doctor circles what is torn or taps parts red (damaged) or blue (important) (D-019). What they say suggests parts; their marking confirms them. Each sentence is pinned to the parts marked while it was said (D-025).
4. **Show in 3D.** The Human Atlas body flies to the knee and peels down to it; the marked part glows red and carries the doctor's sentences as labels.
5. **Next.** The same stage moves on to the patient. A link and phone code come later.

**The four questions the visit answers (D-028)**, each shown in 3D as an illustration:

- **How did it happen?** The injury movement in slow motion: the foot planted, the knee buckles and twists, the ACL tears.
- **What is broken?** The doctor marks it on the drawing; in 3D the ACL glows with the tear.
- **Why does my knee give way?** A healthy and a torn knee moving: without the ACL the shin slides forward and the knee buckles.
- **What happens next?** The treatment inside the knee: tunnels, the new ligament, the screws. Or the physio path.

**For the patient (exploration mode)**

6. **Open.** The knee is exactly as the doctor left it. Tap a part to read what the doctor said about it; a visit summary and the full transcript are there to take home.
7. **Ask.** "What is the ACL?", "Will it heal by itself?", "Simpler please". The view flies to the part and answers there; what the visit cannot settle goes back to the doctor.
8. **Find the way back.** A breadcrumb goes from the part back out to the knee and the body.

**Back to the doctor**

9. **See what stayed unclear.** Before the next visit the doctor sees which topics are understood and which questions are still open.

**Second way in:** the patient pastes their MRI report and gets the same flow without a live visit (D-017).

## Try the prototype

Serve the folder and open it in a browser. No install, no keys.

```sh
node server/server.mjs
```

Then open http://localhost:8787/prototype/. (The root, http://localhost:8787, shows the app from `web/` once it is built: `cd web && npm ci && npm run build`; until then it shows this prototype too.) The server has no dependencies to install (Node 20 or newer). With `F13_API_KEY` in `.env`, the Generate button asks F13 for a fresh drawing; without a key the app shows the F13 drawings saved in `prototype/`. Opening `prototype/index.html` directly as a file also works, but only with the flat diagram: the 3D heart needs the page to be served.

It is a clickable reference for the flow and the look, built before the orthopaedic focus, so its example cases are about the heart. The stage has three views. **Diagram** is a real F13 drawing: every part is its own named shape, so it can be tapped and marked. **3D body** is real anatomy (see credits below). **Both** shows them side by side: marking a part in one marks it in the other, matched by part name. Drag to rotate, tap a part, use X-ray to see the valves inside the 3D body and Explode to pull the parts apart. The rest is still sample data: the texts are prewritten, any six digits pass the code step, and the voice is the browser's own. Gradium voice is not part of the prototype; it is in the live mode page, which the same server serves at http://localhost:8787/live/.

## Pictures to 3D pipeline (D-014)

Type a question about the human body, for example "explain a torn ACL" from our knee demo case (D-017). Gemini plans the pictures that explain it, F13 Espresso draws each one as an SVG, and anatomy pictures are inflated into a 3D model in which every body part is its own named, clickable mesh.

```mermaid
flowchart LR
    U[User text] --> P[POST /api/plan<br/>Gemini → JSON plan]
    P --> J[POST /api/jobs<br/>one job per picture]
    J --> F[F13 Espresso<br/>SVG + optional photo]
    F --> C[(disk cache)]
    F --> M[svg2mesh<br/>parse → inflate → GLB]
    M --> V[Frontend<br/>SVG grid + 3D viewer + parts list]
```

### Setup

Needs Python 3.11 or newer, [uv](https://docs.astral.sh/uv/) and Node 22 or newer.

```sh
cp .env.example .env                      # then fill in the keys below
cd backend && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt
cd ../frontend && npm install
```

| Variable | What it is |
|---|---|
| `ESPRESSO_API_KEY` | F13 Espresso key (lasts 48 hours). `F13_API_KEY` is read as a fallback (D-015). Without it the F13 client runs in mock mode and returns the two fixture SVGs, marked as sample data |
| `GEMINI_API_KEY` | Gemini key. Without it the planner returns a one-picture sample plan, marked as sample data |
| `GEMINI_MODEL` | Required with a Gemini key. `.env.example` has the Flash model id current on 2026-11-28 |

Keys stay on the server: the browser only talks to its own origin, and the dev server proxies `/api` and `/out` to the backend.

### Run

```sh
cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000     # API on :8000
cd frontend && npm run dev                                             # app on http://localhost:5173
```

`http://localhost:5173/?glb=<url>&manifest=<url>` opens only the 3D viewer on a given model.

### Demo script and tests

```sh
backend/.venv/bin/python scripts/demo.py "explain a torn ACL"                    # plan, SVGs, GLBs and manifests in ./out/<run-id>/
backend/.venv/bin/python scripts/demo.py --only-f13 "anterior view of the human knee joint, labelled"  # one SVG and its latency
cd backend && .venv/bin/python -m pytest -q                                      # offline, never calls a vendor
scripts/gate.sh                                                                  # everything that must be green before a commit
```

Every F13 call is appended to `logs/f13_calls.jsonl` as one flat JSON line (request, status, latency, cache and mock flags). Repeated requests are served from `.cache/f13/`.

### How the 3D is made

Body Explained turns each coloured region of an anatomy SVG into a rounded 3D part by solving a Poisson equation and taking its square root. Baran and Lehtinen describe this inflation (Notes on Inflating Curves, 2009), and Ink-and-Ray (Sýkora et al., ACM TOG 2014) and Monster Mash (Dvorožňák et al., SIGGRAPH Asia 2020) build on it. Like those systems, we solve it with a cotangent finite-element Laplacian on a constrained Delaunay triangulation, and we close each part with a mirrored back side, as Teddy (Igarashi et al., 1999) and Monster Mash do. Parts are stacked in the drawing's depth order, following the bas-relief idea of Ink-and-Ray. Sources and what was checked: `notes/INFLATION_RESEARCH.md`.

Part names come from the picture itself: F13 names each part in the SVG, and that name becomes the mesh name and the entry in the parts list.

### Known limits

- Inflation guesses depth. Thickness comes from how wide a shape is on the page, not from anatomy.
- The back is a flattened mirror of the front. The viewer therefore opens in relief mode, limited to 35° either side.
- Every part is a closed rounded shape. Parts that meet in the body are not joined to each other, and parts hidden behind others in the drawing are not rebuilt.
- Choices of ours that no paper backs: later parts are lifted by 0.6 of the surface below, the back is flattened to 0.85, a part's height is capped so a large organ does not dwarf small ones, and each piece is scaled so a long strip has a round cross-section (the plain formula makes it 1.41 times too tall).
- In a hand-drawn SVG without part names, labels are matched to the nearest shape and can land on the wrong part.
- F13 photos are generated, not real anatomy.
- Jobs live in memory and are lost on a restart; files in `out/` stay.

## Partner technologies

| Partner | Job in the product | Status |
|---|---|---|
| F13 | Generates every diagram as vector graphics | Connected: live through `server/server.mjs` and `backend/app/f13.py`, with saved drawings as fallback |
| Gemini | Plans the pictures that explain a question (`backend/app/planner.py`); later also the three explanation levels | Connected for planning |
| Vonage | Sends the phone code that opens the patient's link | Connected in `server/routes/visits.mjs` (Verify v2 send, check and resend); the whole flow passed on a real phone on 28/11 |
| ClickHouse | Stores visits and every patient tap and question, so the doctor sees what the patient explored | Connected in `server/routes/events.mjs` over ClickHouse's HTTP interface, tested against the live service; the doctor's screen that shows it is not built yet |
| Tavily | Finds trusted patient pages for a diagnosis, only from an agreed list of medical sites | Connected in `server/routes/sources.mjs` (`GET /api/sources?diagnosis=`), checked against the live service for both demo cases; the two demo cases are looked up at server start and cached, so the stage never waits on a search |
| Gradium | Turns the doctor's speech into the live transcript and reads explanations aloud | Connected in `server/routes/voice.mjs` (`/api/transcribe`, `/api/speak`), used by live mode and by the patient's ask-out-loud button (`POST /api/assistant`, CONTRACTS.md "Ask out loud") |
| Aikido | Security scan of this repository | Connected: the team's Aikido workspace scans this repository; every finding and every planted test risk is logged in docs/AIKIDO_SIDETRACK.md |

### What ClickHouse stores (D-020)

When the doctor sends a visit, the server copies it into the `visits` table: diagnosis, explanation level and the marked parts. The phone number and the patient's name stay out of ClickHouse. Every time the patient opens the visit, taps a part, asks why, asks for a simpler or next explanation, listens or goes back, the patient screen posts it to `POST /api/events` and it lands in `visit_events` with its time. `GET /api/events?visitId=` returns that list in time order for the doctor (shapes in `docs/CONTRACTS.md`).

The server needs no ClickHouse library: it sends SQL over HTTPS, with the visit id as a bound parameter, and creates both tables on first use. The patient screen never waits for ClickHouse. Taps are answered at once and written in batches, and when the service is busy or still waking up they are kept and retried. Set `CLICKHOUSE_URL`, `CLICKHOUSE_USER` and `CLICKHOUSE_PASSWORD` in `.env`; `node --test server/test/events.test.mjs` runs the tests against a local stand-in, with no account needed.

## Planned structure

```
prototype/   clickable reference: one HTML file plus the 3D heart pack
server/      one small API that talks to the partner services and keeps the keys: F13, phone code, live mode, voice
tools/       extract_heart.py cuts an organ pack out of the anatomy data; f13_draw.mjs asks F13 for one drawing
samples/     drawings generated by F13 during the hackathon
docs/        contracts between the screens and each service
backend/     Python service: Gemini planner, F13 client, svg2mesh (SVG to GLB), job API
frontend/    Vite + React app: plan cards, picture grid, 3D viewer with a parts list
scripts/     gate.sh, and demo.py which runs the pipeline from the command line
web/         the app: the stage, doctor and patient components, 3D body, and the live mode page in src/live/
```

`docs/CONTRACTS.md` describes what each service step receives and returns. The screens can be built against sample answers in that shape while each real service is connected behind it.

## Keys

Copy `.env.example` to `.env` and fill in your own keys. `.env` is ignored by git. Never commit a key.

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
