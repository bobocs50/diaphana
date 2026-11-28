import { DataCard, Pill, SegmentBar } from "../kit";
import { Enter } from "./Enter";
import { STATUS_LABEL, profileStats, questionsLine, unclearLine, type Patient, type Topic, type TopicStatus } from "./profile";
import styles from "./Stage.module.css";

// Live is the next build step (docs/FRONTEND.md 10): until then its ways in are shown but cannot be pressed.
const NOT_YET = "The live visit arrives with the next build step";

function StatusMark({ status }: { status: TopicStatus }) {
  if (status === "unclear") {
    return (
      <svg className={styles.markUnclear} viewBox="0 0 10 9" width="10" height="9" aria-hidden="true">
        <path d="M5 0.6 9.6 8.6H0.4Z" fill="currentColor" />
      </svg>
    );
  }
  return <span className={status === "understood" ? styles.markUnderstood : styles.markNotOpened} aria-hidden="true" />;
}

function TopicCard({ topic, selected, onPoint, onSelect }: { topic: Topic; selected: boolean; onPoint: (id: string | null) => void; onSelect: () => void }) {
  return (
    <DataCard
      as="button"
      dashed={topic.status === "not-opened"}
      selected={selected}
      aria-pressed={selected}
      className={styles.topic}
      onClick={onSelect}
      onPointerEnter={() => onPoint(topic.id)}
      onPointerLeave={() => onPoint(null)}
      onFocus={() => onPoint(topic.id)}
      onBlur={() => onPoint(null)}
    >
      <span className={styles.topicTitle}>{topic.title}</span>
      <span className={styles.topicRow}>
        <span className={styles.status}><StatusMark status={topic.status} />{STATUS_LABEL[topic.status]}</span>
        <span className={styles.count}>{topic.understood} / {topic.points}</span>
      </span>
      <span className={styles.topicFoot}>{questionsLine(topic.questions)}</span>
      <SegmentBar total={topic.points} filled={topic.understood} tone={topic.status === "unclear" ? "unclear" : "white"} label="points understood" />
    </DataCard>
  );
}

export type ProfilePhaseProps = {
  patient: Patient;
  topics: readonly Topic[];
  /** The topic that stays selected. */
  topic: string | null;
  onTopic: (id: string | null) => void;
  /** The topic under the pointer or the keyboard focus, for the ring to follow; null when none. */
  onPoint: (id: string | null) => void;
  onBack: () => void;
};

// The Profile phase (docs/FRONTEND.md 3.1, frontend_references/16): name and case on top, topic cards left,
// numbers right, the ways into the visit at the bottom. The body in the middle belongs to the stage.
export function ProfilePhase({ patient, topics, topic, onTopic, onPoint, onBack }: ProfilePhaseProps) {
  const stats = profileStats(topics);
  const toggle = (id: string) => onTopic(topic === id ? null : id);
  return (
    <div className={styles.profile}>
      <header className={styles.top}>
        <Enter className={styles.topLeft}>
          <Pill tone="dark" mark="square" onClick={onBack}>Prev</Pill>
          <Pill tone="pale" mark="arrow" disabled title={NOT_YET}>Next</Pill>
        </Enter>
        <Enter className={styles.heading} order={1}>
          <h1 className={styles.title}>
            {patient.name}
            <span className={styles.titleCase}> · {patient.caseLabel}</span>
          </h1>
          {patient.sample && <p className={styles.sampleLabel}>Sample patient · sample numbers</p>}
        </Enter>
        <Enter className={styles.topRight}>
          <Pill tone="white" mark="square" onClick={onBack}>Close</Pill>
        </Enter>
      </header>

      <section className={styles.left} aria-label={`Topics: ${patient.caseLabel}`}>
        <Enter from="left"><h2 className={styles.columnTitle}>{patient.caseLabel}</h2></Enter>
        {topics.map((t, i) => (
          <Enter key={t.id} from="left" order={i + 1}>
            <TopicCard topic={t} selected={topic === t.id} onPoint={onPoint} onSelect={() => toggle(t.id)} />
          </Enter>
        ))}
      </section>

      <section className={styles.right} aria-label="Numbers">
        <Enter from="right" order={1}>
          <DataCard>
            <p className={styles.statLabel}>Understood</p>
            <p className={styles.big}>{stats.understood} / {stats.points}</p>
            <SegmentBar total={stats.points} filled={stats.understood} label="points understood" />
          </DataCard>
        </Enter>
        <Enter from="right" order={2}>
          <DataCard>
            <p className={styles.statLabel}>Questions</p>
            <p className={styles.big}>{stats.questions}</p>
          </DataCard>
        </Enter>
        <Enter from="right" order={3}>
          <DataCard>
            <p className={styles.statLabel}>Still unclear</p>
            <p className={styles.statNote}>{unclearLine(stats.unclear.length)}</p>
            {stats.unclear.map((t) => (
              <div key={t.id} className={styles.unclearRow}>
                <span>{t.title}</span>
                <button type="button" className={styles.outlined} aria-pressed={topic === t.id} onClick={() => toggle(t.id)}>Explain</button>
              </div>
            ))}
          </DataCard>
        </Enter>
        <Enter from="right" order={4}>
          <DataCard>
            <p className={styles.statLabel}>
              Profile
              {patient.sample && <span className={styles.tag}>Sample</span>}
            </p>
            <dl className={styles.facts}>
              {patient.profile.map((row) => (
                <div key={row.label} className={styles.fact}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </DataCard>
        </Enter>
      </section>

      <Enter className={styles.bottom} order={5}>
        <Pill tone="white" mark="dot" disabled title={NOT_YET}>Start live visit</Pill>
        <Pill tone="glass" disabled title={NOT_YET}>I have my MRI report</Pill>
      </Enter>
    </div>
  );
}
