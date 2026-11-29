import { useEffect, useRef, useState } from "react";
import styles from "./Stage.module.css";

export type KneeScrubProps = {
  /** Where the knee is held, 0 to 1, or null when it is free. */
  t: number | null;
  onT: (t: number) => void;
  /** Seconds the whole timeline takes when played. */
  seconds: number;
  /** Starts playing as soon as it is there: both problem and treatment play when their part opens (D-040). */
  autoPlay?: boolean;
  /** Which walk-through this is: a new one is a new slider, from its start. */
  run?: number;
  /** Seconds an `autoPlay` waits before it starts: the camera arrives first. */
  wait?: number;
  /** Number of equal beats on the timeline: draws quiet step ticks when greater than one (D-040). */
  steps?: number;
  /** Shows where the slider stands as one plain number, 0 to 100, at the track's end (captain, 2026-11-29). */
  readout?: boolean;
};

// The slider under the knee (captain, 2026-11-28): the timeline of the part that is up, the problem or the
// treatment. Dragged, it moves slowly through its steps and the movements in them, so the doctor can stop
// exactly where the shin starts to slide; played, it runs the part through. Nothing is written on it.
export function KneeScrub({ t, onT, seconds, autoPlay = false, wait = 0, steps, readout = false }: KneeScrubProps) {
  const [playing, setPlaying] = useState(autoPlay && wait <= 0);
  // Only what was asked for when the slider came up is waited for: a hand on it before then is the last word.
  const touched = useRef(false);
  useEffect(() => {
    if (!autoPlay || wait <= 0) return;
    const id = window.setTimeout(() => { if (!touched.current) setPlaying(true); }, wait * 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the slider comes up
  }, []);
  const at = useRef(t ?? 0);
  const tell = useRef(onT);
  useEffect(() => {
    at.current = t ?? 0;
    tell.current = onT;
  });
  useEffect(() => {
    if (!playing) return;
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      const next = Math.min(1, at.current + (now - last) / 1000 / seconds);
      last = now;
      at.current = next;
      tell.current(next);
      if (next >= 1) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, seconds]);
  return (
    <div className={styles.scrub}>
      <button
        type="button"
        className={styles.scrubPlay}
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => {
          touched.current = true;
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
      <div className={styles.scrubTrack}>
        <input
          type="range"
          className={styles.scrubRange}
          min={0}
          max={1}
          step={0.001}
          value={t ?? 0}
          aria-label="Move through the animation"
          onChange={(e) => {
            touched.current = true;
            setPlaying(false);
            onT(Number(e.currentTarget.value));
          }}
        />
        {steps && steps > 1 && (
          <div className={styles.scrubTicks} aria-hidden="true">
            {Array.from({ length: steps - 1 }, (_, i) => (
              <span key={i} className={styles.scrubTick} style={{ left: `${((i + 1) / steps) * 100}%` }} />
            ))}
          </div>
        )}
      </div>
      {readout && <span className={styles.scrubValue} aria-hidden="true">{Math.round((t ?? 0) * 100)}</span>}
    </div>
  );
}
