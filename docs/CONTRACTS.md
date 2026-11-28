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
