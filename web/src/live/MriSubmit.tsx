// Sending a scan in is how a visit starts on the home screen (D-027, CONTRACTS.md "AI pre-read of a scan"): the
// scan is dropped anywhere on the page, or chosen by a click on the drop zone; the sample visits are a small line
// under it (Vitor, 2026-11-29). Self-contained on purpose: the file goes to POST /api/mri/upload, the answer is
// shown in a card of its own, and the 3D body is told what to mark through `onView`. For the demo the reading is shown as confirmed
// (Vitor, 2026-11-28); the card still says an AI read it and that it is not medical advice (R3).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { partOf, regionFor, type PackId, type Region } from "../body3d/atlas";
import { CircleAlert, ScanLine, Upload } from "lucide-react";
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

const FAILED = "The scan could not be read.";
/** XMLHttpRequest, not fetch: it is the one that says how much of the file has left, so the wait can be shown. */
function send(file: File, onSent: (share: number) => void): Promise<SentScan | { error: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/mri/upload?name=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onSent(e.loaded / e.total); };
    xhr.upload.onload = () => onSent(1);
    xhr.onerror = () => resolve({ error: "The server could not be reached." });
    xhr.onload = () => {
      let json: Record<string, unknown>;
      try { json = JSON.parse(xhr.responseText) as Record<string, unknown>; } catch { json = {}; }
      if (xhr.status < 200 || xhr.status >= 300) return resolve({ error: str((json.error as Record<string, unknown> | undefined)?.message) || FAILED });
      resolve(parseSent(json, file.name) ?? { error: FAILED });
    };
    xhr.send(file);
  });
}

const sizeOf = (bytes: number) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`);
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
/** What is being waited for: the file on its way, then the reader at work. null when nothing is. */
type Wait = { name: string; size: number; share: number } | null;

type State = "idle" | "over" | "busy" | "error";
const TITLE: Record<State, string> = { idle: "Drop the MRI here", over: "Let go to read it", busy: "Reading the scan…", error: "That did not work" };
const ICON = { size: 20, strokeWidth: 1.7, "aria-hidden": true } as const;

export function MriSubmit({ onView }: { onView: (view: SentView | null) => void }) {
  const [sent, setSent] = useState<SentScan | null>(null);
  const [error, setError] = useState("");
  const [wait, setWait] = useState<Wait>(null);
  const [seconds, setSeconds] = useState(0);
  const [over, setOver] = useState(false);
  const reading = useRef(false);
  const busy = wait !== null;
  // The home screen's own words and menu are hidden while the answer stands in their place (MriSubmit.module.css).
  useEffect(() => {
    if (!sent) return;
    document.body.dataset.mriSent = "true";
    return () => { delete document.body.dataset.mriSent; };
  }, [sent]);
  useEffect(() => () => onView(null), [onView]);
  // The reader says nothing until it is done, so the clock is what shows that it is still at work.
  useEffect(() => {
    if (!busy) return;
    const from = Date.now();
    const tick = window.setInterval(() => setSeconds(Math.floor((Date.now() - from) / 1000)), 250);
    return () => window.clearInterval(tick);
  }, [busy]);

  const pick = useCallback(async (file: File) => {
    if (reading.current) return;
    if (!isScanFile(file.name)) return setError(FORMATS);
    reading.current = true; setError(""); setSeconds(0); setWait({ name: file.name, size: file.size, share: 0 });
    const answer = await send(file, (share) => setWait((w) => w && { ...w, share }));
    reading.current = false; setWait(null);
    if ("error" in answer) return setError(answer.error);
    setSent(answer); onView(viewOf(answer));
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

  const state: State = busy ? "busy" : over ? "over" : error ? "error" : "idle";

  return createPortal(
    sent ? (
      <aside className={styles.sheet} data-keeps-clear aria-label="Your MRI">
        <div className={styles.panel}>
          <p className={styles.top}><span>Your MRI · {REGION[sent.region] ?? "scan"}</span><span>AI read</span></p>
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
          {(sent.pack === "body" || sent.items.length > 0) && <button type="button" className={styles.cta} onClick={consult}>Start consultation</button>}
          <button type="button" className={`${styles.cta} ${styles.quiet}`} onClick={back}>Back</button>
        </div>
      </aside>
    ) : (
      <div className={styles.send}>
        {over && <div className={styles.veil} aria-hidden="true" />}
        {busy && <div className={styles.sweep} aria-hidden="true" />}
        <div className={styles.slot}>
          <label className={styles.zone} data-state={state} aria-busy={busy}>
            <span className={styles.top}><span>New visit</span><span>MRI</span></span>
            <span className={styles.well} role="status">
              <span className={styles.badge}>{state === "error" ? <CircleAlert {...ICON} /> : state === "busy" ? <ScanLine {...ICON} /> : <Upload {...ICON} />}</span>
              <strong>{TITLE[state]}</strong>
              <span className={styles.sub}>{state === "busy" && wait ? `${wait.name} · ${sizeOf(wait.size)}` : state === "error" ? error : state === "over" ? "Anywhere on the page" : <>Knee as .npy or .pck<br />Lower back as .mha or .nii</>}</span>
              {state === "busy" && wait ? (
                <>
                  <span className={styles.bar} data-run={wait.share >= 1}><i style={{ width: `${Math.round(wait.share * 100)}%` }} /></span>
                  <span className={styles.meta}><span>{wait.share < 1 ? `Sending · ${Math.round(wait.share * 100)} %` : "Reading"}</span><span>{clock(seconds)}</span></span>
                </>
              ) : state !== "over" && <span className={styles.cta}>{state === "error" ? "Choose another file" : "Choose a file"}</span>}
            </span>
            <input type="file" accept=".mha,.nii,.gz,.npy,.pck" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
          </label>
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
