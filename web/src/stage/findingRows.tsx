import type { GlassListRow } from "../kit";
import { MarkDot } from "./MarkDot";
import type { Finding } from "./visit";

/** The longest note that still counts as a short status: a row has one line for the name and it. */
export const SHORT_STATUS = 12;

/**
 * A finding's short status, for the right end of its row: what the doctor said of it when that is a word or
 * two, otherwise what kind of mark it is. A longer note stays whole on the structure's label in 3D.
 */
export function findingStatus(f: Pick<Finding, "kind" | "note">): string {
  const note = f.note.trim();
  return note && note.length <= SHORT_STATUS ? note : f.kind === "damaged" ? "Problem" : "Named";
}

/**
 * Findings as the rows of one list card: dot, name, short status, a hairline between rows. One finding or
 * ten, the card only grows by a row each.
 */
export function findingRows(findings: readonly Finding[]): GlassListRow[] {
  return findings.map((f, i) => ({ id: `${f.pack}:${f.id}`, icon: <MarkDot kind={f.kind} />, label: f.label, value: findingStatus(f), apart: i > 0 }));
}
