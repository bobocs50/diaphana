import { FLOW } from "./svg";
import type { MarkKind } from "./types";

const FILL: Record<MarkKind, string> = { damaged: "var(--mark-damaged)", important: "var(--mark-important)" };

// Ported from prototype/index.html paintF13: recolour filled shapes of a marked part, keep outlines and
// black ink as F13 drew them, and colour the part's own label. Inline style wins over the fill attribute,
// so clearing the style restores F13's colour without stashing it.
export function paintBoard(
  svg: SVGSVGElement,
  marks: Map<string, MarkKind>,
  selected: string | null,
  suggested: string[],
): void {
  svg.querySelectorAll<SVGElement>("[data-part]").forEach((g) => {
    const id = g.getAttribute("data-part") ?? "";
    if (id === FLOW) return;
    const kind = marks.get(id);
    for (const el of [g, ...Array.from(g.querySelectorAll<SVGElement>("*"))]) {
      const f0 = (el.getAttribute("fill") ?? "").toLowerCase();
      const ink = !f0 || f0 === "none" || f0 === "#000000" || f0 === "#000" || f0 === "black";
      el.style.fill = kind && !ink ? FILL[kind] : "";
    }
    g.classList.toggle("is-damaged", kind === "damaged");
    g.classList.toggle("is-important", kind === "important");
    g.classList.toggle("is-selected", id === selected);
    g.classList.toggle("is-suggested", !kind && suggested.includes(id));
  });
  svg.querySelectorAll<SVGElement>("[data-label]").forEach((g) => {
    const kind = marks.get(g.getAttribute("data-label") ?? "");
    g.querySelectorAll<SVGElement>("text").forEach((t) => {
      t.style.fill = kind ? FILL[kind] : "";
      t.style.fontWeight = kind ? "500" : "";
    });
  });
}
