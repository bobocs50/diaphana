// SAMPLE DATA. Maria is not a real patient. Her intake data and complaints are stand-ins for what a
// practice would have on file, and the doctor's words are the knee script the transcript lane wrote for
// its own test page (web/src/live/live.js, SCRIPTS.knee), cut into sentences with made-up times. The tear
// is called complete, not partial, because the sample scan she brings shows a full-thickness ACL rupture
// (web/public/samples/mri/knee-acl-left/case.json). Nothing here is a medical fact added by the frontend;
// the stage labels all of it "sample" (AGENTS.md).
import type { Patient } from "./profile";

export const SAMPLE_PATIENT: Patient = {
  name: "Maria",
  age: 34,
  caseLabel: "Left knee",
  region: "knee",
  side: "left",
  sample: true,
  problems: [
    { id: "pain", title: "Knee pain", detail: "Left knee, since a twist at football" },
    { id: "unstable", title: "Knee gives way", detail: "Feels unstable on stairs" },
  ],
  intake: [
    { label: "Age", value: "34" },
    { label: "Height", value: "168 cm" },
    { label: "Sport", value: "Football" },
  ],
  visit: [
    { label: "Reason", value: "MRI result talk" },
    { label: "Region", value: "Left knee" },
  ],
};

/**
 * SAMPLE. The six-digit code a visit is opened with. A real one is texted to the patient's phone
 * (docs/CONTRACTS.md "Phone code"); the stage has no phone number to text, so the demo uses this fixed one
 * and labels it.
 */
export const SAMPLE_VISIT_CODE = "123456";

/** Seconds into the visit, and what the doctor says then. */
export const SAMPLE_SCRIPT: { at: number; text: string }[] = [
  { at: 1, text: "Hello, thanks for coming in." },
  { at: 4, text: "So I have looked at your MRI." },
  { at: 8, text: "Your left knee has a complete tear of the anterior cruciate ligament, the ACL." },
  { at: 15, text: "That is the band inside the knee that keeps the shin bone from sliding forward." },
  { at: 22, text: "The menisci look fine." },
];
