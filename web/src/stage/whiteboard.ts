// The take-home's pictures (captain, 2026-11-29): a whiteboard sketch per topic, drawn once by a Gemini image
// model (tools/whiteboard_sketches.mjs) and picked by the captain over the one F13 drawing. A slide shows the
// sketch its own words are about, and none when they are about none of them: nothing is guessed.
import aclHealthy from "./sketches/acl-healthy.webp";
import aclTorn from "./sketches/acl-torn.webp";
import menisci from "./sketches/menisci.webp";
import tunnels from "./sketches/tunnels.webp";
import graft from "./sketches/graft.webp";
import fixation from "./sketches/fixation.webp";
import rehab from "./sketches/rehab.webp";

export type SketchTopic = "acl-healthy" | "acl-torn" | "menisci" | "tunnels" | "graft" | "fixation" | "rehab";

export const SKETCHES: Record<SketchTopic, string> = { "acl-healthy": aclHealthy, "acl-torn": aclTorn, menisci, tunnels, graft, fixation, rehab };

/**
 * Which words point to which sketch, most particular first: a sentence about the screws that hold the graft
 * is about the fixing, one about drilling for the graft is about the tunnels, and a torn ACL is the tear
 * before it is the ligament.
 */
const WORDS: readonly [SketchTopic, RegExp][] = [
  ["fixation", /\b(screws?|button|fixed|fixation|fixing)\b/i],
  ["tunnels", /\bdrill/i],
  ["graft", /\bgrafts?\b/i],
  ["rehab", /\b(exercises?|strength|strengthened|training|rehab\w*|physio\w*|crutch\w*|milestones?|hop tests?|agility)\b/i],
  ["tunnels", /\btunnels?\b/i],
  ["menisci", /\bmenisc/i],
  ["acl-torn", /\b(torn|tears?|ruptured?|injur(y|ies|ed)|giving way|gives way|pivot shift|without (the|an|its) acl)\b/i],
  ["acl-healthy", /\b(acl|cruciate)\b/i],
];

/** The sketch a sentence is about, or null. */
export function sketchTopic(sentence: string): SketchTopic | null {
  return WORDS.find(([, words]) => words.test(sentence))?.[0] ?? null;
}

/** A timeline runs left to right whichever knee it is; every other sketch is a right knee, mirrored for a left. */
export const mirrors = (topic: SketchTopic) => topic !== "rehab";
