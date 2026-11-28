# Body Explained

A doctor marks a diagnosis on a diagram, and the patient explores it at home at their own level.

Built at Big Berlin Hack, 28 to 29 November 2026, in the F13 track.

## The flow

1. The doctor enters the diagnosis and the patient's age group. A labelled vector diagram is generated.
2. The doctor taps the affected part to mark it red and sends a link.
3. The patient opens the link with a code sent to their phone.
4. The patient sees the diagram, explained for their age: child, adult or senior.
5. The patient taps a part, or asks "Why?" or "Simpler please", and gets a new diagram.
6. One tap returns to the doctor's original diagram.
7. The doctor sees what the patient tapped and asked, which shows what was not understood.

## Try the prototype

Open `prototype/index.html` in a browser. No install, no keys.

It is a clickable reference for the flow and the look. Everything in it is sample data: the heart is hand-drawn, the texts are prewritten, any six digits pass the code step, and the voice is the browser's own. No partner service is connected yet.

## Partner technologies

| Partner | Job in the product | Status |
|---|---|---|
| F13 | Generates every diagram as vector graphics | Not connected |
| Gemini | Turns the diagnosis into the affected body part and writes the three explanation levels | Not connected |
| Vonage | Sends the phone code that opens the patient's link | Not connected |
| ClickHouse | Stores visits and every patient tap and question | Not connected |
| Tavily | Finds trusted patient sources for each explanation | Not connected |
| Gradium | Reads the explanation aloud | Not connected |
| Aikido | Security scan of this repository | Not connected |

## Planned structure

```
prototype/   clickable reference, one HTML file
docs/        contracts between the screens and each service
web/         the app: doctor screen, code step, patient screen, 3D body   (to be added)
server/      one small API that talks to the partner services             (to be added)
```

`docs/contracts.md` describes what each service step receives and returns. The screens can be built against sample answers in that shape while each real service is connected behind it.

## Keys

Copy `.env.example` to `.env` and fill in your own keys. `.env` is ignored by git. Never commit a key.

## Third-party work

To be listed here as it is added, with licences. Planned: the human-atlas viewer (MIT) and BodyParts3D anatomy data (CC BY 4.0, credit required).

## Not medical advice

This is a hackathon project. The explanations are illustrative, are not checked by a clinician, and the tool does not diagnose.
