// Run: node web/src/body3d/findings.test.mjs   (free: no network)
import { readFileSync } from "node:fs";
import { findingsFromText } from "./findings.js";

const manifest = JSON.parse(readFileSync(new URL("../../../frontend/public/anatomy/knee.manifest.json", import.meta.url), "utf8"));
const ids = new Set(manifest.map((m) => m.id));
const CASES = [
  ["Complete tear of the ACL. The PCL is intact.", [["anterior_cruciate_ligament", "damaged"]]],
  ["Horizontal tear of the posterior horn of the medial meniscus; lateral meniscus intact.", [["medial_meniscus", "damaged"]]],
  ["Grade 2 MCL sprain and bone bruise of the lateral femoral condyle.", [["tibial_collateral_ligament", "damaged"], ["femur", "damaged"]]],
  ["Chondromalacia patellae.", [["patellar_cartilage", "damaged"]]],
  ["Full-thickness defect of the femoral cartilage.", [["femoral_cartilage", "damaged"]]],
  ["No fracture. Ligaments are normal.", []],
  ["Your left knee has a partial tear of the anterior cruciate ligament.", [["anterior_cruciate_ligament", "damaged"]]],
];
let bad = 0;
for (const [text, want] of CASES) {
  const got = findingsFromText(text, ids).map((f) => [f.id, f.kind]);
  if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`  FAIL  "${text}"\n        got ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`); }
}
for (const [, want] of CASES) for (const [id] of want) if (!ids.has(id)) { bad++; console.log(`  FAIL  ${id} is not in the knee pack`); }
console.log(bad ? `${bad} failed` : `all ${CASES.length} report sentences marked as expected`);
process.exit(bad ? 1 : 0);
