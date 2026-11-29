// Dev script, not served (captain, 2026-11-29): whiteboard sketches of the knee for the take-home, drawn by a
// Gemini image model, to compare with the one F13 drawing the slides use today. A prototype: nothing in the
// app reads its output until a style is picked.
//
//   node tools/whiteboard_sketches.mjs --env <path to .env> --out <folder> [--model gemini-3-pro-image] [--only id,id]
//
// The key is read from GEMINI_API_KEY, or from the .env named by --env; it is never printed. Every sketch after
// the first is sent with the first as its style reference, so the set reads as one hand.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";

const args = Object.fromEntries(process.argv.slice(2).reduce((out, a, i, all) => (a.startsWith("--") ? [...out, [a.slice(2), all[i + 1]]] : out), []));
const MODEL = args.model ?? "gemini-3-pro-image";
const OUT = args.out;
if (!OUT) throw new Error("--out <folder> is required");

function keyFrom(envPath) {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  if (!envPath) return null;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*GEMINI_API_KEY\s*=\s*(.*?)\s*$/);
    if (m) return m[1].replace(/^["']|["']$/g, "");
  }
  return null;
}
const KEY = keyFrom(args.env);
if (!KEY) throw new Error("No GEMINI_API_KEY in the environment or in --env");

// One style for every sketch: a doctor's quick drawing with a marker on a whiteboard.
const STYLE = [
  "A hand-drawn sketch made with a black whiteboard marker on a clean white whiteboard, the way a knee surgeon draws for a patient during a consultation.",
  "Confident, slightly imperfect single-weight ink lines, simple hatching for shading, no colour fills, no gradients, no photo-realism, no 3D rendering.",
  "Exactly one accent colour: red marker, used only for the one structure the drawing is about.",
  "A flat pure white (#FFFFFF) background over the whole square image, as clean as a scan: no grey tint, no board texture, no frame, no hands, no pens, no shadows.",
  "Absolutely no text, letters, numbers, labels, arrows with words, or watermarks anywhere in the image.",
  "Anatomically correct proportions for an adult human knee.",
].join(" ");

