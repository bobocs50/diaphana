import { useEffect, useRef } from "react";
import styles from "./Report.module.css";

/** The board the line runs to marks itself with this attribute (SlideDeck.tsx). */
export const BOARD_ATTR = "data-slide-board";
/** How far inside the board's top and bottom edge the line may land, so it never meets a rounded corner. */
const INSET = 44;
/** Closer than this the board is on top of the structure and a line would only be a stub. */
const MIN_REACH = 24;

// The join between the glowing structure and its slide: one hairline from the structure to the board's
// edge. It hangs on a body anchor, which the scene moves every frame, so it measures itself every frame
// too and only touches the DOM when something changed.
export function SlidePointer({ kind }: { kind: "damaged" | "important" | "noted" }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0, last = "";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const el = ref.current, board = document.querySelector<HTMLElement>(`[${BOARD_ATTR}]`);
      if (!el?.parentElement) return;
      // The anchor, not the line: the line's own box turns with it.
      const from = el.parentElement.getBoundingClientRect();
      const to = board?.getBoundingClientRect();
      const dx = to ? to.left - from.left : 0;
      const dy = to ? Math.min(Math.max(from.top, to.top + INSET), to.bottom - INSET) - from.top : 0;
      const shown = dx > MIN_REACH;
      const next = shown ? `${Math.hypot(dx, dy).toFixed(1)}|${Math.atan2(dy, dx).toFixed(4)}` : "";
      if (next === last) return;
      last = next;
      el.style.opacity = shown ? "1" : "0";
      if (!shown) return;
      const [length, angle] = next.split("|");
      el.style.width = `${length}px`;
      el.style.transform = `rotate(${angle}rad)`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <span ref={ref} className={styles.pointer} data-kind={kind} aria-hidden="true" />;
}
