import { Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import styles from "./Stage.module.css";

export type TopBarProps = {
  patient: Patient;
  /** The small mono line under the name: what this phase is. */
  label: string;
  onPrev: () => void;
  /** Leave out on the last phase. */
  onNext?: () => void;
  onClose: () => void;
};

// The same three pills and the name on every phase after the menu (docs/FRONTEND.md 3.1).
export function TopBar({ patient, label, onPrev, onNext, onClose }: TopBarProps) {
  return (
    <header className={styles.top}>
      <Enter className={styles.topLeft}>
        <Pill tone="dark" mark="square" onClick={onPrev}>Prev</Pill>
        {onNext && <Pill tone="pale" mark="arrow" onClick={onNext}>Next</Pill>}
      </Enter>
      <Enter className={styles.heading} order={1}>
        <h1 className={styles.title}>
          {patient.name}
          <span className={styles.titleCase}> · {patient.caseLabel}</span>
        </h1>
        <p className={styles.phaseLabel}>{patient.sample ? `Sample patient · ${label}` : label}</p>
      </Enter>
      <Enter className={styles.topRight}>
        <Pill tone="white" mark="square" onClick={onClose}>Close</Pill>
      </Enter>
    </header>
  );
}
