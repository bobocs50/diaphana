<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-on-dark.svg">
  <img src="docs/brand/lockup-on-light.svg" width="320" alt="Diaphana">
</picture>

**Explain MRI findings with interactive 3D anatomy.**

Built at Big Berlin Hack 2026 for the Wildcard (Open Innovation) and Aikido tracks.

</div>

Diaphana gives doctors a 3D model they can use to explain an injury and its treatment during a visit. As the doctor speaks, the stage can focus on the anatomy being discussed. Patients can revisit the explanation afterward with illustrated slides, optional narration, and questions about the visit.

## Try the demo

Use Node.js 24, the major version used in the [Docker image](Dockerfile). From the repository root:

```sh
npm --prefix web ci
npm --prefix web run build
node server/server.mjs
```

1. Open [the app](http://127.0.0.1:8787) and choose **Knee** under **Last runs** to review Lukas’s sample MRI.
2. Select **Start live visit**, then **Show the problem**. Scrub the timeline or use the panel to separate the knee structures and hide layers.
3. Select **Next: treatment** to see the ACL reconstruction, then **Finish visit**.
4. Choose **Hand over to Lukas**, enter the sample PIN `123456`, and select **Open**. Explore the illustrated slides and try a suggested question.

The sample works without partner keys or MRI model downloads. Choose **Lower back** on the home screen for the separate lumbar spine example. For development, run `npm --prefix web run dev` alongside the API and open [Vite](http://127.0.0.1:5173).

## In action

These captures use sample visits and show the progression from scan to take-home.

| **1. MRI upload** | **2. Sample knee MRI and patient profile** |
| :---: | :---: |
| ![Home screen with 3D body and MRI upload](docs/screenshots/01_home.png) | ![Patient profile with 3D body and knee MRI slices](docs/screenshots/03_profile.png) |
| **3. ACL injury and instability** | **4. ACL reconstruction** |
| ![3D knee showing the ACL tear and live transcript](docs/screenshots/04_live_problem.gif) | ![ACL reconstruction with a timeline and anatomy panel](docs/screenshots/05_live_treatment.gif) |
| **5. Take-home illustrations and questions** | **6. Lumbar spine example** |
| ![Take-home slides alongside interactive 3D anatomy](docs/screenshots/06_takehome.gif) | ![Lumbar spine view showing a sample herniated disc and nerve root](docs/screenshots/07_spine_3d.png) |

## MRI readers

The knee upload accepts `.npy` and `.pck` volumes and can show the scan slices and highlight suggested findings. The lumbar upload accepts `.mha`, `.nii`, and `.nii.gz`. It runs the spine reader and opens the built-in lower-back visit afterward. With Gemini configured, region checking can send up to three preview slices to Gemini.

Set up the readers separately with [uv](https://docs.astral.sh/uv/) and Python 3.12. Run `sh mri/knee/setup.sh` for the knee reader. For lumbar uploads that need automatic outlines, run `bash mri/spine/setup.sh --segmenter`. The [knee](mri/knee/README.md) and [spine](mri/spine/README.md) guides document the downloads, sample scans, and command-line usage.

| Reader | Evaluation | Result |
| --- | --- | --- |
| Knee ACL, 8-member ConvNeXt ensemble | 757 held-out KneeMRI cases | **0.891 AUC** for injured versus healthy. At the demo thresholds, it flagged 43 of 44 complete ruptures and missed 52 of 138 partial tears. |
| Lumbar spine, our geometry-based reader | Five-fold SPIDER cross-validation on 159 patients, using dataset outlines | **0.877 per-disc AUC** for herniation. Among patients with one herniated level, it ranked that level first in 29 of 44 cases and in the top two in 41 of 44. |

See the [full benchmark and methodology](docs/MODEL_ACCURACY.md) for the alternatives we tested, the small spine holdout, and the limits of testing on public scans. The reported spine numbers use expert outlines. Performance with automatically generated outlines and on scans from other hospitals remains to be established.

## Partner integrations

For optional services, copy [`.env.example`](.env.example) to `.env` and set the keys for the services you want to use.

| Partner | Where it runs |
| --- | --- |
| **Google DeepMind (Gemini)** | Transcribes doctor and patient speech, routes the live stage to anatomy, and generates visit summaries and answers from available visit context. Patient voice input starts with a tap and sends with another tap. Configure `GEMINI_API_KEY` and `GEMINI_MODEL`. |
| **Gradium** | Generates audio for knee take-home narration and spoken answers. Set `GRADIUM_API_KEY`. |
| **Tavily** | Looks up general background from allowlisted medical sites and provides links for take-home answers. Set `TAVILY_API_KEY`. |
| **Vonage** | Optional stage handover with a visit PIN from the doctor and a separate six-digit SMS code. Set `STAGE_TAKEHOME_2FA=1`, `VONAGE_API_KEY`, and `VONAGE_API_SECRET`. |
| **Aikido** | Repository scanning, dependency AutoFix, and optional Zen runtime protection via `npm --prefix server ci` and `npm --prefix server start`. See the [side-track log](docs/AIKIDO_SIDETRACK.md). |
| **ClickHouse** | Optional backend storage for visit metadata and exploration events through `/api/events`. The doctor activity dashboard is outside the current stage. |
| **F13 Espresso** | Optional SVG generation through `/api/diagram`. The main take-home uses bundled illustrations. |

### Aikido scan evidence

Aikido opened two dependency AutoFix PRs for the side-track demonstration. The repository view below shows zero open issues on Diaphana’s `main` branch at the time of capture.

![Aikido repository view for Diaphana’s main branch showing zero open issues](docs/screenshots/08_aikido_main.png)

The separate Aikido Issue Summary shows **326 solved** and **61 new** in the preceding seven days, alongside **16 AutoFixed** and **188 Auto-Ignored**. Its selected view shows **1 single issue**. The summary capture leaves the repository scope unspecified.

![Aikido Issue Summary showing 326 solved, 61 new, 16 AutoFixed, 188 Auto-Ignored, and one single issue](docs/screenshots/09_aikido_issue_summary.png)

## Architecture and limits

- [`web/`](web/) contains the React, TypeScript and Three.js stage. [`server/`](server/) serves the built app and the Node HTTP API. [`mri/`](mri/) contains the Python volume readers. See the [API contracts](docs/CONTRACTS.md) and [asset and model attribution](docs/ATTRIBUTION.md).
- The home screen links to `/waitlist`. It stores signups in SQLite at `WAITLIST_DB` or, by default, `data/waitlist/signups.sqlite`.
- Use sample or appropriately licensed public data. Diaphana is a hackathon prototype for explanation and research. The animations are illustrative, and the scan readers and generated answers require clinical review before they could be used for care.

Run `scripts/gate.sh` for the repository checks and `npm --prefix web test` for the web suite. The [documentation index](docs/README.md) links to the remaining design notes and decisions.
