import styles from "./Home.module.css";

// The light the body stands in on the home screen: a darker edge, a beam from above, a glow behind the
// body and behind the menu, and rings on the floor. It is drawn in the field, behind the body, so the
// body lane's canvas is untouched; without it the stage is the plain field (docs/FRONTEND.md 4).
export function HomeLight({ on }: { on: boolean }) {
  return (
    <div className={styles.light} data-on={on}>
      <span className={styles.vignette} />
      <span className={styles.shaft} />
      <span className={styles.halo} />
      <span className={styles.bloom} />
      <span className={styles.floor}><i /><i /><i /></span>
    </div>
  );
}
