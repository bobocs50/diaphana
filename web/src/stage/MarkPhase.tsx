import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { DataCard, DURATION, EASE_ENTER } from "../kit";
import { partOf } from "../body3d/atlas";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { SketchBoard } from "./SketchBoard";
import type { Point, Sketch } from "./sketch";
import { TopBar } from "./TopBar";
import { Transcript } from "./Transcript";
import { clock, type Visit } from "./visit";
import styles from "./Stage.module.css";

/** How long the drawing waits, after the last mark, before it opens the knee in 3D. */
export const AUTO_3D_MS = 4000;

export type MarkPhaseProps = {
  patient: Patient;
  visit: Visit;
  drawing: string;
  sketch: Sketch;
  /** How many changes the drawing has had: any change restarts the wait for 3D. */
  version: number;
  /** Transcript line id -> the knee ids marked while it was spoken. */
  tags: ReadonlyMap<number, string[]>;
  seconds: number;
  listening: boolean;
  micSupported: boolean;
  micError: string;
  playing: boolean;
  onStroke: (points: Point[], parts: string[]) => void;
  onUndo: () => void;
  onClear: () => void;
  onListen: () => void;
  onStop: () => void;
  onSample: () => void;
  onPrev: () => void;
  onNext: () => void;
};

// The step between the profile and the 3D knee: the doctor talks and marks a plain knee drawing with a pen.
// Each mark keeps the time it was made, so it stands beside the sentence it was made during. `Show in 3D`,
// or a short pause after the last mark, opens the knee in 3D with the same structures in red.
export function MarkPhase(p: MarkPhaseProps) {
  const reduce = useReducedMotion();
  const [drawing, setDrawing] = useState(false);
  const [stay, setStay] = useState(false);
  const marked = p.sketch.marks.length > 0;
  const waiting = marked && !stay && !drawing;
  const { onNext } = p;

  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(onNext, AUTO_3D_MS);
    return () => window.clearTimeout(id);
  }, [waiting, p.version, onNext]);

  return (
    <div className={styles.phase}>
      <TopBar patient={p.patient} label="mark the drawing" back={{ label: "Back to profile", onClick: p.onPrev }} primary={{ label: "Show in 3D", onClick: p.onNext }} />
      <section className={styles.left} aria-label="Marked on the drawing">
        <Enter from="left"><h2 className={styles.columnTitle}>Marked on the drawing</h2></Enter>
        {!marked && (
          <Enter from="left" order={1}><DataCard dashed><p className={styles.cardNote}>Nothing yet. Tap a part, or draw round it while you talk.</p></DataCard></Enter>
        )}
        {p.sketch.marks.map((m) => (
          <Enter key={m.part} from="left">
            <DataCard>
              <p className={styles.cardTitle}><span className={styles.dot} style={{ background: "var(--mark-damaged)" }} />{partOf("knee", m.id)?.label ?? m.id}</p>
              <p className={styles.tagLine}>Marked at {clock(m.at)}</p>
            </DataCard>
          </Enter>
        ))}
        {(marked || p.sketch.strokes.length > 0 || p.version > 0) && (
          <Enter from="left" order={2} className={styles.cardActions}>
            <button type="button" className={styles.outlined} disabled={p.version === 0} onClick={p.onUndo}>Undo</button>
            <button type="button" className={styles.outlined} disabled={!marked && p.sketch.strokes.length === 0} onClick={p.onClear}>Clear drawing</button>
          </Enter>
        )}
      </section>
      <motion.div
        className={styles.sheetSlot}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: DURATION.slow, ease: EASE_ENTER } }}
        // It sinks into the body as the camera flies into the knee, so the 2D hands over to the 3D.
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9, transition: { duration: DURATION.slow, ease: EASE_ENTER } }}
      >
        <div className={styles.sheet}>
          <SketchBoard
            svg={p.drawing}
            mirrored={p.patient.side === "left"}
            marks={p.sketch.marks}
            strokes={p.sketch.strokes}
            label={`Drawing of the ${p.patient.caseLabel.toLowerCase()} from the front. Tap a part to mark it red, tap again to take it back, or draw round it.`}
            onStroke={p.onStroke}
            onDrawing={setDrawing}
          />
          {waiting && <span key={p.version} className={styles.sheetTimer} style={{ animationDuration: `${AUTO_3D_MS}ms` }} aria-hidden="true" />}
        </div>
        <p className={styles.sheetFoot} role="status">
          {!marked ? "Tap or draw on the knee while you talk" : waiting ? "Opening in 3D" : stay ? "Stays in 2D until Show in 3D" : "Marking"}
          {waiting && <button type="button" className={styles.outlined} onClick={() => setStay(true)}>Stay in 2D</button>}
        </p>
      </motion.div>
      <section className={styles.liveRight} aria-label="Transcript">
        <Transcript
          bubbles={p.visit.bubbles}
          tags={p.tags}
          hint={p.micError || (p.micSupported ? "Press Listen and talk, or play the sample visit." : "This browser has no speech-to-text. Play the sample visit.")}
          seconds={p.seconds}
          listening={p.listening}
          playing={p.playing}
          micSupported={p.micSupported}
          onListen={p.onListen}
          onStop={p.onStop}
          onSample={p.onSample}
        />
      </section>
    </div>
  );
}
