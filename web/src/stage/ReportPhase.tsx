import { useMemo, useState, type FormEvent } from "react";
import { DataCard, Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { SlideDeck } from "./SlideDeck";
import { deckOf, type Summary } from "./slides";
import { TopBar } from "./TopBar";
import type { Visit } from "./visit";
import report from "./Report.module.css";
import styles from "./Stage.module.css";

export type ReportPhaseProps = {
  patient: Patient;
  visit: Visit;
  date: string;
  /** The server's summary of this visit; null while it is being written or when there is none. */
  summary: Summary | null;
  summaryLoading: boolean;
  /** What can be shown and hidden where the camera is: the knee's groups, or the body's systems. */
  groups: { group: string; count: number; shown: boolean }[];
  onGroup: (group: string) => void;
  /** Whether the camera is out on the whole body. */
  zoomedOut: boolean;
  busy: boolean;
  onAsk: (question: string) => void;
  onZoom: (out: boolean) => void;
  /** The slide on the board changed: the structures it is about, or the Explore step. */
  onStep: (partIds: string[], explore: boolean) => void;
  onPrev: () => void;
  onClose: () => void;
};

// The Report phase: what the patient takes home. The visit is told again as a few slides beside the body,
// each pointing at the structure it is about; the last step lets the patient look around alone, and the
// ask box is there throughout. Every sentence was said in the visit (R3).
export function ReportPhase({ patient, visit, date, summary, summaryLoading, groups, onGroup, zoomedOut, busy, onAsk, onZoom, onStep, onPrev, onClose }: ReportPhaseProps) {
  const [question, setQuestion] = useState("");
  const deck = useMemo(() => deckOf(summary, visit), [summary, visit]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    onAsk(q);
    setQuestion("");
  };
  const lastAnswer = visit.asked[visit.asked.length - 1];
  return (
    <div className={`${styles.phase} ${report.report}`}>
      <TopBar patient={patient} label="take-home report" back={{ label: "Back to visit", onClick: onPrev }} primary={{ label: "End visit", onClick: onClose }} />
      <SlideDeck
        deck={deck}
        loading={summaryLoading}
        bubbles={visit.bubbles}
        findings={visit.findings}
        date={date}
        caseLabel={patient.caseLabel}
        groups={groups}
        onGroup={onGroup}
        zoomedOut={zoomedOut}
        onZoom={onZoom}
        onStep={onStep}
      />
      {lastAnswer && (
        <section className={report.aside} aria-label="Your question">
          <Enter from="left" key={visit.asked.length}>
            <DataCard>
              <p className={styles.cardLabel}>{lastAnswer.head}{lastAnswer.sample && <span className={styles.tag}>Sample answer</span>}</p>
              <p className={styles.cardTitle}>{lastAnswer.question}</p>
              <p className={styles.cardNote}>{lastAnswer.body}</p>
              {lastAnswer.askDoctor && <p className={styles.tagLine}>Ask your doctor at the next visit</p>}
            </DataCard>
          </Enter>
        </section>
      )}
      <Enter className={styles.bottom} order={2}>
        <form className={styles.ask} onSubmit={submit}>
          <input className={styles.askInput} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask your own question" aria-label="Ask your own question" />
          <Pill tone="white" type="submit" disabled={busy || !question.trim()}>Ask</Pill>
        </form>
      </Enter>
    </div>
  );
}
