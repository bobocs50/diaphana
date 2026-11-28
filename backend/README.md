# Pictures to 3D pipeline (D-014)

Moved here from the top README. Paths are relative to the repository root.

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

## Setup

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

## Run

```sh
cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000     # API on :8000
cd frontend && npm run dev                                             # app on http://localhost:5173
```

`http://localhost:5173/?glb=<url>&manifest=<url>` opens only the 3D viewer on a given model.

## Demo script and tests

```sh
backend/.venv/bin/python scripts/demo.py "explain a torn ACL"                    # plan, SVGs, GLBs and manifests in ./out/<run-id>/
backend/.venv/bin/python scripts/demo.py --only-f13 "anterior view of the human knee joint, labelled"  # one SVG and its latency
cd backend && .venv/bin/python -m pytest -q                                      # offline, never calls a vendor
scripts/gate.sh                                                                  # everything that must be green before a commit
```

Every F13 call is appended to `logs/f13_calls.jsonl` as one flat JSON line (request, status, latency, cache and mock flags). Repeated requests are served from `.cache/f13/`.

## How the 3D is made

Body Explained turns each coloured region of an anatomy SVG into a rounded 3D part by solving a Poisson equation and taking its square root. Baran and Lehtinen describe this inflation (Notes on Inflating Curves, 2009), and Ink-and-Ray (Sýkora et al., ACM TOG 2014) and Monster Mash (Dvorožňák et al., SIGGRAPH Asia 2020) build on it. Like those systems, we solve it with a cotangent finite-element Laplacian on a constrained Delaunay triangulation, and we close each part with a mirrored back side, as Teddy (Igarashi et al., 1999) and Monster Mash do. Parts are stacked in the drawing's depth order, following the bas-relief idea of Ink-and-Ray. Sources and what was checked: `notes/INFLATION_RESEARCH.md`.

Part names come from the picture itself: F13 names each part in the SVG, and that name becomes the mesh name and the entry in the parts list.

## Known limits

- Inflation guesses depth. Thickness comes from how wide a shape is on the page, not from anatomy.
- The back is a flattened mirror of the front. The viewer therefore opens in relief mode, limited to 35° either side.
- Every part is a closed rounded shape. Parts that meet in the body are not joined to each other, and parts hidden behind others in the drawing are not rebuilt.
- Choices of ours that no paper backs: later parts are lifted by 0.6 of the surface below, the back is flattened to 0.85, a part's height is capped so a large organ does not dwarf small ones, and each piece is scaled so a long strip has a round cross-section (the plain formula makes it 1.41 times too tall).
- In a hand-drawn SVG without part names, labels are matched to the nearest shape and can land on the wrong part.
- F13 photos are generated, not real anatomy.
- Jobs live in memory and are lost on a restart; files in `out/` stay.

## The first prototype

Serve the folder and open it in a browser. No install, no keys.

```sh
node server/server.mjs
```

Then open http://localhost:8787/prototype/. (The root, http://localhost:8787, shows the app from `web/` once it is built: `cd web && npm ci && npm run build`; until then it shows this prototype too.) The server has no dependencies to install (Node 20 or newer). With `F13_API_KEY` in `.env`, the Generate button asks F13 for a fresh drawing; without a key the app shows the F13 drawings saved in `prototype/`. Opening `prototype/index.html` directly as a file also works, but only with the flat diagram: the 3D heart needs the page to be served.

It is a clickable reference for the flow and the look, built before the orthopaedic focus, so its example cases are about the heart. The stage has three views. **Diagram** is a real F13 drawing: every part is its own named shape, so it can be tapped and marked. **3D body** is real anatomy (see credits below). **Both** shows them side by side: marking a part in one marks it in the other, matched by part name. Drag to rotate, tap a part, use X-ray to see the valves inside the 3D body and Explode to pull the parts apart. The rest is still sample data: the texts are prewritten, any six digits pass the code step, and the voice is the browser's own. Gradium voice is not part of the prototype; it is in the live mode page, which the same server serves at http://localhost:8787/live/.
