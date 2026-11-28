import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { DataCard } from "../kit";
import type { MriCase } from "./mri";
import styles from "./Mri.module.css";

export type MriCardProps = { mri: MriCase };

// The patient's scan on the Profile phase: one slice large, the others as a strip under it. Dragging or
// hovering across the large slice scrubs through them; the arrow keys do the same. The card shows the
// pictures only: what the report names is shown on the body in 3D, and the scan's credit is in the README (R5).
export function MriCard({ mri }: MriCardProps) {
  const [at, setAt] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const count = mri.slices.length;
  const slice = mri.slices[Math.min(at, count - 1)];
  if (!slice) return null;

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    // A mouse scrubs on hover; touch and pen only while pressed, so the page can still scroll.
    if (e.pointerType !== "mouse" && e.buttons === 0) return;
    const box = frame.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const x = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 0.999);
    setAt(Math.floor(x * count));
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") setAt((i) => Math.min(i + 1, count - 1));
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") setAt((i) => Math.max(i - 1, 0));
    else return;
    e.preventDefault();
  };

  return (
    <DataCard className={styles.card} aria-label="MRI">
      <p className={styles.head}>
        <span>MRI</span>
        {mri.sample && <span className={styles.tag}>Sample</span>}
      </p>
      <div
        ref={frame}
        className={styles.frame}
        role="slider"
        tabIndex={0}
        aria-label="MRI slice"
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={at + 1}
        aria-valuetext={`Slice ${at + 1} of ${count}${slice.plane ? `, ${slice.plane}` : ""}`}
        onPointerMove={scrub}
        onPointerDown={scrub}
        onKeyDown={keys}
      >
        {mri.slices.map((s, i) => (
          <img key={s.src} src={s.src} alt="" draggable={false} className={styles.slice} data-shown={i === at} />
        ))}
        <span className={styles.plane}>{slice.plane || "slice"}</span>
        <span className={styles.count}>{at + 1} / {count}</span>
        <span className={styles.rail} aria-hidden="true">
          <i style={{ width: `${((at + 1) / count) * 100}%` }} />
        </span>
      </div>
      <div className={styles.strip}>
        {mri.slices.map((s, i) => (
          <button key={s.src} type="button" className={styles.thumb} aria-pressed={i === at} aria-label={`Slice ${i + 1}${s.plane ? `, ${s.plane}` : ""}`} onClick={() => setAt(i)}>
            <img src={s.src} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </DataCard>
  );
}
