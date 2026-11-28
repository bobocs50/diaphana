// Sending a scan in from the home screen instead of taking the sample patient (D-027, CONTRACTS.md "AI pre-read of
// a scan"). Self-contained on purpose: the file goes to POST /api/mri/upload, the answer is shown in a card of its
// own, and the 3D body is told what to mark through `onView`. For the demo the reading is shown as confirmed
// (Vitor, 2026-11-28); the card still says an AI read it and that it is not medical advice (R3).
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { partOf, regionFor, type PackId, type Region } from "../body3d/atlas";
import { demoScan, useDemoMode } from "../stage/demo";
import { startConsultation } from "./sentScan";
import styles from "./MriSubmit.module.css";

type Kind = "damaged" | "important";
export interface SentItem { id: string; pack: PackId; label: string; note: string; rank: number; flagged: boolean }
export interface SentScan { name: string; region: string; pack: PackId; items: SentItem[]; context: string[]; images: string[] }
/** What the body is asked to show for a sent scan: a subset of StageBody's own props. */
export interface SentView {
  region: Region | null; zoomed: boolean; atHome: boolean;
  marks: Record<string, Kind>; bodyMarks?: Record<string, Kind>; bodyContext?: string[]; keep?: string[];
  look: { pack: PackId; id: string } | null;
  anchors: { key: string; pack: PackId; id: string; content: ReactNode }[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const REGION: Record<string, string> = { "lumbar-spine": "Lumbar spine", "right-knee": "Knee", "left-knee": "Knee" };

/** Reads the route's answer defensively: an id the anatomy pack does not have is dropped, so nothing made up is ever marked. */
export function parseSent(json: unknown, fallbackName = ""): SentScan | null {
  const j = (json ?? {}) as Record<string, unknown>;
  const pack: PackId | null = j.pack === "knee" ? "knee" : j.pack === "body" ? "body" : null;
  if (!pack || j.source !== "model") return null;
  const rows = Array.isArray(j.preRead) ? (j.preRead as Record<string, unknown>[]) : [];
  const items = rows.flatMap((p, i) => {
    const part = partOf(pack, str(p?.id));
    return part ? [{ id: part.id, pack, label: str(p.label) || part.label, note: str(p.note), rank: typeof p.rank === "number" ? p.rank : i + 1, flagged: p.flagged === true }] : [];
  });
  const ids = (v: unknown) => (Array.isArray(v) ? v : []).filter((id): id is string => typeof id === "string" && !!partOf(pack, id));
  const images = (Array.isArray(j.images) ? j.images : []).filter((u): u is string => typeof u === "string" && u.startsWith("data:image/png;base64,"));
  return { name: str(j.name) || fallbackName, region: str(j.region), pack, items, context: ids(j.context), images };
}

/** The first place is the problem, in red; any other the reader flagged is a part worth pointing at. */
export function viewOf(sent: SentScan): SentView {
  const shown = sent.items.filter((p) => p.rank === 1 || p.flagged);
  const kind = (p: SentItem): Kind => (p.rank === 1 ? "damaged" : "important");
  const marks = Object.fromEntries(shown.map((p) => [p.id, kind(p)]));
  const anchors = shown.map((p) => ({
    key: `sent-${p.id}`, pack: p.pack, id: p.id,
    content: (
      <div className={styles.label} data-first={p.rank === 1}>
        {p.label}
        <small>{p.rank === 1 ? "Found on your MRI" : "Also seen"}</small>
      </div>
    ),
  }));
  return sent.pack === "knee"
    ? { region: regionFor("right", "knee"), zoomed: true, atHome: false, marks, keep: sent.context, look: shown[0] ? { pack: "knee", id: shown[0].id } : null, anchors }
    : { region: null, zoomed: false, atHome: false, marks: {}, bodyMarks: marks, bodyContext: sent.context, look: null, anchors };
}

async function send(file: File): Promise<SentScan | { error: string }> {
  try {
    const res = await fetch(`/api/mri/upload?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) return { error: str((json.error as Record<string, unknown> | undefined)?.message) || "The scan could not be read." };
    return parseSent(json, file.name) ?? { error: "The scan could not be read." };
  } catch {
    return { error: "The server could not be reached." };
  }
}

export function MriSubmit({ onView }: { onView: (view: SentView | null) => void }) {
  const [sent, setSent] = useState<SentScan | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // In the demo mode no reader runs: whatever file is picked, the sample case's reading comes back (stage/demo.ts).
  const demo = useDemoMode();
  // The home screen's own words and menu are hidden while the answer stands in their place (MriSubmit.module.css).
  useEffect(() => {
    if (!sent) return;
    document.body.dataset.mriSent = "true";
    return () => { delete document.body.dataset.mriSent; };
  }, [sent]);
  useEffect(() => () => onView(null), [onView]);

  const pick = async (file: File) => {
    setBusy(true); setNote(`Reading ${file.name}…`);
    const answer = demo ? ((await demoScan(file.name)) ?? { error: "The scan could not be read." }) : await send(file);
    setBusy(false);
    if ("error" in answer) return setNote(answer.error);
    setNote(""); setSent(answer); onView(viewOf(answer));
  };
  const back = () => { setSent(null); onView(null); };
  // The way forward: the visit itself. A knee goes on in the stage with this scan as the patient's MRI; the lumbar
  // spine has a visit of its own on the stage, opened by its address.
  const consult = () => {
    if (!sent) return;
    if (sent.pack === "body") return window.location.assign("/?demo=spine");
    if (startConsultation(sent)) { setSent(null); onView(null); }
  };

  return createPortal(
    sent ? (
      <aside className={styles.sheet} data-keeps-clear aria-label="Your MRI">
        <div className={styles.panel}>
          <p className={styles.head}>Your MRI · {REGION[sent.region] ?? "scan"}<span>AI READ</span></p>
          <ul className={styles.rows}>
            {sent.items.length === 0 && <li><i /><span>Nothing marked on this scan</span></li>}
            {sent.items.map((p) => (
              <li key={p.id} data-first={p.rank === 1}><i /><span>{p.label}<small>{p.note}</small></span></li>
            ))}
          </ul>
          {sent.images.length > 0 && <div className={styles.strip}>{sent.images.map((src, i) => <img key={i} src={src} alt={`Slice ${i + 1} of the scan`} draggable={false} />)}</div>}
          <p className={styles.notice}>Read by an AI from the scan and shown as confirmed for this demo. Not medical advice.</p>
          <p className={styles.file}>{sent.name}</p>
        </div>
        <div className={styles.go}>
          {(sent.pack === "body" || sent.items.length > 0) && <button type="button" className={styles.pick} onClick={consult}>Start consultation</button>}
          <button type="button" className={`${styles.pick} ${styles.quiet}`} onClick={back}>Back</button>
        </div>
      </aside>
    ) : (
      <div className={styles.send}>
        <label className={styles.pick} aria-busy={busy}>
          {busy ? "Reading the scan…" : "Submit an MRI"}
          <input type="file" accept={demo ? undefined : ".mha,.nii,.gz,.npy,.pck"} disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
        </label>
        {note && !busy && <p className={styles.note} role="status">{note}</p>}
      </div>
    ),
    document.body,
  );
}
