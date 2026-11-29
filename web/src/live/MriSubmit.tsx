// Sending a scan in is how a visit starts on the home screen (D-027, CONTRACTS.md "AI pre-read of a scan"): the
// scan is dropped anywhere on the page, or chosen by a click on the drop zone; the sample visits are a small line
// under it (Vitor, 2026-11-29). Self-contained on purpose: the file goes to POST /api/mri/upload, the answer is
// shown in a card of its own, and the 3D body is told what to mark through `onView`. For the demo the reading is shown as confirmed
// (Vitor, 2026-11-28); the card still says an AI read it and that it is not medical advice (R3).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { partOf, regionFor, type PackId, type Region } from "../body3d/atlas";
import { Upload } from "lucide-react";
import glass from "../kit/Glass.module.css";
import { isScanFile, startConsultation, startExample } from "./sentScan";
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

const FORMATS = "Send a lumbar spine scan as .mha, .nii or .nii.gz, or a knee scan as .npy or .pck.";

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
  const [over, setOver] = useState(false);
  const reading = useRef(false);
  // The home screen's own words and menu are hidden while the answer stands in their place (MriSubmit.module.css).
  useEffect(() => {
    if (!sent) return;
    document.body.dataset.mriSent = "true";
    return () => { delete document.body.dataset.mriSent; };
  }, [sent]);
  useEffect(() => () => onView(null), [onView]);

  const pick = useCallback(async (file: File) => {
    if (reading.current) return;
    if (!isScanFile(file.name)) return setNote(FORMATS);
    reading.current = true; setBusy(true); setNote(file.name);
    const answer = await send(file);
    reading.current = false; setBusy(false);
    if ("error" in answer) return setNote(answer.error);
    setNote(""); setSent(answer); onView(viewOf(answer));
  }, [onView]);
  // The whole page takes the drop, so nobody has to aim; and a file let go beside the zone is never opened by the browser.
  useEffect(() => {
    if (sent) return;
    let depth = 0;
    const files = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const enter = (e: DragEvent) => { if (files(e)) { e.preventDefault(); depth += 1; setOver(true); } };
    const move = (e: DragEvent) => { if (files(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (files(e)) { depth = Math.max(0, depth - 1); if (!depth) setOver(false); } };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault(); depth = 0; setOver(false);
      const f = e.dataTransfer?.files[0];
      if (f) void pick(f);
    };
    window.addEventListener("dragenter", enter); window.addEventListener("dragover", move);
    window.addEventListener("dragleave", leave); window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter); window.removeEventListener("dragover", move);
      window.removeEventListener("dragleave", leave); window.removeEventListener("drop", drop);
    };
  }, [sent, pick]);
  const back = () => { setSent(null); onView(null); };
  // The way forward: the visit itself. A knee goes on in the stage with this scan as the patient's MRI; the lumbar
  // spine has a visit of its own on the stage, opened by its address.
  const consult = () => {
    if (!sent) return;
    if (sent.pack === "body") return window.location.assign("/?demo=spine&start=1");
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
        <div className={styles.slot}>
          <label className={`${glass.glass} ${styles.drop}`} data-over={over} aria-busy={busy}>
            <Upload size={22} strokeWidth={1.6} aria-hidden="true" />
            <strong>{busy ? "Reading the scan…" : over ? "Let go to read it" : "Drop an MRI here"}</strong>
            <span>{busy ? note : "or click to choose a file"}</span>
            <input type="file" accept=".mha,.nii,.gz,.npy,.pck" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
          </label>
          {note && !busy && <p className={styles.note} role="status">{note}</p>}
          <p className={styles.examples}>
            No scan at hand? Try an example:{" "}
            <button type="button" onClick={() => startExample("knee")}>Knee</button> · <button type="button" onClick={() => startExample("spine")}>Lower back</button>
          </p>
        </div>
      </div>
    ),
    document.body,
  );
}
