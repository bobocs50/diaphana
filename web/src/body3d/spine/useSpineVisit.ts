// What the lumbar visit keeps across its phases (spine/voice.ts): every option the doctor named, in order,
// and their scripts once the take-home is open. A hook of its own, so the stage only calls it.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Choice, Played } from "../../stage/treatment";
import { discussedTreatments, namedAfter, restoredChoices, sheetsFor, type Discussed } from "./voice";

export interface SpineVisit {
  /** The options named so far, in the order discussed; the stage's `choice` is the one named last. */
  choices: readonly Choice[];
  /** The same, in the shape of the take-home record's `discussedTreatments` (docs/CONTRACTS.md). */
  discussed: readonly Discussed[];
  /** Their scripts, for the take-home's sheets; empty outside it. */
  sheets: readonly Played[];
  /** The doctor named an option, by voice or by its button. */
  named: (choice: Choice) => void;
  /** A saved take-home's `choices` (or, from an older save, its one `choice`) brought back on another device; checked, never trusted. */
  restore: (saved: unknown, last?: unknown) => void;
  /** A new visit: nothing named yet. */
  reset: () => void;
}

export function useSpineVisit(on: boolean, report: boolean): SpineVisit {
  const [choices, setChoices] = useState<readonly Choice[]>(NO_CHOICES);
  const [sheets, setSheets] = useState<readonly Played[]>(NO_SHEETS);
  const named = useCallback((choice: Choice) => setChoices((list) => namedAfter(list, choice)), []);
  const restore = useCallback((saved: unknown, last?: unknown) => setChoices(restoredChoices(saved, last)), []);
  const reset = useCallback(() => setChoices(NO_CHOICES), []);
  const discussed = useMemo(() => discussedTreatments(choices), [choices]);
  useEffect(() => {
    if (!on || !report) return;
    const ctrl = new AbortController();
    void sheetsFor(choices, ctrl.signal).then((s) => {
      if (!ctrl.signal.aborted) setSheets(s);
    });
    return () => ctrl.abort();
  }, [on, report, choices]);
  // One empty list for every render, so what is built from the sheets is not built again for nothing.
  return { choices, discussed, sheets: on && report ? sheets : NO_SHEETS, named, restore, reset };
}

const NO_CHOICES: readonly Choice[] = [];
const NO_SHEETS: readonly Played[] = [];
