import type { Explainer } from "../../stage/board";
import type { LibraryEntry, Script } from "../../stage/library";
import type { Claim, Step } from "../../stage/treatment";
import type { Finding } from "../../stage/visit";

const levels = ["first", "second", "third", "fourth", "fifth"];
const discs = levels.map((level) => `intervertebral_disk_of_${level}_lumbar_vertebra`);
const [herniated, ...bulging] = discs.slice(2);
export const lumbarContext = [...levels.map((level) => `${level}_lumbar_vertebra`), ...discs, "sacrum"];
export const spineFindings: Finding[] = [
  { id: herniated, label: "L3-L4 disc", pack: "body", kind: "damaged", note: "Herniation" },
  { id: bulging[0], label: "L4-L5 disc", pack: "body", kind: "important", note: "Bulging" },
  { id: bulging[1], label: "L5-S1 disc", pack: "body", kind: "important", note: "Bulging" },
];

const grading: Claim = {
  id: "spider-patient-4", publisher: "van der Graaf et al.", title: "SPIDER radiological gradings, patient 4", year: 2023,
  url: "https://zenodo.org/records/10159290/files/radiological_gradings.csv", quote: "Disc herniation",
};
const activity: Claim = {
  id: "nice-ng59-activity", publisher: "NICE", title: "Low back pain and sciatica, recommendation 1.2.1", year: 2016,
  url: "https://www.nice.org.uk/guidance/ng59/chapter/Recommendations#non-pharmacological-interventions",
  quote: "encouragement to continue with normal activities",
};
const exercise: Claim = {
  ...activity, id: "nice-ng59-exercise", title: "Low back pain and sciatica, recommendation 1.2.2",
  quote: "Take people's specific needs, preferences and capabilities into account",
};

function step(id: string, text: string, partIds: string[], claim: Claim): Step {
  return { id, text, partIds, actions: [], claims: [claim], variant: null, varies: null };
}

const problemSteps = [
  step("hernia", "The sample MRI grades the L3-L4 disc as herniated.", [herniated], grading),
  step("bulging", "The two discs below it, L4-L5 and L5-S1, are graded as bulging.", bulging, { ...grading, quote: "Disc bulging" }),
];
const treatmentSteps = [
  step("activity", "An example of non-surgical care is staying active with advice tailored to what the person can do.", [herniated], activity),
  step("exercise", "A clinician can help choose an exercise programme that suits the person's needs, preferences and abilities.", [], exercise),
];

function walkthrough(steps: Step[]): Script {
  return { steps, shots: steps.map((_, index) => ({ index, view: "stage", mode: "healthy" })) };
}

export const spineEntry: LibraryEntry = {
  id: "lumbar-disc-herniation", region: "lumbar spine", owner: "Amina and Vitor",
  words: /\b(?:herniat\w*|slipped disc)\b/i, parts: [herniated],
  problem: async () => walkthrough(problemSteps),
  treatment: async () => ({ choice: { treatment: "lumbar-exercise", variant: null, heard: null }, script: walkthrough(treatmentSteps) }),
};

export function spineBoard(treatment: boolean): Explainer {
  const id = treatment ? "lumbar-care" : "lumbar-mri";
  const title = treatment ? "Example care option" : "The lumbar MRI";
  const steps = treatment ? treatmentSteps : problemSteps;
  return { key: id, title, headline: title, steps: steps.map(({ text, partIds }) => ({ text, partIds })),
    partIds: steps.flatMap((s) => s.partIds), source: "demo", askDoctor: false };
}
