import { DataCard, Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { Ribbon } from "./Ribbon";
import { TopBar } from "./TopBar";
import { clock, type Visit } from "./visit";
import styles from "./Stage.module.css";

export type LivePhaseProps = {
  patient: Patient;
  visit: Visit;
  /** Whether the knee is open: then the groups of its pack can be shown and hidden. */
  opened: boolean;
  groups: { group: string; count: number; shown: boolean }[];
  onGroup: (group: string) => void;
  seconds: number;
  /** 0-1 loudness of the voice. */
  level: number;
  listening: boolean;
  micSupported: boolean;
  micError: string;
  playing: boolean;
  onListen: () => void;
  onStop: () => void;
  onSample: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
};

// The Live phase: the doctor talks, the transcript runs, and the body flies to what is named, hides what
// the problem does not need, and marks where the problem is.
export function LivePhase(p: LivePhaseProps) {
  const last = p.visit.bubbles.slice(-3);
  return (
    <div className={styles.phase}>
      <TopBar patient={p.patient} label="live visit" onPrev={p.onPrev} onNext={p.onNext} onClose={p.onClose} />
      <section className={styles.left} aria-label="What the doctor named">
        <Enter from="left"><h2 className={styles.columnTitle}>Named in the visit</h2></Enter>
        {p.visit.findings.length === 0 && !p.opened && (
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
        {p.opened && (
          <Enter from="left">
            <DataCard>
              <p className={styles.cardLabel}>Shown in the knee</p>
              <div className={styles.cardActions}>
                {p.groups.map((g) => (
                  <button key={g.group} type="button" className={styles.outlined} aria-pressed={g.shown} onClick={() => p.onGroup(g.group)}>{g.group} {g.count}</button>
                ))}
              </div>
            </DataCard>
          </Enter>
        )}
      </section>
      <Enter className={styles.liveBar} order={2}>
        <Ribbon level={p.level} />
        <div className={styles.liveRow}>
          <div className={styles.bubbles} aria-live="polite">
            {last.length === 0 && <p className={styles.bubbleHint}>{p.micError || (p.micSupported ? "Press Listen and talk, or play the sample visit." : "This browser has no speech-to-text. Play the sample visit.")}</p>}
            {last.map((b) => (
              <div key={b.id} className={styles.bubble}>
                <span className={styles.bubbleLabel}>Doctor · {clock(b.at)}</span>
                {b.text}
              </div>
            ))}
          </div>
          <div className={styles.liveControls}>
            <span className={styles.timer}>{(p.listening || p.playing) && <span className={styles.liveDot} />}{clock(p.seconds).padStart(5, "0")}</span>
            {p.listening || p.playing
              ? <Pill tone="glass" mark="square" onClick={p.onStop}>Stop</Pill>
              : <>
                  <Pill tone="white" mark="dot" disabled={!p.micSupported} onClick={p.onListen}>Listen</Pill>
                  <Pill tone="glass" onClick={p.onSample}>Play sample</Pill>
                </>}
          </div>
        </div>
      </Enter>
    </div>
  );
}
