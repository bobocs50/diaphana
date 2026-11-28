import library from "../../../server/treatments/knee.json";

export type TreatmentStep = "quadriceps" | "hamstrings" | "tunnels" | "pass-graft" | "fix-hamstring";
export type AclScene = "tear" | "motion" | TreatmentStep;
export type TreatmentOption = "rehab" | "reconstruction";

export const steps: Record<TreatmentOption, readonly TreatmentStep[]> = {
  rehab: ["quadriceps", "hamstrings"],
  reconstruction: ["tunnels", "pass-graft", "fix-hamstring"],
};
export const stepTitles: Record<TreatmentStep, string> = {
  quadriceps: "Front thigh", hamstrings: "Back thigh", tunnels: "Bone tunnels",
  "pass-graft": "Graft path", "fix-hamstring": "Fixation",
};
export const rehabMuscles = library.groups;
export const reviewPending = library.review.status === "unreviewed";

export function treatmentStep(option: TreatmentOption, id: TreatmentStep) {
  const treatmentId = option === "rehab" ? "acl-rehabilitation" : "acl-reconstruction";
  const step = library.treatments.find(t => t.id === treatmentId)?.steps.find(s => s.id === id);
  if (!step) throw new Error("Missing ACL illustration step: " + id);
  const refs = library.sources as Record<string, { publisher: string; url: string }>;
  return { text: step.text, source: refs[step.claims[0].source] };
}
