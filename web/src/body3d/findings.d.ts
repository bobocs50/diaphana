// Types for findings.js (plain rules from the F13-to-3D lane): words of a knee report -> structures to mark.
export interface TextFinding { id: string; kind: "damaged" | "noted"; phrase: string }
export function findingsFromText(text: string, knownIds?: Set<string>): TextFinding[];
