// The 3D body slot on the home board (docs/DESIGN.md 9). The particle body comes from the F13 to 3D
// lane (web/src/body3d/, docs/LANES.md); until it is in this branch the slot shows a quiet stand-in.
import type { Part } from "./svg";
import styles from "./PatientBody.module.css";

export type BodyMark = { part: string; kind: "damaged" | "important" | "info" };

export function PatientBody({ marks }: { marks: BodyMark[]; onTap: (part: Part | null) => void }) {
  return (
    <div className={styles.standIn} aria-hidden="true">
      <span className={styles.glow} data-on={marks.length > 0} />
    </div>
  );
}
