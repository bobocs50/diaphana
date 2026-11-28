import { DataCard, GlassList } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import { TreatmentPanel, type TreatmentPanelProps } from "./TreatmentPanel";
import type { Visit } from "./visit";
import styles from "./Stage.module.css";

export type LivePhaseProps = {
  patient: Patient;
  visit: Visit;
  /** What the switches act on: the knee pack's groups while the knee is open, the body's systems otherwise. */
  shownIn: "knee" | "body";
  groups: { group: string; count: number; shown: boolean }[];
  onGroup: (group: string) => void;
  /** How far the open region is pulled apart, 0 to 1; undefined while there is no region to pull apart. */
  apart?: number;
  onApart: (amount: number) => void;
  /** "What happens next": the treatment the doctor picked or named, and its steps. Only while the knee is open. */
  treatment?: TreatmentPanelProps;
  onPrev: () => void;
  onNext: () => void;
};

// The Live phase: the body in the middle and to the right; on the left what the doctor named, the switches
// for what is shown in the knee and the pull-apart slider. What is said stands above the voice line at the
// foot of the stage (VoiceBand), which the stage keeps up across this step and the drawing before it. On
// the right, what happens next: the treatment, shown in the knee step by step (D-028 chapter 3).
export function LivePhase(p: LivePhaseProps) {
  return (
    <div className={styles.phase}>
      <TopBar patient={p.patient} label="live visit" back={{ label: "Back to drawing", onClick: p.onPrev }} primary={{ label: "Finish visit", onClick: p.onNext }} />
      <section className={styles.left} data-keeps-clear aria-label="Findings and what is shown">
        <Enter from="left"><h2 className={styles.columnTitle}>Named in the visit</h2></Enter>
        {p.visit.findings.length === 0 && (
          <Enter from="left" order={1}><DataCard dashed><p className={styles.cardNote}>Nothing yet. It fills in as the doctor talks.</p></DataCard></Enter>
        )}
        {p.visit.findings.map((f) => (
          <Enter key={f.id} calm>
            <DataCard>
              <p className={styles.cardTitle}><span className={styles.dot} style={{ background: `var(--mark-${f.kind})` }} />{f.label}</p>
              <p className={styles.cardNote}>{f.note || (f.kind === "damaged" ? "The problem" : "Named in the visit")}</p>
            </DataCard>
          </Enter>
        ))}
        <Enter from="left" order={2}>
          <DataCard>
            <p className={styles.cardLabel}>Shown in the {p.shownIn}</p>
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
        {p.apart !== undefined && (
          <Enter from="left" order={3}>
            <GlassList title="Pull apart" counter={`${Math.round(p.apart * 100)} %`}>
              <label className={styles.range}>
                <input type="range" min={0} max={100} value={Math.round(p.apart * 100)} aria-label="Pull the knee apart" onChange={(e) => p.onApart(Number(e.target.value) / 100)} />
                <span aria-hidden="true"><i>Assembled</i><i>Every piece</i></span>
              </label>
            </GlassList>
          </Enter>
        )}
      </section>
      {p.treatment && (
        <section className={styles.right} data-keeps-clear aria-label="What happens next">
          <Enter from="right" order={2}><TreatmentPanel {...p.treatment} /></Enter>
        </section>
      )}
    </div>
  );
}
