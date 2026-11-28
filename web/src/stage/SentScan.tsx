import { ScanSearch, Minus } from "lucide-react";
import { GlassList, Pill } from "../kit";
import type { SentScan as Sent } from "./mri";
import styles from "./SentScan.module.css";

const ICON = { size: 16, strokeWidth: 1.8 } as const;
const REGION: Record<string, string> = { "lumbar-spine": "Lumbar spine", "right-knee": "Knee", "left-knee": "Knee" };

export type SentScanProps = { sent: Sent; onBack: () => void };

// A scan sent in from the home screen (D-027): its pictures, and where the reader for that region says to look
// first. Kept apart from anything a report or a doctor says, and it says so (R3).
export function SentScan({ sent, onBack }: SentScanProps) {
  return (
    <aside className={styles.card} aria-label="Your MRI">
      <GlassList
        title={`Your MRI · ${REGION[sent.region] ?? "scan"}`}
        counter="TO CONFIRM"
        rows={
          sent.pre.items.length
            ? sent.pre.items.map((p) => ({ id: p.id, icon: <ScanSearch {...ICON} />, label: `${p.rank}. ${p.label}`, note: p.note }))
            : [{ id: "none", icon: <Minus {...ICON} />, label: "Nothing marked on this scan" }]
        }
      >
        {sent.images.length > 0 && (
          <div className={styles.strip}>
            {sent.images.map((src, i) => (
              <img key={i} src={src} alt={`Slice ${i + 1} of the scan`} draggable={false} />
            ))}
          </div>
        )}
        <p className={styles.notice}>{sent.pre.notice}</p>
        <p className={styles.file}>{sent.name}</p>
      </GlassList>
      <Pill tone="white" onClick={onBack}>Back</Pill>
    </aside>
  );
}
