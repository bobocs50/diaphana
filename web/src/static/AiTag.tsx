import { Sparkles } from "lucide-react";
import { STATIC_DEMO } from "./flag";
import styles from "./static.module.css";

// Marks a place where the full app uses AI, so nobody takes the sample on screen for a model's answer or a doctor's.
export function AiTag({ what, className }: { what: string; className?: string }) {
  if (!STATIC_DEMO) return null;
  return (
    <span className={`${styles.tag} ${className ?? ""}`} title={`In the full app, ${what}. This static demo calls no AI: what you see is a pre-written sample.`}>
      <Sparkles size={10} strokeWidth={2.2} aria-hidden="true" />
      AI in the full app · sample here
    </span>
  );
}
