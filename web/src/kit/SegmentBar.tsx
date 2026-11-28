import styles from "./SegmentBar.module.css";

export type SegmentBarProps = {
  total: number;
  filled: number;
  /** Amber is the unclear mark (docs/FRONTEND.md 4): status only. */
  tone?: "white" | "unclear";
  /** What the bar counts, for screen readers: "points understood". */
  label: string;
  className?: string;
};

// One segment per countable thing, as on the cards of frontend_references/16.
export function SegmentBar({ total, filled, tone = "white", label, className }: SegmentBarProps) {
  const n = Math.max(0, Math.floor(total));
  const on = Math.min(n, Math.max(0, Math.floor(filled)));
  return (
    <div className={[styles.bar, className].filter(Boolean).join(" ")} role="img" aria-label={`${on} of ${n} ${label}`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={[styles.segment, i < on && styles.on, i < on && tone === "unclear" && styles.unclear].filter(Boolean).join(" ")} />
      ))}
    </div>
  );
}
