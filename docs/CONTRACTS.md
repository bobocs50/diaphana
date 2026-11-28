# Contracts

<!--
Status: current - changes with the API
Checked against: cef12ea
-->

What each step receives and returns. These are proposals so that four people can build in parallel; change them here first when something needs to change.

All bodies are JSON. `level` is one of `kid`, `adult`, `senior`.

## Explain a diagnosis (Gemini)

`POST /api/explain`

```json
{ "diagnosis": "Atrial fibrillation", "level": "senior" }
```

Returns the affected structures, the three explanation levels and a brief for the diagram.

```json
{
  "structures": [{ "name": "Left atrium" }, { "name": "Right atrium" }],
  "levels": {
    "kid":    { "head": "", "body": "", "next": "", "why": "" },
    "adult":  { "head": "", "body": "", "next": "", "why": "" },
    "senior": { "head": "", "body": "", "next": "", "why": "" }
  },
  "diagramBrief": "Labelled front view of the human heart, four chambers, valves and great vessels"
}
```

## Draw a diagram (F13)

`POST /api/diagram`

```json
{ "brief": "", "level": "senior", "kind": "main", "focus": null }
```

`kind` is `main`, `why` or `part`. `focus` names a part when the patient tapped one.

```json
{ "svg": "<svg>...</svg>", "parts": [{ "id": "left-atrium", "label": "Upper left chamber" }] }
```

Each part must be its own shape with a stable `id`, so it can be tapped and marked.

## Find a structure in the 3D body

In the browser, from the anatomy viewer:

```ts
findStructure(name: string): string[]   // mesh ids, empty when nothing matches
highlight(meshIds: string[]): void      // isolate and colour red
```

## Visits

`POST /api/visits` creates a visit when the doctor presses send.

```json
{ "patientName": "", "phone": "", "diagnosis": "", "level": "senior", "marked": ["left-atrium"], "explain": {}, "diagramSvg": "" }
```

```json
{ "visitId": "", "link": "" }
```

## Phone code (Vonage)

`POST /api/verify/start` with `{ "visitId": "" }` sends the code and returns `{ "sent": true }`.

`POST /api/verify/check` with `{ "visitId": "", "code": "123456" }` returns `{ "ok": true, "visit": {} }` or `{ "ok": false }`.

The visit is never returned before the code is checked.

## What the patient explored (ClickHouse)

`POST /api/events` with `{ "visitId": "", "type": "tap", "detail": "left-atrium" }`.

`type` is one of `open`, `tap`, `why`, `simpler`, `next`, `listen`, `back`.

`GET /api/visits/:id/events` returns the list in time order for the doctor.

## Trusted sources (Tavily)

`GET /api/sources?diagnosis=` returns `[{ "title": "", "url": "" }]`, limited to an agreed list of medical sites.

## Read aloud (Gradium)

`POST /api/speak` with `{ "text": "", "level": "senior" }` returns audio.

## Transcript to diagram prompt (LLM, D-010)

`POST /api/live/prompt`

```json
{ "visitId": "", "transcript": "…the front cruciate ligament in your left knee is partly torn…", "level": "adult", "language": "en" }
```

```json
{
  "f13Prompt": "Labelled side view of a left knee: femur, tibia, patella, ACL (id acl), PCL (id pcl), medial meniscus (id meniscus-medial). Clean medical illustration.",
  "marks": [{ "partId": "acl", "kind": "damaged", "note": "partial tear" }],
  "facts": [{ "head": "", "body": "" }],
  "atlasNames": { "acl": "Anterior cruciate ligament" }
}

## Pictures and 3D pipeline (D-014)

The Python service in `backend/`. Text in, a plan of pictures out, each picture drawn by F13 Espresso and, for anatomy, inflated into a 3D model. Vendor shapes: docs/F13_ESPRESSO_API.md.

### HTTP

| Route | Body | Returns |
|---|---|---|
| `GET /api/health` | | `{ "ok": true, "mock_f13": bool, "mock_planner": bool }` |
| `POST /api/plan` | `{ "text": "1..500 chars", "language": "en" }` | a Plan |
| `POST /api/jobs` | `{ "plan": Plan }` | `{ "job_id": "" }` |
| `GET /api/jobs/{job_id}` | | a Job |
| `POST /api/model` | `{ "svg_id": "", "thickness": 0.2..3.0 }` | `{ "glb_url": "", "manifest": [Part] }` |
| `GET /out/...` | | static files written by jobs |

To redraw one picture, post a new job whose plan holds only that picture.

```json
Plan    { "topic": "", "mock": false, "pictures": [Picture] }
Picture { "id": "p1", "kind": "diagram | drawing | chart | map", "request": "<= 400 chars",
          "labels": true, "language": "en", "photo": false, "make_3d": true,
          "structures": ["anterior cruciate ligament"], "purpose": "" }
Job     { "job_id": "", "status": "running | done", "pictures": [PictureStatus] }
PictureStatus {
  "id": "p1", "kind": "", "request": "", "purpose": "", "make_3d": true,
  "status": "queued | drawing | building_3d | done | error",
  "svg_id": "<job_id>/<picture_id>", "svg_url": "/out/…svg", "photo_url": null,
  "glb_url": null, "manifest": null, "error": null, "mock": false, "cached": false,
  "started_at": 0.0, "timings": { "draw_s": null, "build_s": null, "total_s": null } }
Part    { "id": "femur", "name": "femur", "label": "Femur", "color": "#d3d1c7",
          "kind": "region | tube", "centroid": [0, 0, 0], "bbox": [[0, 0, 0], [0, 0, 0]] }
```

`Part.name` is the name of exactly one node in the GLB. Coordinates are the GLB's: drawing centred, y up, +z towards the viewer, larger viewBox side = 2.0. `mock: true` marks sample data made without the vendor.

### Python seams

```python
# app/svg2mesh/builder.py
class ModelBuilder(Protocol):
    def build(self, svg: str, thickness: float = 1.0) -> tuple[bytes, list[dict]]: ...  # (glb, [Part])
# app/f13.py
@dataclass
class F13Result: svg: str; photo_png: bytes | None; latency_s: float; cached: bool; mock: bool; request: str
class F13Error(Exception): status: int; code: str
class F13Client:
    def __init__(self, api_key: str | None = None, *, cache_dir=None, log_path=None, rephrase=None): ...
    async def draw(self, request: str, *, labels=False, language="en", photo=False) -> F13Result: ...
    async def aclose(self) -> None: ...
# app/planner.py
async def make_plan(text: str, language: str = "en") -> Plan: ...
async def rephrase(request: str, error: str) -> str: ...
# app/config.py
settings  # espresso_api_key, gemini_api_key, gemini_model, out_dir, cache_dir, f13_log_path, cors_origins
```
