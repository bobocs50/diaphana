<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-on-dark.svg">
  <img src="docs/brand/lockup-on-light.svg" width="320" alt="Diaphana">
</picture>

# 1st Place | Wildcard Track & Google DeepMind | Big Berlin Hack 2026

**Explain MRI findings with interactive 3D anatomy.**

A doctor explains the injury on a 3D body during the visit. The patient takes the explanation home.

### [▶ Try the demo](https://bobocs50.github.io/diaphana/)

<sub>The live demo calls no AI service. Wherever the full app uses AI, it shows a labelled sample.</sub>

<br/>

![Big Berlin Hack 2026](https://img.shields.io/badge/Big_Berlin_Hack-2026-1a1638?style=for-the-badge)
![1st Place Wildcard Track](https://img.shields.io/badge/1st_Place-Wildcard_Track-5b47d6?style=for-the-badge)
![1st Place Google DeepMind](https://img.shields.io/badge/1st_Place-Big_Berlin_Hack_×_Google_DeepMind-4285F4?style=for-the-badge&logo=google&logoColor=white)
![€10,000 cash prize](https://img.shields.io/badge/Prize-€10%2C000_cash-e23d2d?style=for-the-badge)

<br/>

![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js_24-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python_3.12-3776AB?style=flat-square&logo=python&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Gradium](https://img.shields.io/badge/Gradium-1A1A1A?style=flat-square)
![Tavily](https://img.shields.io/badge/Tavily-1A1A1A?style=flat-square)
![Vonage](https://img.shields.io/badge/Vonage-000000?style=flat-square&logo=vonage&logoColor=white)
![Aikido](https://img.shields.io/badge/Aikido-6551F3?style=flat-square)
![ClickHouse](https://img.shields.io/badge/ClickHouse-FFCC01?style=flat-square&logo=clickhouse&logoColor=black)

</div>

---

<p align="center">
  <img src="docs/screenshots/04_live_problem.gif" width="100%" alt="3D knee showing the ACL tear and the live transcript">
</p>

| **MRI upload** | **Sample knee MRI and patient profile** |
| :---: | :---: |
| <img src="docs/screenshots/01_home.png" alt="Home screen with 3D body and MRI upload"> | <img src="docs/screenshots/03_profile.png" alt="Patient profile with 3D body and knee MRI slices"> |
| **ACL reconstruction** | **Take-home slides and questions** |
| <img src="docs/screenshots/05_live_treatment.gif" alt="ACL reconstruction with a timeline and anatomy panel"> | <img src="docs/screenshots/06_takehome.gif" alt="Take-home slides alongside interactive 3D anatomy"> |

| **Lumbar spine example** |
| :---: |
| <img src="docs/screenshots/07_spine_3d.png" alt="Lumbar spine view showing a sample herniated disc and nerve root"> |

As the doctor speaks, the stage focuses on the anatomy being discussed. Afterwards the patient can go back over the visit with illustrated slides, optional narration and questions.

## What you do

1. **Open** Lukas's sample knee MRI under **Last runs → Knee**.
2. **Start** the live visit, then **Show the problem**. Scrub the timeline, pull the knee apart, hide layers.
3. **Switch** to **Next: treatment** to see the ACL reconstruction, then **Finish visit**.
4. **Hand over** to Lukas with the sample PIN `481729` and **Open**. Flip through the slides and ask a question.

**Lower back** on the home screen opens the separate lumbar spine example.

## The live demo

[bobocs50.github.io/diaphana](https://bobocs50.github.io/diaphana/) is a static build with no server. It **calls no AI service**:

- Each answer comes from what the Diaphana server returns when no partner key is set: recorded rule-based findings, the hand-written treatment scripts, and the app's own labelled samples.
- Each place where the full app uses AI carries an **AI in the full app · sample here** tag, and a notice in the corner explains them.
- Uploading your own scan, voice input, narration and the waitlist need the server and are switched off.

## Where AI runs in the full app

| Step | What does it |
| --- | --- |
| Reading the MRI | An 8-member ConvNeXt ensemble flags ACL injury. Gemini can check the region from up to three preview slices. |
| Live visit | Gemini transcribes the doctor and patient and routes the 3D stage to the anatomy being discussed. |
| Take-home | Gemini writes visit summaries and answers from the visit context. Tavily adds links from allowlisted medical sites. |
| Narration | Gradium speaks the knee take-home and spoken answers. |

## MRI readers

| Reader | Evaluation | Result |
| --- | --- | --- |
| Knee ACL, 8-member ConvNeXt ensemble | 757 held-out KneeMRI cases | **0.891 AUC** for injured versus healthy. At the demo thresholds it flagged 43 of 44 complete ruptures and missed 52 of 138 partial tears. |
| Lumbar spine, our geometry-based reader | Five-fold SPIDER cross-validation on 159 patients, using dataset outlines | **0.877 per-disc AUC** for herniation. Among patients with one herniated level, it ranked that level first in 29 of 44 cases and in the top two in 41 of 44. |

The knee upload takes `.npy` and `.pck` volumes; the lumbar upload takes `.mha`, `.nii` and `.nii.gz`. The [full benchmark](docs/MODEL_ACCURACY.md) covers the alternatives tested and the limits of testing on public scans. The spine numbers use expert outlines; performance with automatic outlines and on scans from other hospitals is not established yet.

## Run it

Node.js 24, from the repository root:

```sh
npm --prefix web ci
npm --prefix web run build
node server/server.mjs        # http://127.0.0.1:8787
```

The sample runs without partner keys or MRI model downloads. For development, run `npm --prefix web run dev` alongside the API and open [Vite](http://127.0.0.1:5173).

The MRI readers need [uv](https://docs.astral.sh/uv/) and Python 3.12: `sh mri/knee/setup.sh` for the knee, `bash mri/spine/setup.sh --segmenter` for lumbar uploads that need automatic outlines. See the [knee](mri/knee/README.md) and [spine](mri/spine/README.md) guides.

To build the static demo yourself: `PAGES_BASE=/diaphana/ VITE_STATIC_DEMO=1 npm --prefix web run build`, then copy `frontend/public/anatomy` into `web/dist/anatomy`. [`pages.yml`](.github/workflows/pages.yml) does this on every push to `main`.

<details>
<summary><b>Partner keys</b></summary>

<br/>

Copy [`.env.example`](.env.example) to `.env` and set the keys for the services you want.

| Partner | Where it runs |
| --- | --- |
| **Google DeepMind (Gemini)** | Speech transcription, live stage routing, visit summaries and answers. `GEMINI_API_KEY`, `GEMINI_MODEL`. |
| **Gradium** | Audio for knee take-home narration and spoken answers. `GRADIUM_API_KEY`. |
| **Tavily** | Background and links from allowlisted medical sites. `TAVILY_API_KEY`. |
| **Vonage** | Optional handover with a visit PIN plus a six-digit SMS code. `STAGE_TAKEHOME_2FA=1`, `VONAGE_API_KEY`, `VONAGE_API_SECRET`. |
| **Aikido** | Repository scanning, dependency AutoFix and optional Zen runtime protection (`npm --prefix server ci && npm --prefix server start`). See the [side-track log](docs/AIKIDO_SIDETRACK.md). |
| **ClickHouse** | Optional storage for visit metadata and exploration events through `/api/events`. |
| **F13 Espresso** | Optional SVG generation through `/api/diagram`. The take-home uses bundled illustrations. |

</details>

<details>
<summary><b>Aikido scan evidence</b></summary>

<br/>

Aikido opened two dependency AutoFix PRs for the side track. The repository view shows zero open issues on `main` at the time of capture.

![Aikido repository view for Diaphana's main branch showing zero open issues](docs/screenshots/08_aikido_main.png)

The Issue Summary shows **326 solved** and **61 new** in the preceding seven days, with **16 AutoFixed** and **188 Auto-Ignored**. The capture does not show the repository scope.

![Aikido Issue Summary in Single view](docs/screenshots/09_aikido_issue_summary.png)

</details>

## Architecture

- [`web/`](web/): the React, TypeScript and Three.js stage. [`web/src/static/`](web/src/static/) holds the browser-side API and the AI notices of the static demo.
- [`server/`](server/): serves the built app and the Node HTTP API.
- [`mri/`](mri/): the Python volume readers.

See the [API contracts](docs/CONTRACTS.md), the [asset and model attribution](docs/ATTRIBUTION.md) and the [documentation index](docs/README.md). `scripts/gate.sh` runs the repository checks, and `npm --prefix web test` runs the web suite.

## Limits

Diaphana is a hackathon prototype for explanation and research, not a medical device. Use sample or properly licensed public data. The animations are illustrative, and the scan readers and generated answers need clinical review before they could be used for care.
