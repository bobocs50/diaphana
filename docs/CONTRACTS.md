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

### The MRI report as a second way in (D-017)

Same route, same response. One extra request field says where the text came from; the report text goes in `transcript`.

```json
{ "visitId": "", "source": "report", "transcript": "MRI left knee: partial tear of the anterior cruciate ligament…", "level": "adult", "language": "en" }
```

`source` is `transcript` (default, the doctor's words) or `report` (text the patient pasted from their MRI report). Pasted text only for the demo; a photographed report (image field + text recognition) is not in scope.

## Answer a patient's question (LLM)

`POST /api/live/answer`

```json
{ "visitId": "", "question": "Will it heal by itself?", "partId": "anterior-cruciate-ligament", "level": "adult", "language": "en" }
```

`partId` is the part the camera is on when the patient asks, or `null`.

```json
{
  "head": "",
  "body": "",
  "partId": "anterior-cruciate-ligament",
  "askDoctor": false,
  "sources": [{ "title": "", "url": "" }]
}
```

- The answer is grounded in this visit only: its transcript or report and the doctor's marks. It never contradicts the doctor and is labelled as not medical advice.
- `partId` tells the frontend where to fly the camera; it is a `data-part` name of the visit's F13 drawing.
- `askDoctor: true` when the visit cannot settle it; the frontend then shows "Ask your doctor at the next visit" and logs it as still unclear.
- `sources` may be empty until Tavily has an owner (LANES.md section 6).
```
