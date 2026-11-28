// The one stage and its phases (docs/FRONTEND.md 2): the phase changes, the page never does.
// Menu -> Profile (intake data) -> Mark (the doctor talks and marks a knee drawing) -> Live (the 3D knee, the
// marks in red) -> Open (the doctor hands over the visit code, the patient opens the visit with it) ->
// Report (the patient's copy).

export type Phase = "menu" | "profile" | "mark" | "live" | "open" | "report";
const ORDER: readonly Phase[] = ["menu", "profile", "mark", "live", "open", "report"];
const LIVE = ORDER.indexOf("live");

export const MENU_ROWS = ["patient", "case", "demo", "other"] as const;
export type MenuRow = (typeof MENU_ROWS)[number];
/** The rows that are steps of "New visit n / 2"; the demo row is the way round them. */
const STEPS: readonly MenuRow[] = ["patient", "case"];

export interface StageState { phase: Phase; menuRow: MenuRow }

export type StageAction =
  | { type: "menu.focus"; row: MenuRow }
  | { type: "menu.take"; row: MenuRow }
  | { type: "next" }
  | { type: "prev" }
  | { type: "close" };

export const INITIAL: StageState = { phase: "menu", menuRow: "patient" };

export function reduce(state: StageState, action: StageAction): StageState {
  const at = ORDER.indexOf(state.phase);
  switch (action.type) {
    case "menu.focus":
      return state.phase === "menu" ? { ...state, menuRow: action.row } : state;
    case "menu.take": {
      if (state.phase !== "menu") return state;
      // The other sample case is picked on the menu itself: the stage swaps the patient and the choice starts over.
      if (action.row === "other") return { ...state, menuRow: "patient" };
      const step = STEPS.indexOf(action.row);
      // Taking a step moves on to the next one; the last step, or the demo row, opens the profile.
      if (step >= 0 && step < STEPS.length - 1) return { ...state, menuRow: STEPS[step + 1] };
      return { phase: "profile", menuRow: action.row };
    }
    case "next":
      return at > 0 && at < ORDER.length - 1 ? { ...state, phase: ORDER[at + 1] } : state;
    case "prev":
      // Back from the hand-over or the report is back to the visit: a code that was entered is not asked for again on the way.
      if (at > LIVE) return { ...state, phase: "live" };
      return at > 0 ? { ...state, phase: ORDER[at - 1], menuRow: at === 1 ? "patient" : state.menuRow } : state;
    case "close":
      return INITIAL;
  }
}

/**
 * Whether the camera is in on the case's region. The live visit opens it at once: the case already says
 * which region the visit is about, so the zoom never waits for a word in the transcript. In the report the
 * patient chooses between the region and the whole body. The profile stays on the whole body: what the MRI
 * names is shown on it from afar; so does the hand-over, where the visit is closed and not yet opened again.
 */
export function regionOpen(phase: Phase, zoomedOut: boolean): boolean {
  return phase === "live" || (phase === "report" && !zoomedOut);
}

/** "1 / 2" while the patient row is focused, "2 / 2" from the case row on. */
export function menuCounter(row: MenuRow): string {
  const step = STEPS.indexOf(row);
  return `${(step < 0 ? STEPS.length - 1 : step) + 1} / ${STEPS.length}`;
}
