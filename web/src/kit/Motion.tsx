import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { DURATION, EASE_ENTER } from "./easing";

// docs/DESIGN.md 7: entrances fade up 4-6px over 320 ms.
export function FadeUp({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : DURATION.slow, ease: EASE_ENTER, delay: reduce ? 0 : delay }}
    >
      {children}
    </motion.div>
  );
}

// Board text: words follow the frame by 120 ms, then 20 ms per line (docs/DESIGN.md 7).
export function LineReveal({ lines, frameDelay = 0, className }: { lines: string[]; frameDelay?: number; className?: string }) {
  return (
    <div className={className}>
      {lines.map((line, i) => (
        <FadeUp key={i} delay={frameDelay + 0.12 + i * 0.02}>
          {line}
        </FadeUp>
      ))}
    </div>
  );
}
