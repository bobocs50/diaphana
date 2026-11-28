// A scan sent in from the home screen, handed on to the stage so the visit can start from it (D-027). A tiny store
// of its own, so the stage needs one line to listen and the upload component one line to hand over.
import type { SentScan } from "./MriSubmit";

type Listener = (scan: SentScan) => void;
const listeners = new Set<Listener>();

/** The stage subscribes; the returned function unsubscribes. */
export function onConsultation(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** true when something took the scan: without a listener the caller keeps its own view. */
export function startConsultation(scan: SentScan): boolean {
  listeners.forEach((l) => l(scan));
  return listeners.size > 0;
}
