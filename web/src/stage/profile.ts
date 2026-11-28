// What the Profile phase shows and how its numbers are counted (docs/FRONTEND.md 3.1).

export type TopicStatus = "understood" | "unclear" | "not-opened";

export interface Topic {
  id: string;
  title: string;
  status: TopicStatus;
  /** Explained points the patient has marked as understood, out of `points`. */
  understood: number;
  points: number;
  /** Questions the patient asked about this topic. */
  questions: number;
}

export interface Patient {
  name: string;
  caseLabel: string;
  /** true while the numbers are stand-ins; the stage says so in its mono label. */
  sample: boolean;
  profile: { label: string; value: string }[];
}

export const STATUS_LABEL: Record<TopicStatus, string> = {
  understood: "Understood",
  unclear: "Unclear",
  "not-opened": "Not opened",
};

// The status colours of docs/FRONTEND.md 4, for the rings; the cards read the same values from tokens.css
// (profile.test.ts holds the two together). White is "not opened": no mark yet.
export const STATUS_COLOR: Record<TopicStatus, string> = {
  understood: "#3ddc97",
  unclear: "#f5b82e",
  "not-opened": "#ffffff",
};

export interface ProfileStats {
  understood: number;
  points: number;
  questions: number;
  unclear: Topic[];
}

export function profileStats(topics: readonly Topic[]): ProfileStats {
  return {
    understood: topics.reduce((n, t) => n + t.understood, 0),
    points: topics.reduce((n, t) => n + t.points, 0),
    questions: topics.reduce((n, t) => n + t.questions, 0),
    unclear: topics.filter((t) => t.status === "unclear"),
  };
}

export function questionsLine(n: number): string {
  if (n === 0) return "No questions yet";
  return n === 1 ? "Asked 1 question" : `Asked ${n} questions`;
}

export function unclearLine(n: number): string {
  if (n === 0) return "Nothing to explain again";
  return n === 1 ? "1 topic to explain again" : `${n} topics to explain again`;
}
