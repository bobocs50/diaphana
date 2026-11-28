// SAMPLE DATA. Maria is not a real patient and none of this is medical fact: the statuses, counts and
// profile values are stand-ins until the Home phase logs real events (docs/FRONTEND.md 3.1). The stage
// labels them "sample" wherever they show (AGENTS.md).
import type { Patient, Topic } from "./profile";

export const SAMPLE_PATIENT: Patient = {
  name: "Maria",
  caseLabel: "Left knee",
  sample: true,
  profile: [
    { label: "Age", value: "34" },
    { label: "Height", value: "168 cm" },
    { label: "Sport", value: "Football" },
  ],
};

// The four topic titles of docs/FRONTEND.md 3.1. "points" counts the things the doctor explained in a topic;
// the split below adds up to that section's sample numbers: understood 3 / 5, questions 6, unclear: surgery.
export const SAMPLE_TOPICS: Topic[] = [
  { id: "acl-tear", title: "ACL tear", status: "understood", understood: 1, points: 1, questions: 2 },
  { id: "meniscus", title: "Meniscus", status: "understood", understood: 1, points: 1, questions: 1 },
  { id: "surgery-or-physio", title: "Surgery or physio", status: "unclear", understood: 1, points: 2, questions: 3 },
  { id: "recovery", title: "Recovery", status: "not-opened", understood: 0, points: 1, questions: 0 },
];
