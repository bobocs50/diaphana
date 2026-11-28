import styles from "./Stage.module.css";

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

/** The voice ribbon: it drifts slowly in silence and swells with the voice (amplitude 4 to 22). */
export function Ribbon({ level }: { level: number }) {
  const amp = 4 + 18 * Math.min(1, Math.max(0, level));
  return (
    <div className={styles.ribbon} aria-hidden="true">
      <svg className={styles.ribbonLine} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        <path d={wave(amp, 0.012, 0)} />
      </svg>
      <svg className={styles.ribbonEcho} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        <path d={wave(amp * 0.6, 0.018, Math.PI / 2)} />
      </svg>
    </div>
  );
}
