import { useMemo } from "react";
import { Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { digestOf, type Summary, type Topic } from "./summary";
import { TopBar } from "./TopBar";
import { suggestionsFor, type Visit } from "./visit";
import { VisitChat, type Turn } from "./VisitChat";
import chat from "./Chat.module.css";
import styles from "./Stage.module.css";

export type ReportPhaseProps = {
  patient: Patient;
  visit: Visit;
  date: string;
  /** The server's summary of this visit; null while it is being written or when there is none. */
  summary: Summary | null;
  summaryLoading: boolean;
  /** What was asked and tapped so far, in order. */
  turns: readonly Turn[];
  /** The question being answered right now. */
  pending: string | null;
  draft: string;
  /** The turn whose sketch is on the board in the scene. */
  onBoard: number | null;
  /** Whether there is a way back to offer: a board is up, or the camera has been moved off the knee. */
  away: boolean;
  /** Whether the knee is pulled apart. */
  open: boolean;
  onDraft: (text: string) => void;
  onAsk: (question: string) => void;
  onTopic: (topic: Topic) => void;
  onSketch: (turn: Turn) => void;
  onBack: () => void;
  onOpen: (open: boolean) => void;
  onPrev: () => void;
  onClose: () => void;
};

// The Report phase: what the patient takes home. The knee keeps the left two thirds; on the right the visit
// is a chat that starts with its summary and the doctor's words, and goes on with what the patient asks.
// Each answer is also sketched on a board that stands beside the knee. Every sentence was said in the
// visit or comes from the server's answer to it (R3).
export function ReportPhase({ patient, visit, date, summary, summaryLoading, turns, pending, draft, onBoard, away, open, onDraft, onAsk, onTopic, onSketch, onBack, onOpen, onPrev, onClose }: ReportPhaseProps) {
  const digest = useMemo(() => digestOf(summary, visit), [summary, visit]);
  const suggestions = useMemo(() => suggestionsFor(visit), [visit]);
  return (
    <div className={`${styles.phase} ${chat.report}`}>
      <TopBar patient={patient} label="take-home report" back={{ label: "Back to visit", onClick: onPrev }} primary={{ label: "End visit", onClick: onClose }} />
      <VisitChat
        date={date}
        digest={digest}
        loading={summaryLoading}
        bubbles={visit.bubbles}
        turns={turns}
        pending={pending}
        suggestions={suggestions}
        draft={draft}
        onBoard={onBoard}
        onDraft={onDraft}
        onAsk={onAsk}
        onTopic={onTopic}
        onSketch={onSketch}
      />
      <Enter className={chat.tools} order={2}>
        {away && <Pill tone="glass" onClick={onBack}>Back to knee</Pill>}
        <Pill tone="glass" aria-pressed={open} onClick={() => onOpen(!open)}>{open ? "Close the knee" : "Open up the knee"}</Pill>
      </Enter>
    </div>
  );
}
