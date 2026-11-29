<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-on-dark.svg">
  <img src="docs/brand/lockup-on-light.svg" width="320" alt="diaphana">
</picture>

The doctor explains a knee on a 3D model the patient can see, and the patient takes the same knee home.

</div>

## What it does

| Part | What happens |
| --- | --- |
| Profile and MRI | The patient's case and their scan. `Submit an MRI` sends a knee scan to a research model on the server, which marks the cruciate ligament for the doctor to confirm ([mri/knee/README.md](mri/knee/README.md)). |
| Live visit | The doctor talks; the stage follows the words, from the whole body into the knee, through the problem and the treatment. One slider moves through the steps; a panel pulls the knee apart and hides structures. |
| Take-home | A code opens the visit on any device: the same knee, slides that replay what was said, and room to ask more. |

## Run it

Node 20 or newer. The API and the app run in two terminals.

```sh
cp .env.example .env                # fill in the keys you have; never commit .env
node server/server.mjs              # terminal 1: the API on http://127.0.0.1:8787
cd web && npm ci && npm run dev     # terminal 2: the app on http://127.0.0.1:5173
```

The live visit needs `GEMINI_API_KEY` to follow what the doctor says. The other keys in `.env.example` switch on their own services (Gradium voice, Vonage phone code, ClickHouse, Tavily, F13). The scan reader is set up once with `sh mri/knee/setup.sh` (about 1.7 GB).

Before a commit: `scripts/gate.sh`. In `web/`: `npm test`, `npm run lint`.

## The demo

1. Open http://127.0.0.1:5173 and click `Try the demo instead`, then `Start live visit`.
2. The camera flies from the body into the knee as the doctor names it. Click `Show the problem`.
3. Drag the slider or press play; use the panel on the right to pull the knee apart or hide parts.
4. Click `Next: treatment` (it plays by itself), then `Finish visit`.
5. Click `Hand over to …`, then `Open`, and step through the slides with `Next`.

The lumbar spine case opens with `?demo=spine`.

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

- [docs/FRONTEND.md](docs/FRONTEND.md): the flow and the look.
- [docs/CONTRACTS.md](docs/CONTRACTS.md): what each service receives and returns.
- [docs/DECISIONS.md](docs/DECISIONS.md): every settled choice and why.
- [docs/LANES.md](docs/LANES.md): who owns which files.
- [docs/AIKIDO_SIDETRACK.md](docs/AIKIDO_SIDETRACK.md): the security findings and what was done with each.
- [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md): anatomy, scans, models and fonts we use, and their licences.
- [docs/README.md](docs/README.md): the index of all docs. Agents start at [AGENTS.md](AGENTS.md).
