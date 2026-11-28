import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { paintBoard } from "./paint";
import { listParts, partAt, partsInRing, sanitizeSvg, toSvgPoint, viewBoxSize } from "./svg";
import type { Mark, MarkKind, Part, Pin, Point, Ring } from "./types";
import styles from "./Board.module.css";

export type Tool = MarkKind | "circle" | "pin";

type Props = {
  svgText: string | null;
  tool: Tool;
  marks: Record<string, Mark>;
  rings: Ring[];
  pins: Pin[];
  selected: string | null;
  suggested: string[];
  locked: boolean;
  onParts: (parts: Part[]) => void;
  onTap: (partId: string, kind: MarkKind) => void;
  onSelect: (partId: string | null) => void;
  onRing: (points: Point[], partIds: string[]) => void;
  onPin: (x: number, y: number, partId: string | null) => void;
};

const SVG_NS = "http://www.w3.org/2000/svg";

// The F13 SVG is inserted as real DOM (R1): every data-part group stays a live, tappable element.
// Rings and pins render through a portal into a group appended to that same SVG, so they share its viewBox.
export function Board(props: Props) {
  const { svgText, tool, marks, rings, pins, selected, suggested, locked, onParts } = props;
  const host = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Point[] | null>(null);

  // Parsed once per drawing; the overlay group exists before it is attached, so the portal has a target on first render.
  const mounted = useMemo(() => {
    const svg = svgText ? sanitizeSvg(svgText) : null;
    if (!svg) return null;
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.classList.add(styles.drawing);
    Array.from(svg.children).forEach((c, i) => (c as SVGElement).style.setProperty("--n", String(Math.min(i, 120))));
    const overlay = document.createElementNS(SVG_NS, "g");
    overlay.setAttribute("data-overlay", "");
    svg.appendChild(overlay);
    return { svg, overlay };
  }, [svgText]);
  const broken = Boolean(svgText) && !mounted;

  useLayoutEffect(() => {
    const box = host.current;
    if (!box) return;
    box.replaceChildren(...(mounted ? [mounted.svg] : []));
    onParts(mounted ? listParts(mounted.svg) : []);
  }, [mounted, onParts]);

  const markKinds = useMemo(() => new Map(Object.values(marks).map((m) => [m.partId, m.kind])), [marks]);

  useEffect(() => {
    if (mounted) paintBoard(mounted.svg, markKinds, selected, suggested);
  }, [mounted, markKinds, selected, suggested]);

  const unit = mounted ? viewBoxSize(mounted.svg) / 220 : 3;

  function point(e: ReactPointerEvent): Point | null {
    return mounted ? toSvgPoint(mounted.svg, e.clientX, e.clientY) : null;
  }

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (!mounted || locked) return;
    if (tool === "circle") {
      const p = point(e);
      if (!p) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // A pen lifted mid-gesture has no pointer to capture; the ring still draws without it.
      }
      setDraft([p]);
    }
  }

  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (!draft) return;
    const p = point(e);
    if (!p) return;
    const [lx, ly] = draft[draft.length - 1];
    if (Math.hypot(p[0] - lx, p[1] - ly) > unit) setDraft([...draft, p]);
  }

  function up(e: ReactPointerEvent<HTMLDivElement>) {
    if (draft) {
      const ring = draft;
      setDraft(null);
      if (ring.length >= 6 && mounted) props.onRing(ring, partsInRing(mounted.svg, ring));
      return;
    }
    if (!mounted) return;
    const partId = partAt(e.target);
    if (locked || tool === "circle") {
      props.onSelect(partId);
      return;
    }
    if (tool === "pin") {
      const p = point(e);
      if (p) props.onPin(p[0], p[1], partId);
      return;
    }
    if (partId) props.onTap(partId, tool);
    else props.onSelect(null);
  }

  const path = (pts: Point[], close: boolean) =>
    pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ") + (close ? " Z" : "");

  return (
    <div className={styles.frame} data-tool={tool} data-locked={locked || undefined}>
      <div
        ref={host}
        className={styles.host}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => setDraft(null)}
      />
      {!svgText && <p className={styles.empty}>No drawing yet. Pick a sample case or draw one with F13.</p>}
      {broken && <p className={styles.empty}>F13 sent something that is not a readable SVG.</p>}
      {mounted &&
        createPortal(
          <>
            {rings.map((r) => (
              <path key={r.id} className={styles.ring} d={path(r.points, true)} strokeWidth={unit * 1.1} />
            ))}
            {draft && <path className={styles.ring} d={path(draft, false)} strokeWidth={unit * 1.1} />}
            {pins.map((p, i) => (
              <g key={p.id} className={styles.pin} transform={`translate(${p.x} ${p.y})`}>
                <circle r={unit * 4.2} />
                <text y={unit * 1.6} fontSize={unit * 4.6} textAnchor="middle">
                  {i + 1}
                </text>
                {p.text && (
                  <text className={styles.pinText} x={unit * 6} y={unit * 1.6} fontSize={unit * 4.4}>
                    {p.text}
                  </text>
                )}
              </g>
            ))}
          </>,
          mounted.overlay,
        )}
    </div>
  );
}
