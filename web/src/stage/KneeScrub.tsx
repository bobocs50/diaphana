import { useEffect, useRef, useState } from "react";
import { SCRUB_SECONDS } from "./liveAnimation";
import styles from "./Stage.module.css";

export type KneeScrubProps = {
  /** Where the knee is held, 0 to 1, or null when it is free. */
  t: number | null;
  onT: (t: number | null) => void;
};

// The slider under the knee (captain, 2026-11-28): it moves slowly through the movement, so the doctor can
// stop exactly where the shin starts to slide, and play it through. Nothing is written on it.
export function KneeScrub({ t, onT }: KneeScrubProps) {
  const [playing, setPlaying] = useState(false);
  const at = useRef(t ?? 0);
  useEffect(() => {
    at.current = t ?? 0;
  }, [t]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      const next = Math.min(1, at.current + (now - last) / 1000 / SCRUB_SECONDS);
      last = now;
      at.current = next;
      onT(next);
      if (next >= 1) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, onT]);
  return (
    <div className={styles.scrub}>
      <button
        type="button"
        className={styles.scrubPlay}
        aria-label={playing ? "Pause the movement" : "Play the movement slowly"}
        onClick={() => {
          if (!playing && (t === null || t >= 1)) {
            at.current = 0;
            onT(0);
          }
          setPlaying((p) => !p);
        }}
      >
        {playing
          ? <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="1.5" width="2.6" height="9" rx=".6" /><rect x="7.4" y="1.5" width="2.6" height="9" rx=".6" /></svg>
          : <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.6v8.8a.6.6 0 0 0 .9.5l7-4.4a.6.6 0 0 0 0-1L3.9 1.1a.6.6 0 0 0-.9.5z" /></svg>}
      </button>
      <input
        type="range"
        className={styles.scrubRange}
        min={0}
        max={1}
        step={0.001}
        value={t ?? 0}
        aria-label="Move through the movement"
        onChange={(e) => {
          setPlaying(false);
          onT(Number(e.currentTarget.value));
        }}
      />
    </div>
  );
}
