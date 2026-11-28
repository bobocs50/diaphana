import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { Pill } from "../kit";
import { partOf } from "../body3d/atlas";
import { clock, type Bubble } from "./visit";
import styles from "./Transcript.module.css";

export type TranscriptProps = {
  bubbles: readonly Bubble[];
  /** Line id -> the knee structures the doctor marked on the drawing while saying it. */
  tags?: ReadonlyMap<number, string[]>;
  /** What stands in the column before the first sentence. */
  hint: string;
  seconds: number;
  listening: boolean;
  playing: boolean;
  micSupported: boolean;
  onListen: () => void;
  onStop: () => void;
  onSample: () => void;
};

/** How close to the end still counts as reading the newest line. */
const NEAR_END = 24;

// The live transcript: a narrow, quiet chat that runs downwards, newest sentence at the bottom, with the
// controls that start and stop it right under it.
export function Transcript({ bubbles, tags, hint, seconds, listening, playing, micSupported, onListen, onStop, onSample }: TranscriptProps) {
  const log = useRef<HTMLDivElement>(null);
  const lines = useRef<HTMLDivElement>(null);
  // Someone who scrolled up to reread is left there; the chat follows again once they are back at the end.
  const following = useRef(true);
  const [faded, setFaded] = useState(false);
  const reduce = useReducedMotion();
  const running = listening || playing;

  // A new line takes its place at once, and the lines above it glide up to make room instead of jumping:
  // they start where they were (pushed down by the new line's height) and ease to where they belong.
  useLayoutEffect(() => {
    const el = log.current, inner = lines.current;
    if (!el || !inner || !following.current) return;
    const before = el.scrollTop;
    el.scrollTop = el.scrollHeight;
    const last = inner.lastElementChild as HTMLElement | null;
    if (reduce || !last || bubbles.length === 0) return;
    // How far the older lines just moved: by the scroll, or (while the column is not full yet) by the new line.
    const moved = Math.max(el.scrollTop - before, el.scrollHeight <= el.clientHeight ? last.offsetHeight + 8 : 0);
    if (moved <= 0) return;
    inner.style.transition = "none";
    inner.style.transform = `translateY(${moved}px)`;
    void inner.offsetHeight;
    inner.style.transition = "";
    inner.style.transform = "";
  }, [bubbles.length, reduce]);

  useEffect(() => {
    const el = log.current;
    if (el) setFaded(el.scrollTop > 0);
  }, [bubbles.length]);

  const atEnd = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
  // Only a hand on the list changes whether it follows.
  const touched = () => {
    requestAnimationFrame(() => {
      if (log.current) following.current = atEnd(log.current);
    });
  };

  return (
    <div className={styles.transcript}>
      <div
        ref={log}
        className={styles.log}
        role="log"
        aria-live="polite"
        aria-label="Transcript"
        data-faded={faded}
        onScroll={(e) => setFaded(e.currentTarget.scrollTop > 0)}
        onWheel={touched}
        onTouchMove={touched}
      >
        <div ref={lines} className={styles.lines}>
          {bubbles.length === 0 && <p className={styles.hint}>{hint}</p>}
          {bubbles.map((b) => (
            <div key={b.id} className={styles.line}>
              <span className={styles.label}>Doctor · {clock(b.at)}</span>
              {b.text}
              {tags?.get(b.id)?.map((id) => (
                <span key={id} className={styles.mark}><span className={styles.markDot} aria-hidden="true" />Marked: {partOf("knee", id)?.label ?? id}</span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.controls}>
        <span className={styles.timer}>{running && <span className={styles.liveDot} />}{clock(seconds).padStart(5, "0")}</span>
        {running
          ? <Pill tone="glass" className={styles.control} onClick={onStop}>Stop</Pill>
          : <>
              <Pill tone="glass" className={styles.control} disabled={!micSupported} onClick={onListen}>Listen</Pill>
              <Pill tone="glass" className={styles.control} onClick={onSample}>Play sample visit</Pill>
            </>}
      </div>
    </div>
  );
}
