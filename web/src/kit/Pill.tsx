import type { ButtonHTMLAttributes } from "react";
import { ArrowRight } from "lucide-react";
import styles from "./Pill.module.css";

// docs/FRONTEND.md 4: white solid (CLOSE), dark (PREV), pale (NEXT, with the arrow chip), and a quiet glass one.
export type PillTone = "white" | "dark" | "pale" | "glass";
// The small sign after the label: a square (frontend_references/16 CLOSE), a round status dot, or the arrow chip.
export type PillMark = "square" | "dot" | "arrow" | "none";

export type PillProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: PillTone; mark?: PillMark };

export function Pill({ tone = "white", mark = "none", className, type = "button", children, ...rest }: PillProps) {
  const cls = [styles.pill, styles[tone], className].filter(Boolean).join(" ");
  return (
    <button type={type} className={cls} {...rest}>
      <span>{children}</span>
      {mark === "square" && <span className={styles.square} aria-hidden="true" />}
      {mark === "dot" && <span className={styles.dot} aria-hidden="true" />}
      {mark === "arrow" && (
        <span className={styles.arrow} aria-hidden="true">
          <ArrowRight size={14} strokeWidth={2} />
        </span>
      )}
    </button>
  );
}
