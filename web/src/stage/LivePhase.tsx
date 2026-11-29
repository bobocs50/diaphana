import { AnimatePresence, motion } from "motion/react";
import { Pill } from "../kit";
import { DoctorPanel, type DoctorPanelProps } from "./DoctorPanel";
import { KneeScrub, type KneeScrubProps } from "./KneeScrub";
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
  onTreatment: () => void;
  /** What the treatment's button says when it names one option itself (the spine's operation). */
  treatmentLabel?: string;
  /** The part's one slider: its steps forwards and backwards, and the shin's pull inside them (D-040). */
  scrub?: KneeScrubProps;
  /** Whether the stage moves on the doctor's words, and the switch for it: off, only the buttons and the slider move it. */
  voice: { on: boolean; onToggle: () => void };
  /** The doctor's panel on the right, while the knee is open (D-040). */
  panel?: DoctorPanelProps;
  onProblem: () => void;
  onFinish: () => void;
};

// The live visit in two parts on one stage (D-030; captain, 2026-11-28): the knee, the doctor's words as
// subtitles (the voice band, Stage.tsx), and one thing to press at a time. The problem plays on "Show the
// problem"; then "Next: treatment" plays the treatment; each can be played again. A part moves on a step
// when the doctor's words meet the next one, or on a quiet "Next step" (liveAnimation.ts).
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
      {/* No box beside the knee: each part named in the visit carries its own label on the knee (captain, 2026-11-28). */}
      {p.panel && (
        <section className={`${styles.right} hud-right`} data-keeps-clear aria-label="The knee">
          <DoctorPanel {...p.panel} />
        </section>
      )}
      <div className={styles.kneeFoot}>
        {p.scrub && <KneeScrub key={p.scrub.run} {...p.scrub} />}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${p.part}-${p.anim === "playing" ? "playing" : played ? "played" : "ready"}`}
            className={styles.kneeActions}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {/* No Next step and no Replay (D-040): the slider moves through the steps both ways and plays them again. */}
            {p.anim === "playing" ? null : !played ? (
              <Pill tone="white" onClick={p.onShowProblem}>Show the problem</Pill>
            ) : problem ? (
              <Pill tone="white" onClick={p.onTreatment}>{p.treatmentLabel ?? "Next: treatment"}</Pill>
            ) : (
              <Pill tone="white" onClick={p.onFinish}>Finish visit</Pill>
            )}
          </motion.div>
        </AnimatePresence>
        <button type="button" className={styles.voiceNav} aria-pressed={p.voice.on} onClick={p.voice.onToggle}>
          {p.voice.on ? "Follows your voice" : "Voice off: buttons only"}
        </button>
      </div>
    </div>
  );
}
