// The one stage and its phases (docs/FRONTEND.md 2): the phase changes, the page never does. Step 1 of the
// build has the visit menu and the Profile; Live, Home and Ask join this union in the next steps.

export type Phase = "menu" | "profile";

export const MENU_ROWS = ["patient", "case", "demo"] as const;
export type MenuRow = (typeof MENU_ROWS)[number];
/** The rows that are steps of "New visit n / 2"; the demo row is the way round them. */
const STEPS: readonly MenuRow[] = ["patient", "case"];

export interface StageState {
  phase: Phase;
  menuRow: MenuRow;
  /** The topic the stage is pointing at: its card is selected and its ring lit. */
  topic: string | null;
}

export type StageAction =
  | { type: "menu.focus"; row: MenuRow }
  | { type: "menu.take"; row: MenuRow }
  | { type: "topic"; id: string | null }
  | { type: "back" };

export const INITIAL: StageState = { phase: "menu", menuRow: "patient", topic: null };

export function reduce(state: StageState, action: StageAction): StageState {
  switch (action.type) {
    case "menu.focus":
      return state.phase === "menu" ? { ...state, menuRow: action.row } : state;
    case "menu.take": {
      if (state.phase !== "menu") return state;
      const step = STEPS.indexOf(action.row);
      // Taking a step moves on to the next one; the last step, or the demo row, opens the profile.
      if (step >= 0 && step < STEPS.length - 1) return { ...state, menuRow: STEPS[step + 1] };
      return { ...state, phase: "profile", menuRow: action.row };
    }
    case "topic":
      return state.phase === "profile" ? { ...state, topic: action.id } : state;
    case "back":
      return state.phase === "profile" ? INITIAL : state;
  }
}

/** "1 / 2" while the patient row is focused, "2 / 2" on the case row; the demo row keeps the last step. */
export function menuCounter(row: MenuRow): string {
  const step = STEPS.indexOf(row);
  return `${(step < 0 ? STEPS.length - 1 : step) + 1} / ${STEPS.length}`;
}
