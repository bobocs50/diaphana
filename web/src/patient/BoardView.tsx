import { useEffect, useMemo, useRef } from "react";
import { KID_LABELS, plainName, type Level } from "./sample";
import { sanitiseSvg, type Part } from "./svg";
import styles from "./BoardView.module.css";

// Mark colours are attributes, not CSS, because F13 paints every shape with its own fill (docs/DESIGN.md 4).
const DAMAGED = "#e23d2d";
const INK = "#000000";

type Props = {
  svg: string;
  parts: Part[];
  level: Level;
  marked: readonly string[];
  selected: string | null;
  // Only the doctor's drawing has the prototype's short list of child labels (sample.ts KID_LABELS).
  trimForKid: boolean;
  onTap: (partId: string) => void;
};

// The same drawing at every level: the age slider swaps label words and type size, never the part ids
// (docs/ARCHITECTURE.md 2.1).
export function BoardView({ svg, parts, level, marked, selected, trimForKid, onTap }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const node = useMemo(() => sanitiseSvg(svg), [svg]);
  const tapRef = useRef(onTap);
  useEffect(() => {
    tapRef.current = onTap;
  }, [onTap]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.replaceChildren(...(node ? [node] : []));
  }, [node]);

  useEffect(() => {
    if (!node) return;
    const isMarked = new Set(marked);
    const labelOf = new Map(parts.map((p) => [p.id, p.label]));
    const kidFilter = trimForKid && level === "kid" && parts.some((p) => KID_LABELS.has(p.id));
    node.querySelectorAll<SVGGElement>("g[data-part]").forEach((g) => {
      const id = g.getAttribute("data-part") || "";
      const on = isMarked.has(id);
      g.classList.toggle(styles.marked, on);
      g.classList.toggle(styles.selected, id === selected);
      g.querySelectorAll("*").forEach((el) => {
        let f0 = el.getAttribute("data-fill0");
        if (f0 === null) {
          f0 = el.getAttribute("fill") || "";
          el.setAttribute("data-fill0", f0);
        }
        if (f0 && f0 !== "none" && f0.toLowerCase() !== INK) el.setAttribute("fill", on ? DAMAGED : f0);
      });
    });
    node.querySelectorAll<SVGGElement>("g[data-label]").forEach((g) => {
      const id = g.getAttribute("data-label") || "";
      const on = isMarked.has(id);
      const texts = Array.from(g.querySelectorAll("text"));
      // A label without a leader line sits inside its shape, where red text would vanish on the red fill.
      const outside = g.querySelector("[data-role=\"leader\"]") !== null;
      texts.forEach((t) => {
        if (t.getAttribute("data-text0") === null) t.setAttribute("data-text0", t.textContent || "");
        // A two-line F13 label is left in F13's words; only one-liners can be swapped safely.
        if (texts.length === 1) t.textContent = plainName(id, level, t.getAttribute("data-text0") || labelOf.get(id) || "");
        t.setAttribute("fill", on && outside ? DAMAGED : INK);
        t.setAttribute("font-weight", on ? "700" : "400");
      });
      g.classList.toggle(styles.hidden, kidFilter && !on && !KID_LABELS.has(id));
      g.classList.toggle(styles.selected, id === selected);
    });
  }, [node, parts, level, marked, selected, trimForKid]);

  if (!node) return <p className={styles.empty}>This drawing could not be shown.</p>;

  return (
    <div
      ref={hostRef}
      className={styles.board}
      data-level={level}
      onClick={(e) => {
        const g = (e.target as Element).closest("g[data-part], g[data-label]");
        const id = g?.getAttribute("data-part") || g?.getAttribute("data-label");
        if (id && id !== "flow") tapRef.current(id);
      }}
    />
  );
}
