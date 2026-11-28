import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { sanitizeSvg } from "../live/svg";
import { partsForStroke, type Box, type Point, type SketchMark, type Stroke } from "./sketch";
import styles from "./SketchBoard.module.css";

export type SketchBoardProps = {
  /** The knee drawing, as SVG text with its parts named in data-part. */
  svg: string;
  /** The drawing shows a right knee; a left knee is the same drawing mirrored. */
  mirrored: boolean;
  marks: readonly SketchMark[];
  strokes: readonly Stroke[];
  label: string;
  onStroke: (points: Point[], parts: string[]) => void;
  /** A pen is on the drawing: the step must not move on underneath it. */
  onDrawing: (drawing: boolean) => void;
};

const INK = /^(none|#0{3}(0{3})?|black|transparent)$/i;

/**
 * Which colour of a shape carries its part: the drawing fills areas but draws ligaments as wide coloured
 * strokes over a black one, and black outlines must stay black so the shape still reads.
 */
function paintChannel(el: Element): "fill" | "stroke" | null {
  const fill = (el.getAttribute("fill") ?? "").trim();
  const stroke = (el.getAttribute("stroke") ?? "").trim();
  if (fill && !INK.test(fill)) return "fill";
  if (stroke && !INK.test(stroke)) return "stroke";
  return null;
}

/**
 * Mirrors the drawing left to right: the shapes by one transform, the labels by hand, so their text still
 * reads forwards and stays on the side of the part it names.
 */
function mirror(svg: SVGSVGElement, box: number[]) {
  const axis = 2 * box[0] + box[2];
  const flip = (el: Element, attr: string) => {
    const v = el.getAttribute(attr);
    if (v !== null) el.setAttribute(attr, String(axis - Number(v)));
  };
  const shapes = document.createElementNS("http://www.w3.org/2000/svg", "g");
  shapes.setAttribute("transform", `matrix(-1 0 0 1 ${axis} 0)`);
  for (const el of Array.from(svg.children)) {
    if (el.matches("title, desc, defs, style, [data-role='background'], [data-labels]")) continue;
    shapes.appendChild(el);
  }
  svg.insertBefore(shapes, svg.querySelector("[data-labels]"));
  svg.querySelectorAll("[data-labels] line").forEach((el) => ["x1", "x2"].forEach((a) => flip(el, a)));
  svg.querySelectorAll("[data-labels] circle").forEach((el) => flip(el, "cx"));
  svg.querySelectorAll("[data-labels] text").forEach((el) => {
    flip(el, "x");
    el.setAttribute("text-anchor", el.getAttribute("text-anchor") === "end" ? "start" : "end");
  });
}

const pathOf = (pts: readonly Point[]) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");

// The knee drawing the doctor marks with a pen while talking: a tap marks the part under it (again takes it
// back), a loop marks what it goes round, a line marks what it crosses. The ink stays like ink on paper.
export function SketchBoard({ svg, mirrored, marks, strokes, label, onStroke, onDrawing }: SketchBoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const ink = useRef<SVGSVGElement>(null);
  // The drawing's own units, read from its root tag; the ink layer uses the same ones.
  const box = useMemo(() => {
    const vb = (/<svg\b[^>]*\bviewBox="([^"]+)"/i.exec(svg)?.[1] ?? "").split(/[\s,]+/).map(Number);
    return vb.length === 4 && vb.every(Number.isFinite) ? vb : null;
  }, [svg]);
  const [live, setLive] = useState<Point[] | null>(null);

  useLayoutEffect(() => {
    const el = host.current;
    const node = sanitizeSvg(svg);
    if (!el || !node || !box) return;
    if (mirrored) mirror(node, box);
    node.setAttribute("aria-hidden", "true");
    node.querySelectorAll("[data-part] *").forEach((shape) => {
      const paint = paintChannel(shape);
      if (paint) shape.setAttribute("data-paint", paint);
    });
    el.replaceChildren(node);
  }, [svg, mirrored, box]);

  useEffect(() => {
    const marked = new Set(marks.map((m) => m.part));
    host.current?.querySelectorAll("[data-part]").forEach((g) => {
      if (marked.has(g.getAttribute("data-part") ?? "")) g.setAttribute("data-mark", "damaged");
      else g.removeAttribute("data-mark");
    });
  }, [marks, box, mirrored]);

  // Pointer positions in the drawing's own units, so the ink scales with it.
  const toDrawing = (x: number, y: number): Point | null => {
    const m = ink.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(x, y).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const toScreen = (p: Point): Point | null => {
    const m = ink.current?.getScreenCTM();
    if (!m) return null;
    const s = new DOMPoint(p.x, p.y).matrixTransform(m);
    return { x: s.x, y: s.y };
  };
  // A part is found by what lies under the pen, labels included: a tap on "Tibia" means the tibia.
  const partAt = (p: Point): string | null => {
    const s = toScreen(p);
    if (!s) return null;
    for (const el of document.elementsFromPoint(s.x, s.y)) {
      if (!host.current?.contains(el)) continue;
      const g = el.closest("[data-part], [data-label]");
      const name = g?.getAttribute("data-part") ?? g?.getAttribute("data-label");
      if (name) return name;
    }
    return null;
  };
  // Each part's extent in drawing units, joined over its pieces (the femur comes in two).
  const boxes = (): Record<string, Box> => {
    const out: Record<string, Box> = {};
    host.current?.querySelectorAll("[data-part]").forEach((g) => {
      const name = g.getAttribute("data-part")!;
      const r = g.getBoundingClientRect();
      const a = toDrawing(r.left, r.top), b = toDrawing(r.right, r.bottom);
      if (!a || !b) return;
      const had = out[name];
      const x0 = Math.min(a.x, had?.x ?? Infinity), y0 = Math.min(a.y, had?.y ?? Infinity);
      const x1 = Math.max(b.x, had ? had.x + had.w : -Infinity), y1 = Math.max(b.y, had ? had.y + had.h : -Infinity);
      out[name] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    });
    return out;
  };

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const p = toDrawing(e.clientX, e.clientY);
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setLive([p]);
    onDrawing(true);
  };
  const move = (e: PointerEvent) => {
    if (!live) return;
    const p = toDrawing(e.clientX, e.clientY);
    const prev = live[live.length - 1];
    if (p && Math.hypot(p.x - prev.x, p.y - prev.y) > 1.5) setLive([...live, p]);
  };
  const up = () => {
    if (!live) return;
    onStroke(live, partsForStroke(live, partAt, boxes()));
    setLive(null);
    onDrawing(false);
  };

  return (
    <div className={styles.board} role="img" aria-label={label}>
      <div ref={host} className={styles.drawing} />
      <svg
        ref={ink}
        className={styles.ink}
        viewBox={box?.join(" ") ?? "0 0 1 1"}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        aria-hidden="true"
      >
        {strokes.map((s, i) => <path key={i} d={pathOf(s.points)} />)}
        {live && <path d={pathOf(live)} />}
      </svg>
    </div>
  );
}
