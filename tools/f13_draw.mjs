// Ask F13's Espresso model for one picture and save the SVG.
// Usage: node tools/f13_draw.mjs "the human heart, labelled" samples/heart.svg [--labels] [--language de] [--photo]
// The key is read from F13_API_KEY (or ESPRESSO_API_KEY) in the environment and is never printed.
import { writeFile } from "node:fs/promises";
const BASE = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1";
const key = process.env.F13_API_KEY || process.env.ESPRESSO_API_KEY;
if (!key) { console.error("Set F13_API_KEY first (see .env.example)."); process.exit(1); }
const args = process.argv.slice(2);
const request = args[0], out = args[1];
if (!request || !out) { console.error('Usage: node tools/f13_draw.mjs "<request>" <out.svg> [--labels] [--language xx] [--photo]'); process.exit(1); }
const body = { model: "espresso", messages: [{ role: "user", content: request }] };
if (args.includes("--labels")) body.labels = true;
if (args.includes("--photo")) body.photo = true;
const li = args.indexOf("--language"); if (li > 0) body.language = args[li + 1];
const started = Date.now();
const response = await fetch(BASE + "/chat/completions", {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(300_000),
});
const json = await response.json();
const seconds = ((Date.now() - started) / 1000).toFixed(1);
if (!response.ok) { console.error(`${response.status} ${json?.error?.code}: ${json?.error?.message} (${seconds}s)`); process.exit(2); }
const svg = json.choices[0].message.content;
await writeFile(out, svg);
if (json.generated_image?.image?.b64_json) await writeFile(out.replace(/\.svg$/, ".png"), Buffer.from(json.generated_image.image.b64_json, "base64"));
console.log(`saved ${out}: ${svg.length} characters in ${seconds}s${json.generated_image ? " (with photo)" : ""}`);
