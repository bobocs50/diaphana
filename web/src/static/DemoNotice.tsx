import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import styles from "./static.module.css";

const WHERE = [
  ["Reading the MRI", "a trained model (8-member ConvNeXt ensemble) flags the injury, and Gemini checks the region"],
  ["Live visit", "Gemini transcribes the doctor and picks the anatomy the 3D stage points at"],
  ["Take-home answers", "Gemini answers the patient's questions from the visit, with trusted sources via Tavily"],
  ["Narration", "Gradium speaks the slides and answers"],
];

// Always on screen in the static demo: one place that says plainly what is AI in the product and that none of it runs here.
export function DemoNotice() {
  const [open, setOpen] = useState(false);
  return (
    <aside className={styles.notice} aria-label="About this demo">
      {open ? (
        <div className={styles.card}>
          <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label="Close"><X size={14} /></button>
          <p className={styles.head}><Sparkles size={12} aria-hidden="true" /> Static demo: no AI runs here</p>
          <p className={styles.lead}>This page has no server and calls no AI service. Wherever the full app uses AI, you see a pre-written sample, marked <em>AI in the full app · sample here</em>.</p>
          <ul className={styles.list}>
            {WHERE.map(([title, what]) => <li key={title}><strong>{title}:</strong> {what}.</li>)}
          </ul>
          <p className={styles.lead}>Sample patients only. Not medical advice.</p>
        </div>
      ) : (
        <button type="button" className={styles.pill} onClick={() => setOpen(true)}>
          <Sparkles size={12} aria-hidden="true" /> Static demo · AI simulated <span className={styles.more}>What is AI here?</span>
        </button>
      )}
    </aside>
  );
}
