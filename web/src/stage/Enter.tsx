import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { DURATION, EASE_ENTER } from "../kit";

export type EnterProps = {
  children: ReactNode;
  /** Place in the stagger: each step waits 40 ms more (docs/FRONTEND.md 3.2). */
  order?: number;
  /** Cards slide in from their own side; everything else rises 6 px. */
  from?: "left" | "right" | "below";
  className?: string;
};

const STAGGER = 0.04;

// How a piece of a phase arrives and leaves: fade plus a short move in, a quick fade out
// (docs/FRONTEND.md 4). With reduced motion it is the fade alone.
export function Enter({ children, order = 0, from = "below", className }: EnterProps) {
  const reduce = useReducedMotion();
  const offset = from === "left" ? { x: -16, y: 0 } : from === "right" ? { x: 16, y: 0 } : { x: 0, y: 6 };
  return (
    <motion.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, ...offset }}
      animate={{ opacity: 1, x: 0, y: 0, transition: { duration: reduce ? DURATION.mid : DURATION.slow, ease: EASE_ENTER, delay: reduce ? 0 : order * STAGGER } }}
      // Leaving is quicker than arriving and all at once, so the next phase never waits on a stagger.
      exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } }}
    >
      {children}
    </motion.div>
  );
}
