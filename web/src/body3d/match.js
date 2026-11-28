// Match the part names of an F13 drawing to the groups of a 3D organ pack (D-010, step 4).
// F13 names its parts after the words of the request ("left-atrium", "bicuspid-valve").
// A pack group holds meshes with anatomy names ("Wall of left atrium"). No network, no model: plain word overlap,
// with a short list of synonyms for words that mean the same structure.

const SYNONYMS = {
  bicuspid: "mitral",
  myocardium: "ventricle wall",
  "heart-muscle": "ventricle wall",
  septum: "ventricle wall",
  "anterior-descending": "anterior interventricular left coronary",
  lad: "anterior interventricular left coronary",
};
const STOP = new Set(["of", "the", "a", "and", "to", "set", "branch", "branches", "trunk", "first", "second", "third"]);

function words(name) {
  let s = String(name).toLowerCase();
  for (const [from, to] of Object.entries(SYNONYMS)) s = s.replace(new RegExp(`\\b${from}\\b`, "g"), to);
  return s.replace(/[^a-z]+/g, " ").trim().split(" ").filter((w) => w && !STOP.has(w)).map((w) => w.replace(/(ies|es|s)$/, (m) => (m === "ies" ? "y" : "")));
}

// pack: { groups: [{ id, meshes: [{ name }] }] }  ->  index used by matchPart
export function buildIndex(pack) {
  return pack.groups.map((g) => ({ id: g.id, names: g.meshes.map((m) => new Set(words(m.name))) }));
}

// Returns { id, score } for the best group, or null when nothing shares enough words.
// score is the share of the F13 name's words found in one mesh name of the group (1 = all of them).
export function matchPart(index, f13Name) {
  const want = words(f13Name);
  if (!want.length) return null;
  let best = null;
  for (const g of index) {
    let top = 0, extra = Infinity;
    for (const have of g.names) {
      const hit = want.filter((w) => have.has(w)).length / want.length;
      const more = have.size - want.length; // prefer the mesh name with the fewest other words
      if (hit > top || (hit === top && more < extra)) { top = hit; extra = more; }
    }
    if (top > 0 && (!best || top > best.score || (top === best.score && extra < best.extra))) best = { id: g.id, score: top, extra };
  }
  return best && best.score >= 0.99 ? { id: best.id, score: best.score } : null;
}

// names: ["left-atrium", "clot", …]  ->  { "left-atrium": "la", "clot": null }
export function matchAll(index, names) {
  const out = {};
  for (const n of names) { const m = matchPart(index, n); out[n] = m ? m.id : null; }
  return out;
}
