import type { Part, Point } from "./types";

// F13 tags arrows and flow lines as "flow"; they are not anatomy, so they are never tappable (prototype paintF13).
export const FLOW = "flow";

const ACTIVE = "script,foreignObject,iframe,object,embed,audio,video,handler,listener";

// The SVG comes from a model, so it is treated as untrusted markup before it touches the page (D-006).
export function sanitizeSvg(text: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  if (doc.querySelector("parsererror")) return null;
  const svg = doc.documentElement;
  if (svg.nodeName.toLowerCase() !== "svg") return null;
  svg.querySelectorAll(ACTIVE).forEach((n) => n.remove());
  // An animation can rewrite href to javascript: after the attribute pass below has run.
  svg.querySelectorAll("animate,set,animateMotion,animateTransform").forEach((n) => {
    if (/href/i.test(n.getAttribute("attributeName") ?? "")) n.remove();
  });
  for (const el of [svg, ...Array.from(svg.querySelectorAll("*"))]) {
    for (const a of Array.from(el.attributes)) {
      const name = a.name.toLowerCase();
      const value = a.value.trim().toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(a.name);
      else if ((name === "href" || name.endsWith(":href")) && !value.startsWith("#")) el.removeAttribute(a.name);
      else if (name === "style" && /url\s*\(|expression|javascript:/.test(value)) el.removeAttribute(a.name);
    }
  }
  svg.querySelectorAll("style").forEach((s) => {
    if (/@import|url\s*\(/i.test(s.textContent ?? "")) s.remove();
  });
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  return document.importNode(svg, true) as unknown as SVGSVGElement;
}

export function humanise(id: string): string {
  const s = id.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Parts are read from the SVG itself, every group carries data-part (docs/ARCHITECTURE.md 2.5).
export function listParts(svg: SVGSVGElement): Part[] {
  const labels = new Map<string, string>();
  svg.querySelectorAll("[data-label]").forEach((g) => {
    const id = g.getAttribute("data-label") ?? "";
    const text = Array.from(g.querySelectorAll("text"))
      .map((t) => t.textContent?.trim() ?? "")
      .filter(Boolean)
      .join(" ");
    if (id && text && !labels.has(id)) labels.set(id, text);
  });
  const seen = new Set<string>();
  const parts: Part[] = [];
  svg.querySelectorAll("[data-part]").forEach((g) => {
    const id = g.getAttribute("data-part") ?? "";
    if (!id || id === FLOW || seen.has(id)) return;
    seen.add(id);
    parts.push({ id, label: labels.get(id) ?? humanise(id) });
  });
  return parts;
}

// The part a tap landed on: a shape inside a data-part group, or the label F13 drew for it.
export function partAt(target: EventTarget | null): string | null {
  const el = target instanceof Element ? target.closest("[data-part],[data-label]") : null;
  if (!el) return null;
  const id = el.getAttribute("data-part") ?? el.getAttribute("data-label");
  return id && id !== FLOW ? id : null;
}

export function toSvgPoint(svg: SVGSVGElement, clientX: number, clientY: number): Point | null {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return [p.x, p.y];
}

export function viewBoxSize(svg: SVGSVGElement): number {
  const vb = svg.viewBox.baseVal;
  return vb && vb.width ? Math.max(vb.width, vb.height) : 600;
}

function inside([x, y]: Point, poly: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// A drawn circle marks every part whose centre it encloses, so the 3D body can light the same structures.
export function partsInRing(svg: SVGSVGElement, ring: Point[]): string[] {
  const boxes = new Map<string, { x0: number; y0: number; x1: number; y1: number }>();
  svg.querySelectorAll<SVGGraphicsElement>("[data-part]").forEach((g) => {
    const id = g.getAttribute("data-part") ?? "";
    if (!id || id === FLOW || typeof g.getBBox !== "function") return;
    let b: DOMRect;
    try {
      b = g.getBBox();
    } catch {
      return;
    }
    if (!b.width && !b.height) return;
    const prev = boxes.get(id);
    boxes.set(id, prev
      ? { x0: Math.min(prev.x0, b.x), y0: Math.min(prev.y0, b.y), x1: Math.max(prev.x1, b.x + b.width), y1: Math.max(prev.y1, b.y + b.height) }
      : { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height });
  });
  const hits: string[] = [];
  boxes.forEach((b, id) => {
    if (inside([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], ring)) hits.push(id);
  });
  return hits;
}
