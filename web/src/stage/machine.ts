// The one stage and its phases (docs/FRONTEND.md 2): the phase changes, the page never does. Step 1 of the
// build has the visit menu and the Profile; Live, Home and Ask join this union in the next steps.
import { nextLanguage, type LanguageCode } from "./languages";

export type Phase = "menu" | "profile";

export const MENU_ROWS = ["patient", "case", "doctor-speaks", "patient-reads", "demo"] as const;
export type MenuRow = (typeof MENU_ROWS)[number];
/** The rows that are steps of "New visit n / 2"; the languages come preset and the demo row is the way round. */
const STEPS: readonly MenuRow[] = ["patient", "case"];

export interface StageState {
  phase: Phase;
  menuRow: MenuRow;
  /** Set in the menu, at the start: speech-to-text and the transcript follow the doctor's language (FRONTEND.md 3.1). */
  doctorSpeaks: LanguageCode;
  /** Translation, answers and summary follow the patient's. */
  patientReads: LanguageCode;
  /** The topic the stage is pointing at: its card is selected and its ring lit. */
  topic: string | null;
}

export type StageAction =
  | { type: "menu.focus"; row: MenuRow }
  | { type: "menu.take"; row: MenuRow }
  | { type: "topic"; id: string | null }
  | { type: "back" };

// The demo pair: an English-speaking doctor, a patient who reads Polish (D-019).
export const INITIAL: StageState = { phase: "menu", menuRow: "patient", doctorSpeaks: "en", patientReads: "pl", topic: null };

export function reduce(state: StageState, action: StageAction): StageState {
  switch (action.type) {
    case "menu.focus":
      return state.phase === "menu" ? { ...state, menuRow: action.row } : state;
    case "menu.take": {
      if (state.phase !== "menu") return state;
      if (action.row === "doctor-speaks") return { ...state, menuRow: action.row, doctorSpeaks: nextLanguage(state.doctorSpeaks) };
      if (action.row === "patient-reads") return { ...state, menuRow: action.row, patientReads: nextLanguage(state.patientReads) };
      const step = STEPS.indexOf(action.row);
      // Taking a step moves on to the next one; the last step, or the demo row, opens the profile.
      if (step >= 0 && step < STEPS.length - 1) return { ...state, menuRow: STEPS[step + 1] };
      return { ...state, phase: "profile", menuRow: action.row };
    }
    case "topic":
      return state.phase === "profile" ? { ...state, topic: action.id } : state;
    case "back":
      // The languages were chosen for the visit, so going back to the menu keeps them.
      return state.phase === "profile" ? { ...state, phase: "menu", menuRow: "patient", topic: null } : state;
  }
}

/** "1 / 2" while the patient row is focused, "2 / 2" from the case row on. */
export function menuCounter(row: MenuRow): string {
  const step = STEPS.indexOf(row);
  return `${(step < 0 ? STEPS.length - 1 : step) + 1} / ${STEPS.length}`;
}
