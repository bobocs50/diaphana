// F13 SVG handling for the patient boards. The SVG comes from a vendor, so it is sanitised before it
// touches the page (D-006). Parts are read from the SVG itself: every group carries `data-part`, and
// the label text is F13's own words, so no anatomy name is made up here.

export type Part = { id: string; label: string };

// Groups F13 draws that are not structures a patient can tap.
const NOT_A_PART = new Set(["flow"]);

const DROP = "script,foreignObject,iframe,object,embed,audio,video,image,use,a,animate,set";

export function sanitiseSvg(text: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return null;
  svg.querySelectorAll(DROP).forEach((n) => n.remove());
  for (const el of [svg, ...Array.from(svg.querySelectorAll("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.replace(/\s+/g, "").toLowerCase();
      if (name.startsWith("on") || (name === "style" && /url\(|expression/.test(value))) el.removeAttribute(attr.name);
      else if ((name === "href" || name === "xlink:href") && !value.startsWith("#")) el.removeAttribute(attr.name);
    }
  }
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  return document.importNode(svg, true) as unknown as SVGSVGElement;
}

// Label text from F13's `data-label` groups; a part without one falls back to its id in words.
export function readParts(svg: Element): Part[] {
  const labels = new Map<string, string>();
  svg.querySelectorAll("g[data-label]").forEach((g) => {
    const id = g.getAttribute("data-label") || "";
    const text = Array.from(g.querySelectorAll("text")).map((t) => t.textContent?.trim() || "").filter(Boolean).join(" ");
    if (id && text && !labels.has(id)) labels.set(id, text);
  });
  const seen = new Set<string>();
  const parts: Part[] = [];
  svg.querySelectorAll("g[data-part]").forEach((g) => {
    const id = g.getAttribute("data-part") || "";
    if (!id || NOT_A_PART.has(id) || seen.has(id)) return;
    seen.add(id);
    parts.push({ id, label: labels.get(id) || idToWords(id) });
  });
  return parts;
}

export function idToWords(id: string): string {
  const s = id.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function partsOf(text: string): Part[] {
  const svg = sanitiseSvg(text);
  return svg ? readParts(svg) : [];
}
