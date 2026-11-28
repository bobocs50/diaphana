import { DataCard, Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import styles from "./Stage.module.css";

export type ProfilePhaseProps = { patient: Patient; onPrev: () => void; onNext: () => void; onClose: () => void };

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
export function ProfilePhase({ patient, onPrev, onNext, onClose }: ProfilePhaseProps) {
  return (
    <div className={styles.phase}>
      <TopBar patient={patient} label="before the visit" onPrev={onPrev} onNext={onNext} onClose={onClose} />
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
        <Pill tone="white" mark="dot" onClick={onNext}>Start live visit</Pill>
      </Enter>
    </div>
  );
}
