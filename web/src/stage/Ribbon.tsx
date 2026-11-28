import styles from "./Ribbon.module.css";

const WIDTH = 1600, HEIGHT = 96, STEP = 6;

/** One voice as a thin line: two sines, a point every 6 px (docs/FRONTEND.md 7; re-implemented, not copied). */
function wave(amp: number, f: number, phase: number): string {
  let d = "";
  for (let x = 0; x <= WIDTH; x += STEP) {
    const y = HEIGHT / 2 + Math.sin(x * f + phase) * amp + Math.sin(x * f * 0.5) * amp * 0.35;
    d += `${x === 0 ? "M" : "L"}${x} ${y.toFixed(1)}`;
  }
  return d;
}

/**
 * The voice ribbon across the bottom of the live visit: the doctor's line in white, the patient's in lilac.
 * Each drifts slowly in silence and swells with its voice (amplitude 4 to 22); `level` is 0-1.
 */
export function Ribbon({ doctor, patient = 0 }: { doctor: number; patient?: number }) {
  const amp = (level: number) => 4 + 18 * Math.min(1, Math.max(0, level));
  return (
    <div className={styles.ribbon} aria-hidden="true">
      <svg className={styles.patient} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        <path d={wave(amp(patient) * 0.75, 0.018, Math.PI / 2)} />
      </svg>
      <svg className={styles.doctor} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        <path d={wave(amp(doctor), 0.012, 0)} />
      </svg>
    </div>
  );
}
