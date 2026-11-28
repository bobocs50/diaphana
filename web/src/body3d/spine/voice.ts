// The lumbar visit following the doctor's talk as the knee's does (D-033): which option of the spine pack a
// sentence names, the discs the transcript route heard laid over the scan's, and the options named in the
// visit, in their order, for the take-home (docs/CONTRACTS.md "Take-home record"). Plain rules and pure
// functions, apart from the fetch of the discussed scripts; nothing here writes a medical sentence, the steps
// come from server/treatments/spine.json (D-029).
import type { Explainer } from "../../stage/board";
import type { RouteMark } from "../../stage/api";
import { treatmentFor, type Choice, type GraftId, type Played, type TreatmentId } from "../../stage/treatment";
import { mergeFindings, type Finding } from "../../stage/visit";
import { partOf } from "../atlas";
import { lumbarContext, spineBoard, spineBoardMotion, spineFindings } from "./entry";
import type { LumbarMotion } from "./motion";

/** The operation, as its own button names it: the doctor's explicit pick, never a default (D-028). */
export const MICRODISCECTOMY: Choice = { treatment: "lumbar-microdiscectomy", variant: null, heard: null };

/**
 * The operation by its name or by what it does. "Surgery" alone names no operation of the back, so it
 * picks none: the app does not choose which one the doctor meant (D-028).
 */
const OPERATION = /\b(?:micro-?\s?)?discectom\w*\b|\b(?:remov\w*|take\w* out|took out)\b[^.!?]{0,30}\bfragment\b|\bfragment\b[^.!?]{0,20}\bremov\w*/i;
/** Staying active and an exercise programme, as the pack's first option says it, and physiotherapy. */
const ACTIVE = /\b(?:physio\w*|physical therap\w*|rehab\w*|exercise (?:programme|program|plan|routine)s?|stay(?:s|ing)? active|keep(?:s|ing)? (?:active|moving)|normal activit\w*)\b/i;
/**
 * An operation named in order to rule it out, within one clause: "no surgery for now", "we do not need to
 * operate", "not a candidate for surgery", "the operation is not needed". "Don't" counts, which the knee's
 * rule misses.
 */
const RULED_OUT = new RegExp(
  "(?:\\b(?:no|not|never|without|avoid\\w*|instead of|rather than|hold off on)\\b|n't\\b)[^.!?,;:]{0,40}\\b(?:surgery|surgical|operat\\w*|(?:micro-?\\s?)?discectom\\w*|remov\\w*)" +
    "|\\b(?:surgery|operation|(?:micro-?\\s?)?discectomy)\\b[^.!?,;:]{0,30}\\b(?:is not|isn't|not needed|not necessary|unnecessary)\\b",
  "i",
);
/** "If that does not help, ..." is a condition, not a ruling out: its "not" belongs to what may fail. */
const FAILS = /\b(?:not|never)\s+(?:help|work|improv|get(?:ting)? better|settl|eas|go(?:es)? away|clear)\w*|n't\s+(?:help|work|improv|get(?:ting)? better|settl|eas|go(?:es)? away|clear)\w*/gi;

/**
 * The option of the spine pack a sentence of the doctor names, or null. As the knee's treatmentFromText
 * (stage/treatment.ts): an operation ruled out is no choice of it, and exercise that follows an operation
 * already chosen does not undo it; only ruling the operation out does. Only words do this: a scan or a
 * finding never picks a treatment (D-028).
 */
export function spineTreatmentFromText(text: string, current: Choice | null = null): Choice | null {
  const ruledOut = RULED_OUT.test(text.replace(FAILS, ","));
  if (OPERATION.test(text) && !ruledOut) return { treatment: "lumbar-microdiscectomy", variant: null, heard: text };
  if (!ACTIVE.test(text)) return null;
  if (current?.treatment === "lumbar-microdiscectomy" && !ruledOut) return null;
  return { treatment: "lumbar-exercise", variant: null, heard: text };
}

/** Whether a treatment is one of the spine pack's, the ones the lumbar entry plays. */
export const isSpineTreatment = (id: TreatmentId | undefined): boolean => id === "lumbar-exercise" || id === "lumbar-microdiscectomy";

/**
 * Whether a sentence turns the talk to the back itself, the lumbar counterpart of talksOfTheKnee
 * (stage/liveAnimation.ts). "Back" alone is not enough: "we will come back to that" is not about the spine.
 */
export function talksOfTheBack(text: string): boolean {
  return /\b(?:spine|spinal|lumbar|vertebra\w*|discs?|herniat\w*|sciatica|backache|(?:lower|low|upper|your|my|the) back|back ?(?:pain|ache)|L[1-5])\b/i.test(text);
}

