import { AnimatePresence, motion } from "motion/react";
import { GlassList, Pill } from "../kit";
import { Enter } from "./Enter";
import { findingRows } from "./findingRows";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import type { Visit } from "./visit";
import styles from "./Stage.module.css";

/** The two parts of the live visit (docs/FRONTEND.md "Two parts: Problem, then Treatment"). */
export type LivePart = "problem" | "treatment";
/** What the knee shows in the treatment part: the steps in the stage's knee, or the drag with the new ligament. */
export type TreatmentView = "steps" | "drag";
/** Where a part's animation is: not played yet, playing, or played (and can be played again). */
export type AnimState = "idle" | "playing" | "done";

export type LivePhaseProps = {
  patient: Patient;
  visit: Visit;
  part: LivePart;
  anim: AnimState;
  onShowProblem: () => void;
  /** Plays how it happened by itself (D-032), for when nobody's words started it. Left out when the knee cannot show it. */
  onInjury?: () => void;
  onTreatment: () => void;
  onReplay: () => void;
  onProblem: () => void;
  onFinish: () => void;
};

// The live visit in two parts on one stage (D-030; captain, 2026-11-28): the knee, the doctor's words as
// subtitles (the voice band, Stage.tsx), and one thing to press at a time. The problem plays on "Show the
// problem"; then "Next: treatment" plays the treatment; each can be played again. Which animation plays is
// chosen from what the doctor says (liveAnimation.ts).
export function LivePhase(p: LivePhaseProps) {
  const problem = p.part === "problem";
  const played = p.anim !== "playing" && (p.anim === "done" || !problem);
  return (
    <div className={styles.phase}>
      <TopBar
        patient={p.patient}
        label={problem ? "The problem" : "The treatment"}
        back={problem ? undefined : { label: "Back to the problem", onClick: p.onProblem }}
      >
        <p key={p.part} className={styles.partHeading}>{problem ? "The problem" : "The treatment"}</p>
      </TopBar>
      {problem && p.visit.findings.length > 0 && (
        <section key="problem" className={`${styles.left} hud-left`} data-keeps-clear aria-label="What the visit is about">
          <Enter from="left">
            <GlassList
              title="Named in the visit"
              counter={String(p.visit.findings.length)}
              rows={findingRows(p.visit.findings)}
            />
          </Enter>
        </section>
      )}
      <div className={styles.kneeFoot}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${p.part}-${p.anim === "playing" ? "playing" : played ? "played" : "ready"}`}
            className={styles.kneeActions}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {p.anim === "playing" ? null : !played ? (
              <>
                {problem && p.onInjury && <Pill tone="glass" onClick={p.onInjury}>Show how it happened</Pill>}
                <Pill tone="white" onClick={p.onShowProblem}>Show the problem</Pill>
              </>
            ) : (
              <>
                {problem && p.onInjury && <Pill tone="glass" onClick={p.onInjury}>Show how it happened</Pill>}
                <Pill tone="glass" onClick={p.onReplay}>Replay</Pill>
                {problem
                  ? <Pill tone="white" onClick={p.onTreatment}>Next: treatment</Pill>
                  : <Pill tone="white" onClick={p.onFinish}>Finish visit</Pill>}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
