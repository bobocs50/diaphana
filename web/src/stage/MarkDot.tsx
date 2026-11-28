import styles from "./Stage.module.css";

/** The dot of a mark's colour that stands before a structure's name. */
export function MarkDot({ kind }: { kind: "damaged" | "important" }) {
  return <span className={styles.dot} style={{ background: `var(--mark-${kind})` }} />;
}
