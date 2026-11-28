import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, Pill } from "../kit";
import { partOf } from "../body3d/atlas";
import { CAPTION_OPACITY, captionLines } from "./captions";
import { Ribbon } from "./Ribbon";
import { clock, type Bubble } from "./visit";
import styles from "./VoiceBand.module.css";

export type VoiceBandProps = {
  bubbles: readonly Bubble[];
  /** Line id -> the knee structures the doctor marked on the drawing while saying it. */
  tags?: ReadonlyMap<number, string[]>;
  /** A real failure to say above the line (the microphone is blocked), or "". Never a hint of what to do (D-031). */
  error: string;
  seconds: number;
  /** 0-1 loudness of the doctor's voice, for the ribbon. */
  level: number;
  listening: boolean;
  playing: boolean;
  micSupported: boolean;
  onListen: () => void;
  onStop: () => void;
  onSample: () => void;
  /** The visit runs by itself (D-030): no button starts or stops it, only its clock shows. */
  auto?: boolean;
  /** Set while a recorded visit is played back: how far it is, how long it is, and the way out. */
  replay?: { at: number; of: number; onStop: () => void };
};

// The voice of the visit, across the foot of the stage for as long as the explaining lasts (the drawing and
// the 3D knee alike): the voice line, and close above it what is being said, as subtitles. The sentence
// being said stands in full ink, the one before it smaller and faded above it; both start at the same left
// edge of one narrow column. No boxes: it is speech, not a chat. The stage mounts it once for both steps, so it does not leave and come back between them.
export function VoiceBand(p: VoiceBandProps) {
  const still = useReducedMotion() ?? false;
  const lines = captionLines(p.bubbles);
  const running = p.listening || p.playing;
  return (
    <div className={styles.band}>
      <div className={styles.captions} role="log" aria-live="polite" aria-label="Transcript">
        <AnimatePresence initial={false} mode="popLayout">
          {lines.length === 0 && p.error && (
            <motion.p key="error" className={styles.hint} exit={{ opacity: 0 }} transition={{ duration: still ? 0 : 0.3 }}>{p.error}</motion.p>
          )}
          {lines.map(({ bubble, age }) => (
            <motion.p
              key={bubble.id}
              layout={still ? false : "position"}
              className={styles.caption}
              data-age={age}
              // A sentence rises into place and the ones before it make room; with reduced motion they only change strength.
              initial={still ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: CAPTION_OPACITY[age] ?? 0, y: 0 }}
              exit={still ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: still ? 0 : 0.5, ease: EASE }}
            >
              {bubble.text}
              {p.tags?.get(bubble.id)?.map((id) => (
                <span key={id} className={styles.mark}><span className={styles.markDot} aria-hidden="true" />Marked: {partOf("knee", id)?.label ?? id}</span>
              ))}
            </motion.p>
          ))}
        </AnimatePresence>
      </div>
      <div className={styles.voice}><Ribbon doctor={p.level} /></div>
      {/* The controls have their own place under the line, so the line runs from edge to edge with nothing on it */}
      <div className={styles.controls}>
        {p.replay ? (
          <>
            <span className={styles.timer}><span className={styles.liveDot} />{clock(p.replay.at)} / {clock(p.replay.of)}</span>
            <Pill tone="glass" className={styles.control} onClick={p.replay.onStop}>Stop replay</Pill>
          </>
        ) : (
          <>
            <span className={styles.timer}>{running && <span className={styles.liveDot} />}{clock(p.seconds).padStart(5, "0")}</span>
            {p.auto ? null : running
              ? <Pill tone="glass" className={styles.control} onClick={p.onStop}>Stop</Pill>
              : <>
                  <Pill tone="glass" className={styles.control} disabled={!p.micSupported} onClick={p.onListen}>Listen</Pill>
                  <Pill tone="glass" className={styles.control} onClick={p.onSample}>Play the visit</Pill>
                </>}
          </>
        )}
      </div>
    </div>
  );
}
