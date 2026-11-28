import { DataCard, Pill } from "../kit";
import { Enter } from "./Enter";
import { MriCard } from "./MriCard";
import type { MriCase, MriRead } from "./mri";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import styles from "./Stage.module.css";

export type ProfilePhaseProps = {
  patient: Patient;
  /** The patient's scan, once its case file has loaded; null hides the MRI card and its way in. */
  mri: MriCase | null;
  mriRead: MriRead | null;
  mriReading: boolean;
  onReadMri: () => void;
  onPrev: () => void;
  onNext: () => void;
};

function Facts({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className={styles.facts}>
      {rows.map((row) => (
        <div key={row.label} className={styles.fact}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// The Profile phase: what the doctor starts the visit with. Who the patient is, what they came for, and
// nothing else (product redirect, docs/FRONTEND.md "Redirect").
// The patient's own MRI is the second way in (D-017): reading it opens the knee on what its report names.
export function ProfilePhase({ patient, mri, mriRead, mriReading, onReadMri, onPrev, onNext }: ProfilePhaseProps) {
  return (
    <div className={styles.phase}>
      <TopBar patient={patient} label="before the visit" back={{ label: "Change patient", onClick: onPrev }} />
      <section className={styles.left} aria-label="Problems">
        <Enter from="left"><h2 className={styles.columnTitle}>Problems</h2></Enter>
        {patient.problems.map((p, i) => (
          <Enter key={p.id} from="left" order={i + 1}>
            <DataCard>
              <p className={styles.cardTitle}>{p.title}</p>
              <p className={styles.cardNote}>{p.detail}</p>
            </DataCard>
          </Enter>
        ))}
        {mri && (
          <Enter from="left" order={patient.problems.length + 1}>
            <MriCard mri={mri} read={mriRead} reading={mriReading} />
          </Enter>
        )}
      </section>
      <section className={styles.right} aria-label="Patient">
        <Enter from="right" order={1}>
          <DataCard>
            <p className={styles.cardLabel}>Patient{patient.sample && <span className={styles.tag}>Sample</span>}</p>
            <p className={styles.cardName}>{patient.name}</p>
            <Facts rows={patient.intake} />
          </DataCard>
        </Enter>
        <Enter from="right" order={2}>
          <DataCard>
            <p className={styles.cardLabel}>This visit{patient.sample && <span className={styles.tag}>Sample</span>}</p>
            <Facts rows={patient.visit} />
          </DataCard>
        </Enter>
      </section>
      <Enter className={styles.bottom} order={3}>
        <Pill tone="white" onClick={onNext}>Start live visit</Pill>
        {mri && (
          <Pill tone="glass" onClick={onReadMri} disabled={mriReading} aria-busy={mriReading}>
            {mriReading ? "Reading my MRI…" : "I have my MRI report"}
          </Pill>
        )}
      </Enter>
    </div>
  );
}
