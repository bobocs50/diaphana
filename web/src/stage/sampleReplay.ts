// SAMPLE DATA. A recording of the sample visit for the demo: the sample script's sentences, and with them
// what a doctor might mark and show while saying them. Nobody said or did this; a replay of it is labelled
// "Sample". A real visit's own recording replaces it (useRecorder.ts).
import { SYSTEM_LOOK } from "../body3d/atlas";
import { sampleRecording, type SampleCue } from "./recording";
import { SAMPLE_SCRIPT } from "./sample";

/** How fast the sample visit is played: its clock runs at this share of real time. */
export const SAMPLE_PACE = 0.55;

const ACL = "anterior_cruciate_ligament";

export const SAMPLE_CUES: SampleCue[] = [
  // "…a complete tear of the anterior cruciate ligament": marked on the drawing, then the knee opens in 3D on it.
  { when: /complete tear of the anterior cruciate/, after: 0.8, change: { key: "marked", value: [{ part: "anterior-cruciate-ligament", id: ACL }] } },
  { when: /complete tear of the anterior cruciate/, after: 1.6, change: { key: "step", value: "live" } },
  { when: /complete tear of the anterior cruciate/, after: 2, change: { key: "view", value: { parts: [ACL], angle: "front" } } },
  // "…keeps the shin bone from sliding forward": seen from the side, where forward is.
  { when: /keeps the shin bone from sliding/, after: 0.6, change: { key: "view", value: { parts: [ACL, "tibia"], angle: "outer" } } },
  // "It runs from the thigh bone to the shin bone": the muscles and the fat pad are switched off to see it run.
  { when: /runs from the thigh bone to the shin bone/, after: 0.5, change: { key: "hidden", value: [...SYSTEM_LOOK.hidden, "muscle", "fat"] } },
  { when: /can slide forward under the thigh bone/, after: 0.5, change: { key: "view", value: { parts: ["femur", "tibia"], angle: "outer" } } },
  // "The menisci … look fine": from above, where both pads are seen.
  { when: /menisci/, after: 0.5, change: { key: "view", value: { parts: ["medial_meniscus", "lateral_meniscus"], angle: "above" } } },
  // The talk moves on from the knee: everything back on, the whole knee again.
  { when: /treatment is an ACL reconstruction/, after: 0.5, change: { key: "hidden", value: [...SYSTEM_LOOK.hidden] } },
  { when: /treatment is an ACL reconstruction/, after: 0.6, change: { key: "view", value: { parts: [] } } },
];

export const SAMPLE_RECORDING = sampleRecording(SAMPLE_SCRIPT, SAMPLE_PACE, SAMPLE_CUES);
