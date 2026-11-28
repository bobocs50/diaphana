import { useState, type FormEvent } from "react";
import { DataCard, Pill } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import { clock, reportText, type Visit } from "./visit";
import styles from "./Stage.module.css";

export type ReportPhaseProps = {
  patient: Patient;
  visit: Visit;
  date: string;
  /** What can be shown and hidden where the camera is: the knee's groups, or the body's systems. */
  groups: { group: string; count: number; shown: boolean }[];
  onGroup: (group: string) => void;
  /** Whether the visit opened a region to zoom into. */
  canZoom: boolean;
  /** Whether the camera is out on the whole body. */
  zoomedOut: boolean;
  busy: boolean;
  onAsk: (question: string) => void;
  onZoom: (out: boolean) => void;
  onPrev: () => void;
  onClose: () => void;
};

// The Report phase: what the patient takes home. Everything in it was said in the visit; the patient can
// ask more, turn the body, and zoom out.
export function ReportPhase({ patient, visit, date, groups, onGroup, canZoom, zoomedOut, busy, onAsk, onZoom, onPrev, onClose }: ReportPhaseProps) {
  const [question, setQuestion] = useState("");
  const [copied, setCopied] = useState(false);
  const text = reportText(patient, visit, date);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    onAsk(q);
    setQuestion("");
  };
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => setCopied(true));
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = "visit-report.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const lastAnswer = visit.asked[visit.asked.length - 1];
  return (
    <div className={styles.phase}>
      <TopBar patient={patient} label="take-home report" onPrev={onPrev} onClose={onClose} />
      <section className={styles.left} aria-label="Explore">
        <Enter from="left"><h2 className={styles.columnTitle}>Explore</h2></Enter>
        <Enter from="left" order={1}>
          <DataCard>
            <p className={styles.cardNote}>Drag to turn the body, pinch or scroll to zoom, tap a part to see its name.</p>
            <div className={styles.cardActions}>
              <button type="button" className={styles.outlined} aria-pressed={!zoomedOut} disabled={!canZoom} onClick={() => onZoom(false)}>{patient.caseLabel}</button>
              <button type="button" className={styles.outlined} aria-pressed={zoomedOut} onClick={() => onZoom(true)}>Whole body</button>
            </div>
          </DataCard>
        </Enter>
        <Enter from="left" order={2}>
          <DataCard>
            <p className={styles.cardLabel}>{zoomedOut ? "Shown in the body" : "Shown in the knee"}</p>
            <div className={styles.cardActions}>
              {groups.map((g) => (
                <button key={g.group} type="button" className={styles.outlined} aria-pressed={g.shown} onClick={() => onGroup(g.group)}>{g.group} {g.count}</button>
              ))}
            </div>
          </DataCard>
        </Enter>
        {lastAnswer && (
          <Enter from="left" key={visit.asked.length}>
            <DataCard>
              <p className={styles.cardLabel}>{lastAnswer.head}{lastAnswer.sample && <span className={styles.tag}>Sample answer</span>}</p>
              <p className={styles.cardTitle}>{lastAnswer.question}</p>
              <p className={styles.cardNote}>{lastAnswer.body}</p>
              {lastAnswer.askDoctor && <p className={styles.tagLine}>Ask your doctor at the next visit</p>}
            </DataCard>
          </Enter>
        )}
      </section>
      <Enter className={styles.report} from="right" order={1}>
        <DataCard className={styles.reportCard}>
          <p className={styles.cardLabel}>Your visit · {date}{patient.sample && <span className={styles.tag}>Sample</span>}</p>
          <div className={styles.reportScroll}>
            {visit.findings.length > 0 && <h3 className={styles.reportHead}>What your doctor pointed at</h3>}
            {visit.findings.map((f) => <p key={f.id} className={styles.reportLine}><span className={styles.dot} style={{ background: `var(--mark-${f.kind})` }} />{f.label}{f.kind === "damaged" && " · the problem"}{f.note && ` · ${f.note}`}</p>)}
            {visit.facts.length > 0 && <h3 className={styles.reportHead}>In plain words</h3>}
            {visit.facts.map((f) => <p key={f.head} className={styles.reportLine}>{f.head}{f.body && `. ${f.body}`}</p>)}
            <h3 className={styles.reportHead}>What your doctor said</h3>
            {visit.bubbles.length === 0 && <p className={styles.cardNote}>Nothing was recorded in this visit.</p>}
            {visit.bubbles.map((b) => <p key={b.id} className={styles.reportLine}><span className={styles.time}>{clock(b.at)}</span>{b.text}</p>)}
            {visit.asked.some((a) => a.askDoctor) && <h3 className={styles.reportHead}>Questions for your next visit</h3>}
            {visit.asked.filter((a) => a.askDoctor).map((a, i) => <p key={i} className={styles.reportLine}>{a.question}</p>)}
            <p className={styles.tagLine}>Repeats what was said in the visit · not medical advice</p>
          </div>
          <div className={styles.cardActions}>
            <button type="button" className={styles.outlined} onClick={copy}>{copied ? "Copied" : "Copy text"}</button>
            <button type="button" className={styles.outlined} onClick={download}>Download</button>
          </div>
        </DataCard>
      </Enter>
      <Enter className={styles.bottom} order={2}>
        <form className={styles.ask} onSubmit={submit}>
          <input className={styles.askInput} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask your own question" aria-label="Ask your own question" />
          <Pill tone="pale" mark="arrow" type="submit" disabled={busy || !question.trim()}>Ask</Pill>
        </form>
      </Enter>
    </div>
  );
}
