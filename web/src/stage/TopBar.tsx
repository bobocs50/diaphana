import { Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import styles from "./Stage.module.css";

export type Action = { label: string; onClick: () => void };

export type TopBarProps = {
  patient: Patient;
  /** The small mono line under the name: what this phase is. */
  label: string;
  /** The way back, named for where it goes. */
  back: Action;
  /** The one thing to do next on this phase, if it lives in the top bar. */
  primary?: Action;
};

// The name in the middle, the way back on the left, the next step on the right. Each button says what it
// does on this phase; only the next step is solid.
export function TopBar({ patient, label, back, primary }: TopBarProps) {
  return (
    <header className={styles.top}>
      <Enter className={styles.topLeft}>
        <Pill tone="glass" onClick={back.onClick}>{back.label}</Pill>
      </Enter>
      <Enter className={styles.heading} order={1}>
        <h1 className={styles.title}>
          {patient.name}
          <span className={styles.titleCase}> · {patient.caseLabel}</span>
        </h1>
        <p className={styles.phaseLabel}>{patient.sample ? `Sample patient · ${label}` : label}</p>
      </Enter>
      <Enter className={styles.topRight}>
        {primary && <Pill tone="white" onClick={primary.onClick}>{primary.label}</Pill>}
      </Enter>
    </header>
  );
}
