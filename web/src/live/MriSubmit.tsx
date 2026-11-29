// Sending a scan in is how a visit starts on the home screen (D-027, CONTRACTS.md "AI pre-read of a scan"): the
// scan is dropped anywhere on the page, or chosen by a click on the drop zone; the sample visits are two small
// glass buttons under it, with no sentence beside them (Vitor, 2026-11-29; D-031). Self-contained on purpose: the file goes to POST /api/mri/upload, the body is told
// what to show through `onView`, and the scan's pictures stand in a box of their own. The stage loads the scan
// and shows its pictures, nothing more (captain, 2026-11-29): what is on them is the doctor's to say, so nothing
// the route's reader found is marked, named or listed here. While the scan loads the body falls back to its
// cloud of points and builds up again from the feet (mriLoading.ts), and one line says so.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";
import { CircleAlert, Upload } from "lucide-react";
import { Glass, Pill } from "../kit";
import { SYSTEM_LOOK, partOf, regionFor, type PackId, type Region } from "../body3d/atlas";
import { ASSEMBLE_SECONDS } from "../body3d/particles";
import { KNEE_SOFT } from "../stage/kneeLook";
import { MriCard } from "../stage/MriCard";
import { CLOUD, GIVE_UP_MS, MIN_MS, NOTHING_YET, readAnswer, rebuildAt, withStep, type Answer, type Loading } from "./mriLoading";
import { isScanFile, startConsultation, startExample } from "./sentScan";
import styles from "./MriSubmit.module.css";

type Kind = "damaged" | "important";
export interface SentItem { id: string; pack: PackId; label: string; note: string; rank: number; flagged: boolean }
export interface SentScan { name: string; region: string; pack: PackId; items: SentItem[]; context: string[]; images: string[] }
/** What the body is asked to show for a scan: a subset of StageBody's own props, each left as the stage has it when not set. */
export interface SentView {
  region?: Region | null; zoomed?: boolean; atHome?: boolean;
  marks?: Record<string, Kind>; bodyMarks?: Record<string, Kind>; bodyContext?: string[]; keep?: string[];
  look?: { pack: PackId; id: string } | null;
  anchors?: { key: string; pack: PackId; id: string; content: ReactNode }[];
  hiddenGroups?: readonly string[];
  /** The quiet glass knee of the take-home: glass bones with nothing marked (StageBody `calm`). */
  calm?: boolean;
  /** While the scan loads: how far the body is built up from its cloud (StageBody `assemble`). */
  assemble?: number | null;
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

/**
 * What the body shows behind a scan's pictures. A knee: the camera goes to the knee, in the glass look the
 * visit and the take-home have for it (D-040; captain, 2026-11-29), the joint alone, its bones glass, with
 * nothing marked and nothing named. Anything else: the body as it stands.
 */
export function viewOf(sent: SentScan): SentView {
  // A sent-in knee's side is not known. The left one, because the visit this scan opens is the left knee's
  // (web/src/stage/sample.ts): the knee must not change sides when the consultation starts.
  return sent.pack === "knee"
    ? { region: regionFor("left", "knee"), zoomed: true, atHome: false, marks: {}, look: null, anchors: [], hiddenGroups: [...SYSTEM_LOOK.hidden, ...KNEE_SOFT], calm: true }
    : { region: null, zoomed: false, atHome: false, marks: {}, look: null, anchors: [] };
}

const FORMATS = "Send a lumbar spine scan as .mha, .nii or .nii.gz, or a knee scan as .npy or .pck.";

/** The drop zone at rest, with a file held over the page, and after a scan that could not be loaded. */
type State = "idle" | "over" | "error";
const TITLE: Record<State, string> = { idle: "Drop the MRI here", over: "Let go to load it", error: "That did not work" };
const ICON = { size: 20, strokeWidth: 1.7, "aria-hidden": true } as const;

/** The cloud glides a little behind where it is told to be (stageScene.ts), and the body takes a moment to turn solid once its last points are in, before the camera moves on; and the plates' beat. */
const SETTLE_MS = 900, FLIP_MS = 1000;
const PLATES = [0, 1, 2];

// The scan's pictures as a small stack of plates, the top one going to the back on every beat. It stands only
// once the route has said what the pictures are: a plate with nothing on it would show nothing of the scan.
function SliceStack({ images }: { images: readonly string[] }) {
  const [top, setTop] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTop((t) => t + 1), FLIP_MS);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className={styles.stack} aria-hidden="true">
      {PLATES.map((i) => {
        // A plate comes back with the next picture each time it has been to the back.
        const src = images[(i + PLATES.length * Math.floor((top - i + 2) / PLATES.length)) % images.length];
        return (
          <div key={i} className={styles.plate} data-depth={(((i - top) % PLATES.length) + PLATES.length) % PLATES.length} data-flip={top > 0 && (top - 1) % PLATES.length === i}>
            <img src={src} alt="" draggable={false} />
          </div>
        );
      })}
    </div>
  );
}

const wait = (ms: number) => new Promise<void>((done) => window.setTimeout(done, Math.max(0, ms)));

