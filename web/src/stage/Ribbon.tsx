import { RIBBON_HEIGHT, RIBBON_WIDTH, bandPath, linePath, swing } from "./ribbonShape";
import styles from "./Ribbon.module.css";

/**
 * The voice ribbon across the foot of the stage, in three layers that lie behind one another and slide
 * along at different speeds: the doctor's voice as a band in front (thicker with a louder voice, with a
 * soft glow), an echo of it behind, and the patient's voice furthest back. `doctor` and `patient` are 0-1
 * loudness; in silence the layers still drift. Its ends fade out, as if it ran off into the distance.
 */
export function Ribbon({ doctor, patient = 0 }: { doctor: number; patient?: number }) {
  const box = `0 0 ${RIBBON_WIDTH} ${RIBBON_HEIGHT}`;
  return (
    <div className={styles.ribbon} aria-hidden="true">
      <svg className={styles.back} viewBox={box} preserveAspectRatio="none">
        <path d={linePath(swing(patient) * 0.7, 3, 4.1)} />
      </svg>
      <svg className={styles.mid} viewBox={box} preserveAspectRatio="none">
        <path d={linePath(swing(doctor) * 0.8, 2, 1.9)} />
      </svg>
      <svg className={styles.front} viewBox={box} preserveAspectRatio="none">
        <path d={bandPath(doctor, 2, 0)} />
      </svg>
    </div>
  );
}
