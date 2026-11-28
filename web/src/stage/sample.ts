// SAMPLE DATA. Maria is not a real patient. Her intake data and complaints are stand-ins for what a
// practice would have on file, and the doctor's words are the knee script the transcript lane wrote for
// its own test page (web/src/live/live.js, SCRIPTS.knee), cut into sentences with made-up times. The tear
// is called complete, not partial, because the sample scan she brings shows a full-thickness ACL rupture
// (web/public/samples/mri/knee-acl-left/case.json). Nothing here is a medical fact added by the frontend;
// the stage labels all of it "sample" (AGENTS.md).
import type { Patient } from "./profile";

export const SAMPLE_PATIENT: Patient = {
  id: "knee",
  name: "Maria",
  age: 34,
  caseLabel: "Left knee",
  region: "knee",
  side: "left",
  regionId: "left-knee",
  mriBase: "/samples/mri/knee-acl-left/",
  drawing: true,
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

// SAMPLE DATA, second case. Jonas is not a real patient either: his intake data and complaints are stand-ins.
// His scan is real and public: patient 4 of the SPIDER lumbar spine dataset (CC BY 4.0, case.json has the
// credit). It is the one scan here that an AI pre-read looks at (D-027), because we hold the whole volume
// for it. The doctor's sentences say what that dataset's radiologists graded for this patient: a herniated
// disc at L3-L4, bulging at L4-L5 and L5-S1, nothing graded above. Nothing else is claimed.
export const SPINE_PATIENT: Patient = {
  id: "spine",
  name: "Jonas",
  age: 47,
  caseLabel: "Lower back",
  region: "lumbar spine",
  side: "left",
  regionId: "lumbar-spine",
  mriBase: "/samples/mri/spine-spider-4/",
  drawing: false,
  sample: true,
  problems: [
    { id: "pain", title: "Lower back pain", detail: "For some months, worse after sitting" },
    { id: "stiff", title: "Stiff in the morning", detail: "Eases after moving about" },
  ],
  intake: [
    { label: "Age", value: "47" },
    { label: "Height", value: "181 cm" },
    { label: "Work", value: "Warehouse" },
  ],
  visit: [
    { label: "Reason", value: "MRI result talk" },
    { label: "Region", value: "Lower back" },
  ],
};

export const SPINE_SCRIPT: { at: number; text: string }[] = [
  { at: 1, text: "Hello, thanks for coming in." },
  { at: 4, text: "So I have looked at the MRI of your lower back." },
  { at: 8, text: "The disc between your third and fourth lumbar vertebrae, L3-L4, is herniated." },
  { at: 15, text: "The two discs below it, L4-L5 and L5-S1, are bulging." },
  { at: 22, text: "The discs above look fine." },
];

/** The sample cases the stage can open, each with the visit that plays for it. */
export const SAMPLES: { patient: Patient; script: { at: number; text: string }[] }[] = [
  { patient: SAMPLE_PATIENT, script: SAMPLE_SCRIPT },
  { patient: SPINE_PATIENT, script: SPINE_SCRIPT },
];
