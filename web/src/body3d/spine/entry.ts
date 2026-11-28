import type { Explainer } from "../../stage/board";
import type { LibraryEntry, Script } from "../../stage/library";
import { treatmentFor, type Claim, type Choice, type Played, type Step } from "../../stage/treatment";
import type { Finding } from "../../stage/visit";
import { herniatedDisc, lumbarDisc, lumbarLevels, lumbarVertebra, type LumbarMotion } from "./motion";

const bulging = [lumbarDisc(3), lumbarDisc(4)];
export const lumbarContext = [...lumbarLevels.map((_, index) => lumbarVertebra(index)), ...lumbarLevels.map((_, index) => lumbarDisc(index)), "sacrum"];
export const spineFindings: Finding[] = [
  { id: herniatedDisc, label: "L3-L4 disc", pack: "body", kind: "damaged", note: "Herniation" },
  { id: bulging[0], label: "L4-L5 disc", pack: "body", kind: "important", note: "Bulging" },
  { id: bulging[1], label: "L5-S1 disc", pack: "body", kind: "important", note: "Bulging" },
];

const grading: Claim = {
  id: "spider-patient-4", publisher: "van der Graaf et al.", title: "SPIDER radiological gradings, patient 4", year: 2023,
  url: "https://zenodo.org/records/10159290/files/radiological_gradings.csv?download=1", quote: "Disc herniation",
};
const flexion: Claim = {
  id: "lumbar-flexion", publisher: "Nagel et al.", title: "Quantification of continuous in vivo flexion-extension kinematics and intervertebral strains", year: 2014,
  url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3960416/", quote: "performed lumbar flexion and extension back to neutral",
};
function step(id: string, text: string, partIds: string[], claim: Claim, motion?: LumbarMotion): Step {
  return { id, text, partIds, actions: motion ? [{ do: "move", motion }] : [], claims: [claim], variant: null, varies: null };
}

const problemSteps = [
  step("hernia", "The MRI shows a herniation at L3-L4. The red fragment shows where disc material can extend.", [herniatedDisc], grading, "herniate"),
  step("bulging", "The two discs below it, L4-L5 and L5-S1, are graded as bulging.", bulging, { ...grading, quote: "Disc bulging" }),
  step("bend-before-treatment", "As the model bends, the red fragment stays with the disc next to the nerve.", [herniatedDisc], flexion, "bend-with-fragment"),
];

function walkthrough(steps: Step[]): Script {
  return { steps, shots: steps.map((_, index) => ({ index, view: "stage", mode: "healthy" })) };
}

export const spineEntry: LibraryEntry<Choice | null> = {
  id: "lumbar-disc-herniation", region: "lumbar spine", owner: "Amina and Vitor",
  words: /\b(?:herniat\w*|slipped disc)\b/i, parts: [herniatedDisc],
  problem: async () => walkthrough(problemSteps),
  // Only an option the doctor named plays, by voice or by its own button: unnamed, nothing does, so the
  // operation is never the default (D-028).
  treatment: async (named) => {
    const choice = named?.treatment === "lumbar-exercise" || named?.treatment === "lumbar-microdiscectomy" ? named : null;
    return { choice, script: walkthrough(choice ? (await treatmentFor(choice))?.steps ?? [] : []) };
  },
};

export function spineMotionFor(step: Step | null | undefined): LumbarMotion | null {
  const motion = step?.actions.find((action) => action.do === "move" || action.do === "flex")?.motion;
  return motion === "herniate" || motion === "remove" || motion === "bend-with-fragment" || motion === "bend" ? motion : null;
}

export function spineBoardMotion(boardKey: string | undefined, at: number, treatment: Played | null): LumbarMotion | null {
  if (boardKey === "lumbar-care") return spineMotionFor(treatment?.steps[at]);
  return boardKey === "lumbar-mri" ? spineMotionFor(problemSteps[at]) : null;
}

export function spineBoard(treatment?: Played): Explainer {
  const id = treatment ? "lumbar-care" : "lumbar-mri";
  const title = treatment?.title ?? "The lumbar MRI";
  const steps = treatment?.steps ?? problemSteps;
  return { key: id, title, headline: title, steps: steps.map(({ text, partIds }) => ({ text, partIds })),
    partIds: steps.flatMap((s) => s.partIds), source: "demo", askDoctor: false };
}
