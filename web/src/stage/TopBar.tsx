import type { ReactNode } from "react";
import { Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import styles from "./Stage.module.css";

export type Action = { label: string; onClick: () => void };

export type TopBarProps = {
  patient: Patient;
  /** What this phase is, in a few words. Not shown: it names the bar for someone who cannot see the stage. */
  label: string;
  /** What stands under the name: the take-home's two pages. */
  children?: ReactNode;
  /** The way back, named for where it goes. */
  back: Action;
  /** The one thing to do next on this phase, if it lives in the top bar. */
  primary?: Action;
};

// The name in the middle, the way back on the left, the next step on the right. Each button says what it
// does on this phase; only the next step is solid.
export function TopBar({ patient, label, back, primary, children }: TopBarProps) {
  return (
    <header className={styles.top} aria-label={label}>
      <Enter className={styles.topLeft}>
        <Pill tone="glass" onClick={back.onClick}>{back.label}</Pill>
      </Enter>
      <Enter className={styles.heading} order={1}>
        <h1 className={styles.title}>
          {patient.name}
          {/* Sample data says so wherever it stands; it used to say so in the line under the name. */}
          {patient.sample && <span className={styles.titleCase}> (sample)</span>}
          <span className={styles.titleCase}> · {patient.caseLabel}</span>
        </h1>
        {children}
      </Enter>
      <Enter className={styles.topRight}>
        {primary && <Pill tone="white" onClick={primary.onClick}>{primary.label}</Pill>}
      </Enter>
    </header>
  );
}
