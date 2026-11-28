// Run: node web/src/body3d/match.test.mjs   (free: reads files in the repo, no network)
import { readFileSync } from "node:fs";
import { buildIndex, matchAll } from "./match.js";

const root = new URL("../../../", import.meta.url);
const pack = JSON.parse(readFileSync(new URL("prototype/heart.json", root), "utf8"));
const index = buildIndex(pack);
const partsOf = (file) => [...new Set([...readFileSync(new URL(file, root), "utf8").matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]))].filter((n) => n !== "flow");

// What a person would call the right answer, for the parts of real F13 drawings in samples/.
const EXPECT = {
  "left-atrium": "la", "right-atrium": "ra", "left-ventricle": "lv", "right-ventricle": "rv",
  "aorta": "aorta", "pulmonary-artery": "pa", "pulmonary-vein": "pv", "superior-vena-cava": "svc",
  "bicuspid-valve": "mv", "tricuspid-valve": "tv", "aortic-valve": "av", "pulmonary-valve": "pvalve",
  "heart-muscle": "muscle", "septum": "muscle",
  "left-coronary-artery": "cor", "right-coronary-artery": "rca",
  // drawn by F13 but not in the heart pack: must stay unmatched, never guessed
  "inferior-vena-cava": null, "papillary-muscles": null, "tendons": null, "clot": null, "starved-muscle": null,
  "artery-wall": null, "blood": null, "fatty-deposit": null,
};
let wrong = 0, seen = 0;
for (const file of ["samples/heart-labelled.svg", "samples/coronary-arteries.svg"]) {
  const got = matchAll(index, partsOf(file));
  for (const [name, id] of Object.entries(got)) {
    if (!(name in EXPECT)) { console.log(`  note  ${name} -> ${id} (no expectation written)`); continue; }
    seen++;
    if (EXPECT[name] !== id) { wrong++; console.log(`  FAIL  ${name}: got ${id}, expected ${EXPECT[name]}`); }
  }
}
if (!seen) { console.log("no parts checked"); process.exit(1); }
console.log(wrong ? `${wrong} of ${seen} wrong` : `all ${seen} part names matched as expected`);
process.exit(wrong ? 1 : 0);