/**
 * The lumbar structures the transcript route marked, named by the level the route gives them ("L4-L5
 * disc", docs/CONTRACTS.md "Transcript to the structures to point at"), else the scan's or the manifest's
 * own name. Only structures of the lumbar spine: the visit stays on its region (D-038). For a disc the
 * scan grades, the grading keeps its kind and what was heard gives only the doctor's words for the note:
 * the grading says how bad a disc is, while the model reading the transcript names and explains and grades
 * nothing (D-027), and called both bulging discs damaged on 29 Nov. A structure the scan does not list
 * keeps the route's kind. Where the route has no words of the doctor's, the scan's note stays.
 */
export function heardSpineFindings(marks: readonly RouteMark[] | undefined): Finding[] {
  return (marks ?? []).flatMap((m): Finding[] => {
    if (!lumbarContext.includes(m.id)) return [];
    const scan = spineFindings.find((f) => f.id === m.id);
    const label = m.label || scan?.label || partOf("body", m.id)?.label;
    return label ? [{ id: m.id, pack: "body", label, kind: scan?.kind ?? m.kind, note: m.note || scan?.note || "" }] : [];
  });
}

/**
 * What the lumbar visit shows: the scan's findings with what the doctor said laid over them, as the knee
 * lays the transcript's marks over its MRI's (mergeFindings in Stage.tsx). With nothing heard, no model key
 * or no route, the scan's findings alone, so the visit never opens empty.
 */
export const spineFindingsWith = (heard: readonly Finding[]): Finding[] => mergeFindings(spineFindings, heard);

/**
 * The options named so far, with `choice` added at the end unless it is there already: one entry per
 * option, where it was first named, so the list keeps the order they were discussed in while the stage's
 * `choice` is the one named last. Only what the doctor named, by voice or by its button, comes here: an
 * option ruled out never does. Unchanged, the same list comes back, so a state holding it does not change.
 */
export function namedAfter(list: readonly Choice[], choice: Choice | null): readonly Choice[] {
  if (!choice) return list;
  return list.some((c) => c.treatment === choice.treatment && c.variant === choice.variant) ? list : [...list, choice];
}

/**
 * A list of named options as a saved take-home brings it back: only the spine pack's, each once, in order;
 * anything else in it is dropped, never trusted.
 */
export function spineChoicesFrom(json: unknown): readonly Choice[] {
  const named = (Array.isArray(json) ? json : []).flatMap((c): Choice[] => {
    const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    const treatment = o.treatment as TreatmentId;
    return isSpineTreatment(treatment) ? [{ treatment, variant: null, heard: typeof o.heard === "string" ? o.heard : null }] : [];
  });
  return named.reduce<readonly Choice[]>(namedAfter, []);
}

/**
 * The named options a saved take-home brings back (stage/takeHome.ts): its `choices`, or for a save made
 * before they were kept, its one `choice`, so an older visit still opens on the option it had.
 */
export function restoredChoices(saved: unknown, last: unknown = null): readonly Choice[] {
  return spineChoicesFrom(Array.isArray(saved) ? saved : last ? [last] : []);
}

/**
 * One option discussed in the visit, as POST /api/record takes it in `discussedTreatments`
 * (docs/CONTRACTS.md "Take-home record"): the variant only when one was named.
 */
export interface Discussed { treatment: TreatmentId; variant?: GraftId }

/** The named options in the record's shape, in the order they were discussed. */
export const discussedTreatments = (list: readonly Choice[]): Discussed[] =>
  list.map((c) => (c.variant ? { treatment: c.treatment, variant: c.variant } : { treatment: c.treatment }));

/** The scripts of the options named, in their order; one the server cannot give is left out. */
export async function sheetsFor(list: readonly Choice[], signal?: AbortSignal): Promise<Played[]> {
  const played = await Promise.all(list.map((c) => treatmentFor(c, signal)));
  return played.filter((p): p is Played => p !== null);
}

const SHEET = "lumbar-care";

/**
 * The take-home's treatment sheets of the lumbar visit: one for each option discussed, in the order it was,
 * each with a key of its own, so the deck turns the page between them.
 */
export function spineTreatmentBoards(sheets: readonly Played[]): Explainer[] {
  return sheets.map((s) => ({ ...spineBoard(s), key: `${SHEET}:${s.id}` }));
}

/** The lumbar movement for box `at` of the take-home board `key`: a treatment sheet's own step, or the MRI board's. */
export function spineSheetMotion(key: string | undefined, at: number, sheets: readonly Played[]): LumbarMotion | null {
  const sheet = sheets.find((s) => key === `${SHEET}:${s.id}`);
  return sheet ? spineBoardMotion(SHEET, at, sheet) : spineBoardMotion(key, at, null);
}
