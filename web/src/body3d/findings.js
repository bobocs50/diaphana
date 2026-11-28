// Words of a knee MRI report -> the structures of the knee pack to mark (frontend/public/anatomy/knee.manifest.json).
// Plain rules, no model: radiology reports use a small, stable vocabulary and abbreviations.
// Each finding returns { id, kind, phrase }: kind is "damaged" (torn, ruptured, fractured...) or "noted".

const ALIASES = [
  [/\b(acl|anterior cruciate( ligament)?)\b/i, "anterior_cruciate_ligament"],
  [/\b(pcl|posterior cruciate( ligament)?)\b/i, "posterior_cruciate_ligament"],
  [/\b(mcl|medial collateral( ligament)?|tibial collateral( ligament)?)\b/i, "tibial_collateral_ligament"],
  [/\b(lcl|lateral collateral( ligament)?|fibular collateral( ligament)?)\b/i, "fibular_collateral_ligament"],
  [/\bpatellar (ligament|tendon)\b/i, "patellar_ligament"],
  [/\bmedial menisc(us|al)\b/i, "medial_meniscus"],
  [/\blateral menisc(us|al)\b/i, "lateral_meniscus"],
  [/\b(itb|iliotibial (band|tract))\b/i, "iliotibial_tract"],
  [/\bpopliteus tendon\b/i, "popliteus_tendon"],
  [/\b(patellar cartilage|retropatellar cartilage|chondromalacia patellae)\b/i, "patellar_cartilage"],
  [/\b(femoral|trochlear|condylar) cartilage\b/i, "femoral_cartilage"],
  [/\bmedial tibial (plateau )?cartilage\b/i, "medial_tibial_cartilage"],
  [/\blateral tibial (plateau )?cartilage\b/i, "lateral_tibial_cartilage"],
  [/\b(femur|femoral condyle|distal femur)\b/i, "femur"],
  [/\b(tibia|tibial plateau|proximal tibia)\b/i, "tibia"],
  [/\b(fibula|fibular head)\b/i, "fibula"],
  [/\b(patella|kneecap)\b/i, "patella"],
];
const DAMAGE = /\b(tear|torn|rupture[d]?|disrupt(ed|ion)|fracture[d]?|avulsion|sprain(ed)?|defect|lesion|contusion|bruise|edema|oedema|degenerat\w*|chondromalacia|insufficien\w*)\b/i;
const NEGATION = /\b(no|without|intact|normal|unremarkable|negative for)\b/i;
const CLAUSES = /[.;\n]|,\s*(?:and|but|while)\s+|\bbut\b/i;

// Clause by clause, so "the ACL is torn; the PCL is intact" marks only the ACL.
export function findingsFromText(text, knownIds) {
  const out = [], seen = new Set();
  for (const clause of String(text).split(CLAUSES)) {
    if (!clause || !clause.trim()) continue;
    const damaged = DAMAGE.test(clause), negated = NEGATION.test(clause);
    const taken = []; // character spans already matched by a more specific rule
    for (const [rx, id] of ALIASES) {
      const m = rx.exec(clause);
      if (!m) continue;
      const span = [m.index, m.index + m[0].length];
      if (taken.some(([a, b]) => span[0] < b && a < span[1])) continue; // "femoral cartilage" is not the femur
      taken.push(span);
      if (seen.has(id) || (knownIds && !knownIds.has(id))) continue;
      if (negated && !damaged) continue; // "the PCL is intact": nothing to mark
      seen.add(id);
      out.push({ id, kind: damaged ? "damaged" : "noted", phrase: m[0] });
    }
  }
  return out;
}
