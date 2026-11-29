// A sample case's own written report, cut into its sentences, with the structures of the 3D body a sentence
// is about (captain, 2026-11-29): a tap on such a sentence lights them and takes the camera there. Nothing is
// read out of the scan and no sentence is written here: the words are the case's (case.json "report"), a knee
// sentence is read by the plain rules that read every knee report (body3d/findings.js), and a lumbar sentence
// names its level, which is looked up among the findings the lumbar sample already has (body3d/spine/entry.ts).
import { KNEE_IDS, type PackId } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import { spineFindings } from "../body3d/spine/entry";
import { sentencesOf } from "../stage/board";

export interface ReportMark { id: string; pack: PackId; kind: "damaged" | "important" }
export interface ReportPhrase { text: string; marks: ReportMark[] }

/** "L3-L4" at the head of a sentence, as the lumbar reports write a level. */
const LEVEL = /^\s*(L\d-(?:L\d|S1))\b/i;

/**
 * The report's sentences in order. One that names a structure the pack has, as something found, carries it;
 * any other is plain text: the heading, and a level or a structure the report calls normal.
 */
export function phrasesOf(report: string, pack: PackId): ReportPhrase[] {
  return sentencesOf(report).map((text) => {
    if (pack === "knee") {
      const found = findingsFromText(text, KNEE_IDS) as { id: string; kind: string }[];
      return { text, marks: found.map((f) => ({ id: f.id, pack, kind: f.kind === "damaged" ? "damaged" as const : "important" as const })) };
    }
    const level = LEVEL.exec(text)?.[1].toUpperCase();
    const known = level ? spineFindings.filter((f) => f.label.toUpperCase().startsWith(level)) : [];
    return { text, marks: known.map((f) => ({ id: f.id, pack, kind: f.kind === "damaged" ? "damaged" as const : "important" as const })) };
  });
}
