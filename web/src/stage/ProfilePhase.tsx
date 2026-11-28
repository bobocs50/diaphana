import { useLayoutEffect, useRef, useState } from "react";
import { Minus, ScanSearch } from "lucide-react";
import { GlassList, Pill } from "../kit";
import { Enter } from "./Enter";
import { MriCard } from "./MriCard";
import type { MriCase, MriPreRead } from "./mri";
import type { Patient } from "./profile";
import { TopBar } from "./TopBar";
import styles from "./Stage.module.css";

export type ProfilePhaseProps = {
  patient: Patient;
  /** The patient's scan, once its case file has loaded; null leaves the right side empty. */
  mri: MriCase | null;
  /** What a reader made of the whole scan, when this scan has one (D-027); null shows nothing. */
  preRead: MriPreRead | null;
  /** The pointer is on one of the problems, or has left them: the stage points at where it hurts. */
  onProblem?: (pointing: boolean) => void;
  onPrev: () => void;
  onNext: () => void;
};

const ICON = { size: 16, strokeWidth: 1.8 } as const;

/** A plain row: what it is on the left, its value on the right, a hairline above every row but the first. */
const fact = (row: { label: string; value: string }, i: number) => ({ id: row.label, label: row.label, value: row.value, apart: i > 0 });

// The Profile phase: what the doctor starts the visit with. On the left who the patient is and what they
// came for; on the right the patient's MRI, pictures only. The scan is read in the background (D-017), so
// the body already shows what its report names when the visit starts.
export function ProfilePhase({ patient, mri, preRead, onProblem, onPrev, onNext }: ProfilePhaseProps) {
  // The MRI stands exactly as tall as the column on the left: same top edge, same bottom edge.
  const left = useRef<HTMLElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = left.current;
    if (!el) return;
    // Its height as laid out: the box on screen is a little taller where the tilt brings an edge nearer.
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div className={styles.phase}>
      <TopBar patient={patient} label="before the visit" back={{ label: "Change patient", onClick: onPrev }} />
      <section ref={left} className={`${styles.left} hud-left`} data-keeps-clear aria-label="Patient">
        <Enter from="left" order={1}>
          <GlassList title="Patient" lead={patient.name} rows={patient.intake.map(fact)} />
        </Enter>
        <Enter from="left" order={2}>
          <GlassList title="This visit" rows={patient.visit.map(fact)} />
        </Enter>
        <Enter from="left" order={3}>
          <GlassList
            title="Problems"
            counter={String(patient.problems.length)}
            rows={patient.problems.map((p, i) => ({ id: p.id, label: p.title, note: p.detail, apart: i > 0 }))}
            onRowHover={(id) => onProblem?.(id !== null)}
          />
        </Enter>
        {preRead && (
          // Kept apart from everything the report or the doctor says: it is a place to look, and says so (R3).
          <Enter from="left" order={4}>
            <GlassList
              title="AI pre-read"
              counter="TO CONFIRM"
              rows={
                preRead.items.length
                  ? preRead.items.map((p) => ({ id: p.id, icon: <ScanSearch {...ICON} />, label: `${p.rank}. ${p.label}`, note: p.note }))
                  : [{ id: "none", icon: <Minus {...ICON} />, label: "Nothing marked on this scan" }]
              }
            >
              <p className={styles.preReadNotice}>{preRead.notice}</p>
            </GlassList>
          </Enter>
        )}
      </section>
      <section className={`${styles.right} hud-right`} data-keeps-clear style={height ? { height } : undefined} aria-label="MRI">
        {mri && mri.slices.length > 0 && (
          <Enter className={styles.fill} from="right" order={1}>
            <MriCard mri={mri} />
          </Enter>
        )}
        {mri && mri.slices.length === 0 && (
          // A scan we may read but not publish: say so instead of leaving the place empty.
          <Enter from="right" order={1}>
            <GlassList title="MRI" counter={mri.sample ? "SAMPLE" : undefined} rows={[{ id: "none", icon: <Minus {...ICON} />, label: "Pictures not shown", note: mri.title }]}>
              <p className={styles.preReadNotice}>{mri.reportNote}</p>
            </GlassList>
          </Enter>
        )}
      </section>
      <Enter className={styles.bottom} order={3}>
        <Pill tone="white" onClick={onNext}>Start live visit</Pill>
      </Enter>
    </div>
  );
}
