import { useEffect, useRef, useState } from "react";
import styles from "./Stage.module.css";

export type KneeScrubProps = {
  /** Where the knee is held, 0 to 1, or null when it is free. */
  t: number | null;
  onT: (t: number) => void;
  /** Seconds the whole timeline takes when played. */
  seconds: number;
  /** Starts playing as soon as it is there: a part of the live visit plays when it opens (D-040). */
  autoPlay?: boolean;
  /** Which walk-through this is: a new one is a new slider, from its start. */
  run?: number;
  /** Seconds an `autoPlay` waits before it starts: the camera arrives first. */
  wait?: number;
  /** Number of equal beats on the timeline: draws quiet step ticks when greater than one (D-040). */
  steps?: number;
  /** Shows where the slider stands as one plain number, 0 to 100, at the track's end (captain, 2026-11-29). */
  readout?: boolean;
  /** Where playing stops and waits for the doctor's word, 0 to 1 (D-045); left out, the part plays through. */
  holdAt?: number;
  /** Counts the moves made from outside, by a word or a key: each one sets the slider playing again (D-045). */
  go?: number;
  /** The play sign pressed while the slider waits at `holdAt`: the hand's way on to the next step (D-045). */
  onNext?: () => void;
};

// The slider under the knee (captain, 2026-11-28): the timeline of the part that is up, the problem or the
// treatment. Dragged, it moves slowly through its steps and the movements in them, so the doctor can stop
// exactly where the shin starts to slide; played, it runs the part through. Nothing is written on it.
export function KneeScrub({ t, onT, seconds, autoPlay = false, wait = 0, steps, readout = false, holdAt, go, onNext }: KneeScrubProps) {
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
  const stop = useRef(holdAt ?? 1);
  useEffect(() => {
    at.current = t ?? 0;
    tell.current = onT;
    stop.current = holdAt ?? 1;
  });
  // A step called up from outside plays at once, also when the slider was waiting or had been paused by hand.
  const went = useRef(go);
  useEffect(() => {
    if (go === went.current) return;
    went.current = go;
    setPlaying(true);
  }, [go]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0, last = performance.now();
    const tick = (now: number) => {
      // Never back: a slider already past the stop (it was let go there) stays where it is.
      const next = Math.max(at.current, Math.min(stop.current, at.current + (now - last) / 1000 / seconds));
      last = now;
      at.current = next;
      tell.current(next);
      if (next >= stop.current) setPlaying(false);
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
          // Waiting at a step's end, the sign moves on as the doctor's word would: a missed word never stalls the visit.
          if (!playing && onNext && holdAt !== undefined && holdAt < 1 && (t ?? 0) >= holdAt - 1e-6) return onNext();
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