// Which side is which in a front view, so a tunnel or a fixing is drawn on the side it is on (the ACL runs from
// the outer wall of the femur's notch to the inner front of the tibia).
const SIDES = "The fibula is on the LEFT of the picture, so the left is the knee's outer side and the right is its inner side.";
/** What each sketch shows. Anatomy only as it is: the ACL runs from the back of the femur's outer notch wall forward to the front middle of the tibia. */
const SKETCHES = [
  { id: "acl-healthy", what: "A front view of a right knee joint with the kneecap left out: the lower end of the thigh bone (femur) above, the top of the shin bone (tibia) below, the thin calf bone (fibula) on the outer side. Inside the gap between them, the anterior cruciate ligament drawn in red as an intact band running diagonally from the femur's notch down and forward to the middle of the tibia's top. The posterior cruciate ligament behind it in black ink." },
  { id: "acl-torn", what: "The same front view of the knee joint as a healthy one, but the anterior cruciate ligament in red is torn through its middle: two frayed stumps, one hanging from the femur's notch and one standing up from the tibia, with a clear gap between them. The posterior cruciate ligament intact in black ink." },
  { id: "menisci", what: "Seen straight from above: the flat top of a right shin bone (tibial plateau) as a wide rounded outline, with the thigh bone removed. On it lie two separate crescent-shaped cartilage pads drawn in red, each a thick band that is wide at the outer rim and thins toward the middle. On the RIGHT (inner) half, the medial meniscus: the larger pad, a wide open C like a horseshoe, its two ends far apart and both pointing toward the centre of the plateau. On the LEFT (outer) half, the lateral meniscus: the smaller pad, almost a closed O, its two ends close together near the centre. Between the two pads, in the middle, a small bare strip of bone with the cut ends of the two cruciate ligaments as two small ovals in black ink. The two pads never touch each other and are not concentric rings." },
  { id: "tunnels", what: `A front view of the knee joint, femur above and tibia below, fibula on the left. ${SIDES} The gap in the middle of the joint is empty: no ligament at all is drawn there. Two drill tunnels, each a narrow straight tube drawn as a red dashed outline, both lying on ONE straight diagonal line as if a single drill had gone through both bones: the lower tunnel starts on the RIGHT (inner) front surface of the tibia a hand's width below the joint and runs up and to the left to the centre of the tibia's top; the upper tunnel continues the same line from the notch between the femur's two rounded ends up and to the LEFT, coming out on the LEFT (outer) side of the femur. The tunnels do not cross each other.` },
  { id: "graft", what: `A front view of the knee joint, femur above and tibia below, fibula on the left. ${SIDES} A new ligament drawn in red as ONE smooth straight band of a few parallel tendon strands, lying on one straight diagonal line: it starts inside a tunnel in the tibia that opens on the RIGHT (inner) front of the tibia below the joint, crosses the joint where the old ligament was, and ends inside a tunnel that comes out on the LEFT (outer) side of the femur. The tunnels are drawn as faint dashed black outlines around the band. Nothing loops outside the bones.` },
  { id: "fixation", what: `A front view of the knee joint, femur above and tibia below, fibula on the left. ${SIDES} A new ligament graft in black ink lies on one straight diagonal line, from a tunnel opening on the RIGHT (inner) front of the tibia below the joint, across the joint, up through a tunnel to the LEFT (outer) side of the femur. Only the two fixings are red: at the top left, a small flat oblong metal plate (a button) lying flat against the outer surface of the femur where the tunnel comes out, holding the graft by a short loop of suture that runs into the tunnel; at the bottom right, a screw sitting entirely inside the tibial tunnel beside the graft, its head level with the bone surface. Nothing sticks out from the bones except the flat button.` },
  { id: "rehab", what: "A horizontal timeline drawn as one long marker line from left to right with five small simple stick-figure scenes along it, left to right: a person walking with two crutches and a knee brace, a person on an exercise bike, a person doing a slow squat, a person jogging, a person kicking a football. Only the final football scene is drawn in red; everything else in black ink." },
];

async function draw(sketch, reference) {
  const parts = [];
  if (reference) {
    parts.push({ text: "Match the drawing style of this reference image exactly: same marker, same line weight, same hatching, same white background, same single red accent." });
    parts.push({ inlineData: { mimeType: "image/png", data: reference } });
  }
  parts.push({ text: `${STYLE}\n\nDraw: ${sketch.what}` });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } } }),
  });
  if (!res.ok) throw new Error(`${sketch.id}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  const image = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!image) throw new Error(`${sketch.id}: no image in the answer (${JSON.stringify(body).slice(0, 300)})`);
  return image.data;
}

mkdirSync(OUT, { recursive: true });
const only = args.only ? new Set(args.only.split(",")) : null;
// A repeat run of some sketches keeps the set's first drawing as their style reference instead of drawing it anew.
const first = path.join(OUT, `${SKETCHES[0].id}.png`);
let reference = only && !only.has(SKETCHES[0].id) && existsSync(first) ? readFileSync(first).toString("base64") : null;
for (const sketch of SKETCHES) {
  if (only && !only.has(sketch.id) && (reference || sketch !== SKETCHES[0])) continue;
  const t = Date.now();
  const data = await draw(sketch, reference);
  reference ??= data;
  writeFileSync(path.join(OUT, `${sketch.id}.png`), Buffer.from(data, "base64"));
  console.log(`${sketch.id}.png  ${((Date.now() - t) / 1000).toFixed(1)} s`);
}
writeFileSync(path.join(OUT, "prompts.json"), JSON.stringify({ model: MODEL, style: STYLE, sketches: SKETCHES }, null, 2));
