<div align="center">

<img src="assets/diaphana.svg" width="120" alt="diaphana">

# diaphana

**Doctors explain once. Patients see through.**

*Greek* diaphanes, *"transparent".* Built at Big Berlin Hack 2026 in the F13 track.

<br/>

![Big Berlin Hack](https://img.shields.io/badge/Big_Berlin_Hack-2026-121317?style=for-the-badge)
![F13 track](https://img.shields.io/badge/Track-F13-a896d4?style=for-the-badge)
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

diaphana is for the moment after a knee MRI. Patients hear "partial ACL tear" once and go home with questions; diaphana shows them their own knee, marked by their doctor, and answers what they did not understand. We start with orthopaedists and sports doctors, and with the MRI report patients bring home.

The doctor explains it once, on a live diagram of exactly this problem; the patient opens it at home and explores it at their own pace and their own level.
Every diagram is real vector graphics with named parts, so it can be tapped, marked, lit up in 3D and redrawn for a child or a senior. This is not medical advice and it does not diagnose.

## What we do, step by step

**At the visit (live mode)**

1. **Talk.** The doctor explains the diagnosis as usual. A live transcript runs beside them; typing the diagnosis also works.
2. **Draw.** The transcript becomes an F13 request. F13 draws a vector diagram of exactly this problem, with every structure (ACL, meniscus, femur...) as its own named, tappable part.
3. **Light up.** The parts the doctor talked about glow red in a 3D particle body; everything else fades and the camera turns to them.
4. **Mark.** The doctor taps parts red (damaged) or yellow (important), circles a spot or pins a note. 2D and 3D stay in sync.
5. **Send.** One tap gives the patient a link or QR code.

**At home (exploration mode)**

6. **Open.** The patient opens the link with a code sent to their phone and finds the doctor's own diagram, marks and 3D view.
7. **Choose a level.** A slider restyles the same diagram from picture book (kid) to plain adult to senior.
8. **Ask.** "Why did this happen?", "What happens now?", "Simpler please", or tap a part. Each opens a new diagram, planned, drawn by F13 and checked before it is shown.
9. **Find the way back.** A board map shows every diagram opened; one tap returns home.

**Back to the doctor**

10. **See what stayed unclear.** The doctor sees which parts were tapped and where the patient kept asking "simpler", ready for the next visit.

## Try the prototype

Serve the folder and open it in a browser. No install, no keys.

```sh
node server/server.mjs
```

Then open http://localhost:8787. The server has no dependencies to install (Node 20 or newer). With `F13_API_KEY` in `.env`, the Generate button asks F13 for a fresh drawing; without a key the app shows the F13 drawings saved in `prototype/`. Opening `prototype/index.html` directly as a file also works, but only with the flat diagram: the 3D heart needs the page to be served.

It is a clickable reference for the flow and the look. The stage has three views. **Diagram** is a real F13 drawing: every part is its own named shape, so it can be tapped and marked. **3D body** is real anatomy (see credits below). **Both** shows them side by side: marking a part in one marks it in the other, matched by part name. Drag to rotate, tap a part, use X-ray to see the valves inside the 3D body and Explode to pull the parts apart. The rest is still sample data: the texts are prewritten, any six digits pass the code step, and the voice is the browser's own. No partner service is connected yet.

## Partner technologies

| Partner | Job in the product | Status |
|---|---|---|
| F13 | Generates every diagram as vector graphics | Connected: live through `server/server.mjs`, with saved drawings as fallback |
| Gemini | Turns the diagnosis into the affected body part and writes the three explanation levels | Not connected |
| Vonage | Sends the phone code that opens the patient's link | Connected in `server/server.mjs` (send and check); not yet tried on a real phone |
| ClickHouse | Stores visits and every patient tap and question | Not connected |
| Tavily | Finds trusted patient sources for each explanation | Not connected |
| Gradium | Reads the explanation aloud | Not connected |
| Aikido | Security scan of this repository | Not connected |

## Planned structure

```
prototype/   clickable reference: one HTML file plus the 3D heart pack
server/      server.mjs: serves the app and calls F13 with the key kept on the server
tools/       extract_heart.py cuts an organ pack out of the anatomy data; f13_draw.mjs asks F13 for one drawing
samples/     drawings generated by F13 during the hackathon
docs/        contracts between the screens and each service
web/         the app: doctor screen, code step, patient screen, 3D body   (to be added)
server/      one small API that talks to the partner services             (to be added)
```

`docs/CONTRACTS.md` describes what each service step receives and returns. The screens can be built against sample answers in that shape while each real service is connected behind it.

## Keys

Copy `.env.example` to `.env` and fill in your own keys. `.env` is ignored by git. Never commit a key.

## Third-party work

- **Anatomy geometry:** BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- **Simplified, browser-ready form of that geometry:** the human-atlas project (MIT code), https://github.com/ashemag/human-atlas. `tools/extract_heart.py` reads its model files and writes the heart and great vessels (17 groups, about 85,000 triangles) into `prototype/heart.json`. Our changes: selection of heart structures, recentring, scaling and packing.
- **3D rendering:** three.js r128 (MIT), loaded from a CDN.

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
