import type { CSSProperties } from "react";
import { motion } from "motion/react";
import { DURATION, EASE_ENTER } from "../kit";
import lockup from "../assets/diaphana-lockup.svg";
import pill from "../kit/Pill.module.css";
import styles from "./Home.module.css";
import { STATIC_DEMO } from "../static/flag";

// The team's own line, from the top of the README: nothing is said here that the README does not say.
// One sentence a line, so each can arrive on its own. No other words on this screen (decided by Philipp).
const HEADLINE = ["Doctors explain once.", "Patients see through."] as const;

/** When a piece of the home screen arrives, in ms after the first frame, and how far it rises. The
 * entrance is a CSS animation (Home.module.css "arrive"): the 3D scene sets itself up in these same
 * moments, and an animation run from script would wait for it and fall out of step with the rest. */
function arrive(wait: number, lift = 12, className = "") {
  return { className: `${className} ${styles.arrive}`.trim(), style: { "--wait": `${wait}ms`, "--lift": `${lift}px` } as CSSProperties };
}
/** Leaving is one quick fade, so the next phase never waits (docs/FRONTEND.md 4). */
const LEAVE = { initial: false, exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } } } as const;

export type VisitMenuProps = {
  /** true when the home screen is come back to after a visit: it arrives at once instead of as an opening. */
  quick?: boolean;
};

// The first thing on the stage (docs/FRONTEND.md 3.1 "First visit", frontend_references/12 and 20): one
// line on the left, the body in the middle. What starts a visit stands on the right and is not drawn here:
// the drop zone for a scan, with the sample visits under it (web/src/live/MriSubmit.tsx, Vitor 2026-11-29).
export function VisitMenu({ quick = false }: VisitMenuProps) {
  return (
    <div className={styles.home} data-quick={quick}>
      <motion.div className={styles.wordmark} {...LEAVE}>
        <span {...arrive(0, 0)}><img className={styles.lockup} src={lockup} alt="diaphana" /></span>
        {!STATIC_DEMO && <a className={`${pill.pill} ${pill.glass} ${styles.waitlistLink}`} href="/waitlist">Join the waitlist</a>}
      </motion.div>
      <motion.section className={styles.hero} {...LEAVE}>
        <h1 className={styles.headline}>
          {HEADLINE.map((line, i) => (
            <span key={line} {...arrive(180 + i * 110, 20, styles.line)}>{line} </span>
          ))}
        </h1>
      </motion.section>
    </div>
  );
}
