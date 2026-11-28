// Words of a lumbar spine MRI report -> the vertebrae and discs of the whole-body model to mark
// (frontend/public/anatomy/body.manifest.json). Plain rules, no model, like web/src/body3d/findings.js for the knee (D-022).
// Each finding returns { id, kind, phrase, label }: kind is "damaged" (herniation, fracture, stenosis...) or "noted" (bulging, narrowing).

const ORD = { 1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth" };
// BodyParts3D names a disc after the vertebra above it: the L4-L5 disc is "of fourth lumbar vertebra".
const discId = (upper) => `intervertebral_disk_of_${ORD[upper]}_lumbar_vertebra`;
const vertebraId = (n) => `${ORD[n]}_lumbar_vertebra`;

const DISC = /\bL\s?([1-5])\s?[-\/–]\s?(?:L\s?([2-5])|(S\s?1))\b|\bL\s?([1-4])\s?[-\/–]\s?([2-5])\b/gi; // L4-L5, L4/5, L5-S1, L4-5
const VERTEBRA = /\b(L\s?[1-5]|S\s?1|sacrum)\b/gi;
const DAMAGE = /\b(herniat\w*|protrusion|extrusion|sequestr\w*|prolapse\w*|bulg\w*|narrow\w*|degenerat\w*|desiccat\w*|dehydrat\w*|modic|stenosis|spondylolisthesis|listhesis|fracture[d]?|compress\w*|tear|fissure|edema|oedema|lesion)\b/i;
// Graded changes that are worth pointing at but are not the main problem on their own.
const MILD = /^(bulg\w*|narrow\w*|degenerat\w*|desiccat\w*|dehydrat\w*|modic)$/i;
const NEGATION = /\b(no|without|normal|unremarkable|preserved|negative for)\b/i;
const CLAUSES = /[.;\n]|,\s*(?:and|but|while)\s+|\bbut\b/i;

export function spineFindings(text, knownIds) {
  const out = [], seen = new Set();
  const add = (id, label, kind, phrase) => {
    if (seen.has(id) || (knownIds && !knownIds.has(id))) return;
    seen.add(id); out.push({ id, kind, phrase, label });
  };
  for (const clause of String(text).split(CLAUSES)) {
    if (!clause || !clause.trim()) continue;
    const dm = DAMAGE.exec(clause), ng = NEGATION.exec(clause), damaged = Boolean(dm);
    // "L3-L4 is normal" and "no herniation at L4-L5" mark nothing; "herniation without stenosis" still does
    if (ng && (!dm || ng.index < dm.index)) continue;
    const words = clause.match(new RegExp(DAMAGE.source, "gi")) || [];
    const kind = words.some((w) => !MILD.test(w)) ? "damaged" : "noted"; // a bulge alone is noted; a herniation is the damage
    const taken = [];
    for (const m of clause.matchAll(DISC)) {
      const upper = Number(m[1] || m[4]), lower = m[3] ? 6 : Number(m[2] || m[5]);
      taken.push([m.index, m.index + m[0].length]);
      if (lower !== upper + 1) continue; // "L2-L5" is a range of levels, not one disc
      add(discId(upper), `${upper === 5 ? "L5-S1" : `L${upper}-L${lower}`} disc`, kind, m[0]);
    }
    for (const m of clause.matchAll(VERTEBRA)) {
      if (taken.some(([a, b]) => m.index < b && a < m.index + m[0].length)) continue; // the "L4" inside "L4-L5" is the disc
      const w = m[0].replace(/\s/g, "").toLowerCase();
      if (w[0] === "l") add(vertebraId(Number(w[1])), `L${w[1]} vertebra`, kind, m[0]);
      else add("sacrum", "Sacrum", kind, m[0]);
    }
  }
  return out;
}

// The structures that make up the lumbar region, top to bottom, for a viewer that isolates it.
export const LUMBAR_IDS = [1, 2, 3, 4, 5].flatMap((n) => [vertebraId(n), discId(n)]).concat("sacrum");
