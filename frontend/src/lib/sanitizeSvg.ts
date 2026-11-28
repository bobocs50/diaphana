import createDOMPurify from "dompurify";

// A private instance so these hooks never leak into any other sanitising.
const purify = createDOMPurify(window);

const URL_ATTRS = ["href", "xlink:href", "src"];
// url(#local) is how gradients and clip paths work; anything else would fetch.
const EXTERNAL_URL = /url\(\s*['"]?(?!#)/i;

purify.addHook("afterSanitizeAttributes", (node) => {
  if (!(node instanceof Element)) return;
  for (const name of URL_ATTRS) {
    const v = node.getAttribute(name);
    if (v !== null && !v.trim().startsWith("#")) node.removeAttribute(name);
  }
  for (const attr of Array.from(node.attributes)) {
    if (EXTERNAL_URL.test(attr.value)) node.removeAttribute(attr.name);
  }
});

export interface CleanSvg {
  markup: string;
  // [width, height] from the viewBox, used for the card's aspect ratio.
  size: [number, number];
}

const REF_ATTRS = ["href", "xlink:href", "aria-labelledby", "aria-describedby"];

// SVGs come from a vendor and are untrusted. Inlining them keeps them crisp, but
// inline SVG shares the page's id space and global CSS, so ids get a per-picture
// prefix and <style> is dropped.
export function sanitizeSvg(raw: string, idPrefix: string): CleanSvg | null {
  const frag = purify.sanitize(raw, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "foreignObject", "style", "image", "a", "iframe", "animate", "set"],
    RETURN_DOM_FRAGMENT: true,
  }) as DocumentFragment;
  const svg = frag.querySelector("svg");
  if (!svg) return null;

  const ids = new Map<string, string>();
  svg.querySelectorAll("[id]").forEach((el) => {
    const next = `${idPrefix}-${el.id}`;
    ids.set(el.id, next);
    el.id = next;
  });
  if (ids.size) {
    svg.querySelectorAll("*").forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        let v = attr.value;
        if (v.includes("url(#")) v = v.replace(/url\(#([^)\s'"]+)\)/g, (m, id) => (ids.has(id) ? `url(#${ids.get(id)})` : m));
        if (REF_ATTRS.includes(attr.name)) {
          v = v
            .split(/\s+/)
            .map((tok) => (tok.startsWith("#") ? `#${ids.get(tok.slice(1)) ?? tok.slice(1)}` : ids.get(tok) ?? tok))
            .join(" ");
        }
        if (v !== attr.value) el.setAttribute(attr.name, v);
      }
    });
  }

  let vb = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) {
    const w = parseFloat(svg.getAttribute("width") ?? "");
    const h = parseFloat(svg.getAttribute("height") ?? "");
    vb = w > 0 && h > 0 ? [0, 0, w, h] : [0, 0, 400, 300];
    svg.setAttribute("viewBox", vb.join(" "));
  }
  // The box sets the size; fixed width/height would stop it scaling.
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  return { markup: svg.outerHTML, size: [vb[2], vb[3]] };
}