export function MriSubmit({ onView }: { onView: (view: SentView | null) => void }) {
  const reduced = useReducedMotion() ?? false;
  const [sent, setSent] = useState<SentScan | null>(null);
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  // What is known of the scan on its way, or null when none is.
  const [loading, setLoading] = useState<Loading | null>(null);
  const run = useRef<AbortController | null>(null);
  // The home screen's own words and menu step aside while a scan loads and while its pictures are shown (MriSubmit.module.css).
  useEffect(() => {
    if (!sent) return;
    document.body.dataset.mriSent = "true";
    return () => { delete document.body.dataset.mriSent; };
  }, [sent]);
  const cloud = loading !== null && !reduced;
  useEffect(() => {
    if (!cloud) return;
    document.body.dataset.mriLoading = "true";
    return () => { delete document.body.dataset.mriLoading; };
  }, [cloud]);
  useEffect(() => () => {
    run.current?.abort();
    run.current = null;
    onView(null);
  }, [onView]);

  const pick = useCallback(async (file: File) => {
    // Never a second scan while one loads; and a file the readers do not take costs no wait.
    if (run.current) return;
    if (!isScanFile(file.name)) return setNote(FORMATS);
    const ctrl = new AbortController();
    run.current = ctrl;
    const mine = () => run.current === ctrl;
    const started = performance.now();
    let now: Loading = NOTHING_YET, shown = -1;
    setNote("");
    setLoading(now);
    // The body is held as a cloud that builds up from the feet: by the route's own steps when it tells them,
    // and otherwise by the time that has passed, which never brings it to the whole body. Reduced motion
    // keeps the body as it is and shows the line alone.
    const build = () => {
      const built = now.built ?? rebuildAt((performance.now() - started) / 1000);
      if (reduced || Math.abs(built - shown) < 0.004) return;
      shown = built;
      onView({ assemble: built });
    };
    if (!reduced) onView({ assemble: CLOUD });
    const beat = window.setInterval(build, 100);
    const giveUp = window.setTimeout(() => ctrl.abort(), GIVE_UP_MS);
    let answer: Answer;
    try {
      const res = await fetch(`/api/mri/upload?name=${encodeURIComponent(file.name)}&stream=1`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file, signal: ctrl.signal });
      answer = await readAnswer(res, (step) => {
        now = withStep(now, step);
        if (mine()) setLoading(now);
      });
    } catch {
      answer = { ok: false, message: ctrl.signal.aborted ? "The scan took too long to load. Send it again." : "The server could not be reached.", images: [] };
    }
    window.clearTimeout(giveUp);
    // A scan that is there at once still loads for a moment: the cloud is seen, it does not flash.
    if (!reduced) await wait(MIN_MS - (performance.now() - started));
    window.clearInterval(beat);
    if (!mine()) return;
    const scan = answer.ok ? parseSent(answer.json, file.name) : null;
    if (!scan) {
      // The body forms again as it was, the words and the drop zone come back, and the zone says the route's own sentence.
      run.current = null;
      setLoading(null);
      onView(null);
      setNote(answer.ok ? "The scan could not be loaded." : answer.message);
      return;
    }
    // The last points come in and hand over to the body; only then does the camera go where the answer says
    // the scan is. However far the body had built up, the wait is what is left of the assemble.
    if (!reduced) {
      onView({});
      await wait((1 - Math.max(0, shown)) * ASSEMBLE_SECONDS * 1000 + SETTLE_MS);
      if (!mine()) return;
    }
    run.current = null;
    setLoading(null);
    setSent(scan);
    onView(viewOf(scan));
  }, [onView, reduced]);
  // The whole page takes the drop, so nobody has to aim; and a file let go beside the zone is never opened by the browser.
  const idle = !sent && !loading;
  useEffect(() => {
    if (!idle) return;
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
  }, [idle, pick]);
  const back = () => { setSent(null); onView(null); };
  // The way forward: the visit itself. A knee goes on in the stage with this scan as the patient's MRI; the lumbar
  // spine has a visit of its own on the stage, opened by its address.
  const consult = () => {
    if (!sent) return;
    if (sent.pack === "body") return window.location.assign("/?demo=spine&start=1");
    if (startConsultation(sent)) { setSent(null); onView(null); }
  };

  const state: State = over ? "over" : note ? "error" : "idle";

  return createPortal(
    sent ? (
      <aside className={styles.sheet} aria-label="Your MRI">
        <div className={`${styles.box} hud-left`} data-keeps-clear>
          <MriCard mri={{ slices: sent.images.map((src) => ({ src, plane: "" })) }} title={`Your MRI · ${REGION[sent.region] ?? "Scan"}`} dots />
          <div className={styles.go}>
            <Pill tone="white" onClick={consult}>Confirm and start visit</Pill>
            <button type="button" className={styles.back} onClick={back}>Back</button>
          </div>
        </div>
      </aside>
    ) : loading ? (
      <div className={styles.send}>
        <div className={styles.slot}>
          {!reduced && loading.images.length > 0 && <SliceStack images={loading.images} />}
          <Glass className={styles.status} role="status">Loading your scan{loading.count ? ` · ${loading.count.done} of ${loading.count.of}` : ""}</Glass>
        </div>
      </div>
    ) : (
      <div className={styles.send}>
        {over && <div className={styles.veil} aria-hidden="true" />}
        <div className={styles.slot}>
          <label className={styles.zone} data-state={state}>
            <span className={styles.well} role="status">
              <span className={styles.badge}>{state === "error" ? <CircleAlert {...ICON} /> : <Upload {...ICON} />}</span>
              <strong>{TITLE[state]}</strong>
              {state !== "idle" && <span className={styles.sub}>{state === "error" ? note : "Anywhere on the page"}</span>}
              {state !== "over" && <span className={styles.cta}>{state === "error" ? "Choose another file" : "Choose a file"}</span>}
            </span>
            <input type="file" accept=".mha,.nii,.gz,.npy,.pck" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
          </label>
          <div className={styles.examples}>
            <Pill tone="glass" className={styles.example} aria-label="Knee example" onClick={() => startExample("knee")}>Knee</Pill>
            <Pill tone="glass" className={styles.example} aria-label="Lower back example" onClick={() => startExample("spine")}>Lower back</Pill>
          </div>
        </div>
      </div>
    ),
    document.body,
  );
}
