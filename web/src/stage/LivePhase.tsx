import { useEffect, useRef } from "react";
import { DataCard, Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import { clock, type Visit } from "./visit";
import styles from "./Stage.module.css";

export type LivePhaseProps = {
  patient: Patient;
  visit: Visit;
  /** The groups of the knee pack, each to be shown or hidden in 3D. */
  groups: { group: string; count: number; shown: boolean }[];
  onGroup: (group: string) => void;
  seconds: number;
  listening: boolean;
  micSupported: boolean;
  micError: string;
  playing: boolean;
  onListen: () => void;
  onStop: () => void;
  onSample: () => void;
  onPrev: () => void;
  onNext: () => void;
};

// The Live phase: the body in the middle; on the left what the doctor named and the switches for what is
// shown in the knee; on the right, quietly, the transcript and the controls to listen.
export function LivePhase(p: LivePhaseProps) {
  const chat = useRef<HTMLDivElement>(null);
  // The newest sentence is always in view; older ones move up and fade.
  useEffect(() => {
    chat.current?.scrollTo({ top: chat.current.scrollHeight });
  }, [p.visit.bubbles.length]);
  const talking = p.listening || p.playing;
  return (
    <div className={styles.phase}>
      <TopBar patient={p.patient} label="live visit" back={{ label: "Back to profile", onClick: p.onPrev }} primary={{ label: "Finish visit", onClick: p.onNext }} />
      <section className={styles.left} aria-label="Findings and what is shown">
        <Enter from="left"><h2 className={styles.columnTitle}>Named in the visit</h2></Enter>
        {p.visit.findings.length === 0 && (
          <Enter from="left" order={1}><DataCard dashed><p className={styles.cardNote}>Nothing yet. It fills in as the doctor talks.</p></DataCard></Enter>
        )}
        {p.visit.findings.map((f) => (
          <Enter key={f.id} from="left">
            <DataCard>
              <p className={styles.cardTitle}><span className={styles.dot} style={{ background: `var(--mark-${f.kind})` }} />{f.label}</p>
              <p className={styles.cardNote}>{f.note || (f.kind === "damaged" ? "The problem" : "Named in the visit")}</p>
            </DataCard>
          </Enter>
        ))}
        <Enter from="left" order={2}>
          <DataCard>
            <p className={styles.cardLabel}>Shown in the knee</p>
            <div className={styles.switches}>
              {p.groups.map((g) => (
                <button key={g.group} type="button" role="switch" aria-checked={g.shown} className={styles.switchRow} onClick={() => p.onGroup(g.group)}>
                  <span className={styles.switchName}>{g.group}</span>
                  <span className={styles.switchCount}>{g.count}</span>
                  <span className={styles.switch} aria-hidden="true" />
                </button>
              ))}
            </div>
          </DataCard>
        </Enter>
      </section>
      <section className={styles.liveRight} aria-label="Transcript">
        <div className={styles.chat} ref={chat} aria-live="polite">
          {p.visit.bubbles.length === 0 && <p className={styles.bubbleHint}>{p.micError || (p.micSupported ? "Press Listen and talk, or play the sample visit." : "This browser has no speech-to-text. Play the sample visit.")}</p>}
          {p.visit.bubbles.map((b) => (
            <p key={b.id} className={styles.bubble}>
              <span className={styles.bubbleLabel}>{clock(b.at)}</span>
              {b.text}
            </p>
          ))}
        </div>
        <Enter className={styles.liveControls} order={2}>
          <span className={styles.timer}>{talking && <span className={styles.liveDot} />}{clock(p.seconds).padStart(5, "0")}</span>
          {talking
            ? <Pill tone="glass" onClick={p.onStop}>Stop</Pill>
            : <>
                <Pill tone="glass" disabled={!p.micSupported} onClick={p.onListen}>Listen</Pill>
                <Pill tone="glass" onClick={p.onSample}>Play sample visit</Pill>
              </>}
        </Enter>
      </section>
    </div>
  );
}
