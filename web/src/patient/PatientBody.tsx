// The particle body on the home board (docs/DESIGN.md 9), from the F13 to 3D lane (docs/LANES.md).
// Marks and taps use F13 part names on both sides, so a tap in 3D selects the same part on the drawing.
import { useMemo } from "react";
import { ParticleBody, type Mark } from "../body3d/ParticleBody";
import type { Part } from "./svg";
import styles from "./PatientBody.module.css";

export type BodyMark = { part: string; kind: "damaged" | "important" | "info" };

export function PatientBody({ marks, onTap }: { marks: BodyMark[]; onTap: (part: Part | null) => void }) {
  const marked = useMemo<Mark[]>(() => marks.map((m) => ({ part: m.part, kind: m.kind })), [marks]);
  return (
    <ParticleBody
      className={styles.host}
      marked={marked}
      onPartTap={(tap) => onTap(tap ? { id: tap.part, label: tap.label } : null)}
      fallback={<div className={styles.standIn} aria-hidden="true"><span className={styles.glow} data-on={marks.length > 0} /></div>}
    />
  );
}
