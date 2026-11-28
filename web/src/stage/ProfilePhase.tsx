import { useLayoutEffect, useRef, useState } from "react";
import { DataCard, Pill } from "../kit";
import { Enter } from "./Enter";
import { MriCard } from "./MriCard";
import type { MriCase } from "./mri";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import styles from "./Stage.module.css";

export type ProfilePhaseProps = {
  patient: Patient;
  /** The patient's scan, once its case file has loaded; null leaves the right side empty. */
  mri: MriCase | null;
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

// The Profile phase: what the doctor starts the visit with. On the left who the patient is and what they
// came for; on the right the patient's MRI, pictures only. The scan is read in the background (D-017), so
// the body already shows what its report names when the visit starts.
export function ProfilePhase({ patient, mri, onPrev, onNext }: ProfilePhaseProps) {
  // The MRI stands exactly as tall as the column on the left: same top edge, same bottom edge.
  const left = useRef<HTMLElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = left.current;
    if (!el) return;
    const measure = () => setHeight(el.getBoundingClientRect().height);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div className={styles.phase}>
      <TopBar patient={patient} label="before the visit" back={{ label: "Change patient", onClick: onPrev }} />
      <section ref={left} className={styles.left} data-keeps-clear aria-label="Patient">
        <Enter from="left" order={1}>
          <DataCard>
            <p className={styles.cardLabel}>Patient{patient.sample && <span className={styles.tag}>Sample</span>}</p>
            <p className={styles.cardName}>{patient.name}</p>
            <Facts rows={patient.intake} />
          </DataCard>
        </Enter>
        <Enter from="left" order={2}>
          <DataCard>
            <p className={styles.cardLabel}>This visit{patient.sample && <span className={styles.tag}>Sample</span>}</p>
            <Facts rows={patient.visit} />
          </DataCard>
        </Enter>
        <Enter from="left" order={3}><h2 className={styles.columnTitle}>Problems</h2></Enter>
        {patient.problems.map((p, i) => (
          <Enter key={p.id} from="left" order={i + 4}>
            <DataCard>
              <p className={styles.cardTitle}>{p.title}</p>
              <p className={styles.cardNote}>{p.detail}</p>
            </DataCard>
          </Enter>
        ))}
      </section>
      <section className={styles.right} data-keeps-clear style={height ? { height } : undefined} aria-label="MRI">
        {mri && (
          <Enter className={styles.fill} from="right" order={1}>
            <MriCard mri={mri} />
          </Enter>
        )}
      </section>
      <Enter className={styles.bottom} order={3}>
        <Pill tone="white" onClick={onNext}>Start live visit</Pill>
      </Enter>
    </div>
  );
}
