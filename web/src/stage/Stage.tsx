import { useMemo, useReducer, useState } from "react";
import { AnimatePresence } from "motion/react";
import { StageBody, type RingSpec } from "../body3d/StageBody";
import { INITIAL, reduce } from "./machine";
import { STATUS_COLOR } from "./profile";
import { ProfilePhase } from "./ProfilePhase";
import { SAMPLE_PATIENT, SAMPLE_TOPICS } from "./sample";
import { VisitMenu } from "./VisitMenu";
import styles from "./Stage.module.css";

// The whole product is this one stage (docs/FRONTEND.md 2): the field and the body stay, the phase changes
// what stands around them. No routes, no links.
export function Stage() {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const [pointed, setPointed] = useState<string | null>(null);
  const [credit, setCredit] = useState<string | null>(null);
  const patient = SAMPLE_PATIENT;
  const topics = SAMPLE_TOPICS;
  const rings = useMemo<RingSpec[]>(() => topics.map((t) => ({ id: t.id, color: STATUS_COLOR[t.status] })), [topics]);
  const inProfile = state.phase === "profile";

  return (
    <main className={styles.stage} data-phase={state.phase}>
      <div className={styles.field} aria-hidden="true">
        <span className={styles.blobLight} />
        <span className={styles.blobDeep} />
        <span className={styles.blobTop} />
      </div>
      <StageBody className={styles.body} formed={inProfile} rings={rings} focus={inProfile ? (pointed ?? state.topic) : null} onCredit={setCredit} />
      <AnimatePresence mode="wait">
        {inProfile ? (
          <ProfilePhase
            key="profile"
            patient={patient}
            topics={topics}
            topic={state.topic}
            onTopic={(id) => dispatch({ type: "topic", id })}
            onPoint={setPointed}
            onBack={() => {
              setPointed(null);
              dispatch({ type: "back" });
            }}
          />
        ) : (
          <VisitMenu
            key="menu"
            patient={patient}
            doctorSpeaks={state.doctorSpeaks}
            patientReads={state.patientReads}
            focused={state.menuRow}
            onFocus={(row) => dispatch({ type: "menu.focus", row })}
            onTake={(row) => dispatch({ type: "menu.take", row })}
          />
        )}
      </AnimatePresence>
      {credit && <p className={styles.credit}>Anatomy: {credit}</p>}
    </main>
  );
}
