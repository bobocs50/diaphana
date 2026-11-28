import { useEffect, useRef } from "react";
import { ClipboardList, Languages, Mic, MonitorPlay, User } from "lucide-react";
import { GlassMenu, type GlassMenuRow } from "../kit";
import { Enter } from "./Enter";
import { languageName, type LanguageCode } from "./languages";
import { MENU_ROWS, menuCounter, type MenuRow } from "./machine";
import type { Patient } from "./profile";
import styles from "./Stage.module.css";

const ICON = { size: 20, strokeWidth: 1.7 } as const;

function isRow(id: string): id is MenuRow {
  return (MENU_ROWS as readonly string[]).includes(id);
}

export type VisitMenuProps = {
  patient: Patient;
  doctorSpeaks: LanguageCode;
  patientReads: LanguageCode;
  focused: MenuRow;
  onFocus: (row: MenuRow) => void;
  onTake: (row: MenuRow) => void;
};

// The first thing on the empty stage (docs/FRONTEND.md 3.1 "First visit", frontend_references/20).
export function VisitMenu({ patient, doctorSpeaks, patientReads, focused, onFocus, onTake }: VisitMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The keyboard works without a click first: Enter takes the focused row straight away.
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  }, []);
  const rows: GlassMenuRow[] = [
    { id: "patient", icon: <User {...ICON} />, label: "Patient", value: patient.sample ? `${patient.name} (sample)` : patient.name },
    { id: "case", icon: <ClipboardList {...ICON} />, label: "Case", value: patient.caseLabel },
    // A tap on a language row moves it on to the next language of docs/FRONTEND.md 7a.
    { id: "doctor-speaks", icon: <Mic {...ICON} />, label: "Doctor speaks", value: languageName(doctorSpeaks) },
    { id: "patient-reads", icon: <Languages {...ICON} />, label: "Patient reads", value: languageName(patientReads) },
    { id: "demo", icon: <MonitorPlay {...ICON} />, label: "Try the demo instead" },
  ];
  return (
    <div className={styles.menuPhase} ref={ref}>
      <Enter className={styles.wordmark}>diaphana</Enter>
      <Enter className={styles.menu} order={2}>
        <GlassMenu
          title="New visit"
          counter={menuCounter(focused)}
          rows={rows}
          focused={focused}
          onFocus={(id) => isRow(id) && onFocus(id)}
          onActivate={(id) => isRow(id) && onTake(id)}
        />
      </Enter>
    </div>
  );
}
