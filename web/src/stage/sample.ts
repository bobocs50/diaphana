// SAMPLE DATA. Maria is not a real patient. Her intake data and complaints are stand-ins for what a
// practice would have on file, and the doctor's words are the knee script the transcript lane wrote for
// its own test page (web/src/live/live.js, SCRIPTS.knee), cut into sentences with made-up times. The tear
// is called complete, not partial, because the sample scan she brings shows a full-thickness ACL rupture
// (web/public/samples/mri/knee-acl-left/case.json).
//
// The sample visit is a whole take-home on its own (captain, 2026-11-28), so the demo works without a
// model and without playing the visit: a longer script, its summary, two questions kept for the doctor,
// and four explanations ready to be drawn. Their wording is taken from sample texts the team already
// wrote, and says nothing else: the knee script above, and the server's sample record
// (server/routes/record.mjs: where the ACL runs, what the menisci are, why the knee gives way). The case
// is the captain's: left knee, complete ACL tear, menisci intact, the treatment left open until the next
// visit. No treatment, number or outlook is named anywhere. The stage labels all of it "sample" (AGENTS.md).
import { KNEE_IDS } from "../body3d/atlas";
import type { Patient } from "./profile";
import type { Summary } from "./summary";
import type { BoardStep } from "./visit";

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
  { at: 14, text: "That is the band inside the knee that keeps the shin bone from sliding forward." },
  { at: 19, text: "It runs from the thigh bone to the shin bone." },
  { at: 24, text: "Without it the shin bone can slide forward under the thigh bone, so the knee can give way when you turn." },
  { at: 31, text: "The menisci, the two C-shaped pads of cartilage between the thigh bone and the shin bone, look fine." },
  // SAMPLE (captain, 2026-11-28): Maria's visit includes the reconstruction. The second sentence is the treatment
  // script's own summary (server/treatments/knee.json, acl-reconstruction); the first and third only name the
  // treatment and the graft the script calls "Hamstring tendon". Sample wording, to be read by the team before it ships.
  { at: 38, text: "The treatment is an ACL reconstruction." },
  { at: 42, text: "The torn ligament is replaced with a graft, a piece of tendon, placed where the ACL was." },
  { at: 48, text: "The graft comes from your hamstring tendon." },
  { at: 53, text: "Write down your questions, and bring them along." },
];

const ACL = "anterior_cruciate_ligament";
const MENISCI = ["medial_meniscus", "lateral_meniscus"];

/** SAMPLE. What the take-home shows for the sample visit when no model has summarised it. */
export const SAMPLE_VISIT: { summary: Summary; forDoctor: string[] } = {
  summary: {
    have: ["A complete tear of the anterior cruciate ligament, the ACL, in your left knee.", "Your menisci look fine."],
    next: ["The torn ligament is replaced with a graft, a piece of tendon, placed where the ACL was."],
    watch: ["Your knee can give way when you turn."],
    sections: [
      { from: 8, to: 8, title: "What the MRI shows", said: "Your left knee has a complete tear of the anterior cruciate ligament, the ACL.", partIds: [ACL] },
      { from: 14, to: 19, title: "What the ACL does", said: "The ACL is the band inside the knee that keeps the shin bone from sliding forward. It runs from the thigh bone to the shin bone.", partIds: [ACL, "tibia", "femur"] },
      { from: 24, to: 24, title: "Why the knee gives way", said: "Without the ACL the shin bone can slide forward under the thigh bone, so the knee can give way when you turn.", partIds: [ACL, "tibia"] },
      { from: 31, to: 31, title: "The menisci", said: "The menisci, the two C-shaped pads of cartilage between the thigh bone and the shin bone, look fine.", partIds: MENISCI },
    ],
  },
  // What the visit left open, in the words patients ask it (docs/FRONTEND.md 3.4).
  forDoctor: ["Will it heal by itself?", "Do I need surgery?"],
};

/** One explanation of the sample visit, ready to be drawn: the question it answers, and its boxes. */
export interface SampleExplanation {
  question: string;
  headline: string;
  steps: BoardStep[];
  /** The words by which a question in the patient's own words is taken to ask this. */
  asks: RegExp;
}

/**
 * SAMPLE. The explanations the deck can draw for the sample visit without a model. Each box restates
 * something the sample doctor says above, in the same words where it can.
 */
