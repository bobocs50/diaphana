// What the doctor starts the visit with: who the patient is and what they came for. No scores, no counts:
// the profile is intake data only (product redirect of 2026-11-28, docs/FRONTEND.md "Redirect").

/** `detail` is a few words, short enough to stand on the title's line: when, or where. */
export interface Problem { id: string; title: string; detail: string }

export interface Patient {
  name: string;
  age: number;
  /** What the visit is about, as the doctor would file it: "Left knee". */
  caseLabel: string;
  /** The body region word of the case, as a doctor says it; the stage zooms when it is spoken. */
  region: string;
  side: "left" | "right";
  /** true while the data is a stand-in; the stage labels it. */
  sample: boolean;
  /** Presenting problems, in the patient's own words. */
  problems: Problem[];
  /** At most two facts under the name. What the visit is about is the stage's title, so it is not repeated here. */
  intake: { label: string; value: string }[];
}
