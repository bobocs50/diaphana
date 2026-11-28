// What the doctor starts the visit with: who the patient is and what they came for. No scores, no counts:
// the profile is intake data only (product redirect of 2026-11-28, docs/FRONTEND.md "Redirect").

export interface Problem { id: string; title: string; detail: string }

export interface Patient {
  /** A short key for this sample case; never shown. */
  id: string;
  name: string;
  age: number;
  /** What the visit is about, as the doctor would file it: "Left knee". */
  caseLabel: string;
  /** The body region word of the case, as a doctor says it; the stage zooms when it is spoken. */
  region: string;
  side: "left" | "right";
  /** The region as the routes name it: "left-knee", "lumbar-spine" (docs/CONTRACTS.md "MRI intake"). */
  regionId: string;
  /** Where this patient's scan is served from; its case.json lists the slices. */
  mriBase: string;
  /** Whether there is a front-view drawing of this region for the doctor to mark; without one the visit goes straight to the 3D. */
  drawing: boolean;
  /** true while the data is a stand-in; the stage labels it. */
  sample: boolean;
  /** Presenting problems, in the patient's own words. */
  problems: Problem[];
  intake: { label: string; value: string }[];
  visit: { label: string; value: string }[];
}