export const SAMPLE_EXPLANATIONS: SampleExplanation[] = [
  {
    question: "What are the menisci?",
    headline: "Your menisci",
    asks: /\bmenisc/i,
    steps: [
      { text: "The menisci are two C-shaped pads of cartilage.", partIds: MENISCI },
      { text: "They sit between the thigh bone and the shin bone.", partIds: [...MENISCI, "femur", "tibia"] },
      { text: "In your knee they look fine.", partIds: MENISCI },
    ],
  },
  {
    question: "Why does my knee give way?",
    headline: "Why the knee gives way",
    asks: /\bgiv(e|es|ing) way\b|\bunstable\b|\bbuckl/i,
    steps: [
      { text: "The ACL keeps the shin bone from sliding forward.", partIds: [ACL, "tibia"] },
      { text: "In your left knee it is completely torn.", partIds: [ACL] },
      { text: "Without it the shin bone can slide forward under the thigh bone, so the knee can give way when you turn.", partIds: ["tibia", "femur"] },
    ],
  },
  {
    question: "What happens next?",
    headline: "What happens next",
    asks: /\bwhat happens next\b|\bwhat is next\b|\bnext steps?\b/i,
    steps: [
      { text: "Your left knee has a complete tear of the ACL.", partIds: [ACL] },
      { text: "The menisci look fine.", partIds: MENISCI },
      { text: "The torn ligament is replaced with a graft, a piece of tendon, placed where the ACL was.", partIds: [ACL] },
    ],
  },
  {
    question: "What is the ACL?",
    headline: "Your ACL",
    asks: /\bacl\b|\bcruciate\b/i,
    steps: [
      { text: "The ACL is a band inside the knee.", partIds: [ACL] },
      { text: "It runs from the thigh bone to the shin bone.", partIds: [ACL, "femur", "tibia"] },
      { text: "It keeps the shin bone from sliding forward.", partIds: [ACL, "tibia"] },
      { text: "In your left knee it is completely torn.", partIds: [ACL] },
    ],
  },
];

/** The questions the ask box offers for the sample visit, in the order a patient meets them. */
export const SAMPLE_QUESTIONS = ["What is the ACL?", "Why does my knee give way?", "What are the menisci?", "What happens next?"];

/**
 * Whether what is on the stage is the sample visit: nothing was said at all, or only sentences of the
 * sample script, in its order (played to the end or stopped on the way). A visit with a word of anyone's
 * own in it is not: the sample's summary and explanations are about Maria's case and nothing else.
 */
export function isSampleVisit(bubbles: readonly { text: string }[]): boolean {
  return bubbles.every((b, i) => b.text === SAMPLE_SCRIPT[i]?.text);
}

/** The sample explanation a question asks for, if there is one: by its own wording first, then by its words. */
export function sampleExplanation(question: string): SampleExplanation | null {
  const q = question.trim().toLowerCase();
  return SAMPLE_EXPLANATIONS.find((e) => e.question.toLowerCase() === q) ?? SAMPLE_EXPLANATIONS.find((e) => e.asks.test(question)) ?? null;
}

/** Every structure the sample names is one of the knee pack's: checked where the data is, so a typo cannot ship. */
export const SAMPLE_PART_IDS_KNOWN = [...SAMPLE_VISIT.summary.sections.flatMap((x) => x.partIds), ...SAMPLE_EXPLANATIONS.flatMap((e) => e.steps.flatMap((x) => x.partIds))].every((id) => KNEE_IDS.has(id));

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

// SAMPLE DATA, third case. Alex is not a real patient: the intake data and complaints are stand-ins. The scan
// is real: volume 482432-6 of the KneeMRI dataset (Rijeka), which its radiologists labelled as a completely
// ruptured ACL. It is the scan the knee reader looks at (D-027). Five of its slices are shown unchanged, with
// the dataset's credit, for this non-commercial demo (Q-015, Vitor's decision). The dataset does not say in a
// form we could check which knee it is: "right" here belongs to the stand-in patient, not to the scan.
export const SCAN_KNEE_PATIENT: Patient = {
  id: "knee-scan",
  name: "Alex",
  age: 29,
  caseLabel: "Right knee",
  region: "knee",
  side: "right",
  regionId: "right-knee",
  mriBase: "/samples/mri/knee-kneemri-482432/",
  drawing: true,
  sample: true,
  problems: [
    { id: "pain", title: "Knee pain", detail: "Right knee, since a fall while skiing" },
    { id: "unstable", title: "Knee gives way", detail: "When turning on the leg" },
  ],
  intake: [
    { label: "Age", value: "29" },
    { label: "Height", value: "176 cm" },
    { label: "Sport", value: "Skiing" },
  ],
  visit: [
    { label: "Reason", value: "MRI result talk" },
    { label: "Region", value: "Right knee" },
  ],
};

export const SCAN_KNEE_SCRIPT: { at: number; text: string }[] = [
  { at: 1, text: "Hello, thanks for coming in." },
  { at: 4, text: "So I have looked at the MRI of your right knee." },
  { at: 8, text: "The anterior cruciate ligament, the ACL, is completely torn." },
  { at: 15, text: "That is the band inside the knee that keeps the shin bone from sliding forward." },
];

/** The sample cases the stage can open, each with the visit that plays for it. */
export const SAMPLES: { patient: Patient; script: { at: number; text: string }[] }[] = [
  { patient: SAMPLE_PATIENT, script: SAMPLE_SCRIPT },
  { patient: SPINE_PATIENT, script: SPINE_SCRIPT },
  { patient: SCAN_KNEE_PATIENT, script: SCAN_KNEE_SCRIPT },
];
