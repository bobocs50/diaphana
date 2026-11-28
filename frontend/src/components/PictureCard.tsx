import { memo, useEffect, useState, type CSSProperties } from "react";
import { safeUrl } from "../api/client";
import type { PictureStatus } from "../api/types";
import { sanitizeSvg, type CleanSvg } from "../lib/sanitizeSvg";
import { Elapsed, formatSeconds } from "./Elapsed";

const PILL: Record<PictureStatus["status"], string> = {
  queued: "Queued",
  drawing: "Drawing",
  building_3d: "Building 3D",
  done: "Done",
  error: "Error",
};

function useSvg(url: string | null, prefix: string) {
  const [state, setState] = useState<{ url: string; svg: CleanSvg | null; error: boolean } | null>(null);
  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => {
        const svg = sanitizeSvg(text, prefix);
        setState({ url, svg, error: !svg });
      })
      .catch((e) => {
        if (e.name !== "AbortError") setState({ url, svg: null, error: true });
      });
    return () => ctrl.abort();
  }, [url, prefix]);
  return state && state.url === url ? state : null;
}

function downloadSvg(markup: string, name: string) {
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${markup}`], { type: "image/svg+xml" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

interface Props {
  index: number;
  status: PictureStatus;
  hasViewer: boolean;
  viewerActive: boolean;
  onShow3d: () => void;
}

export const PictureCard = memo(function PictureCard({ index, status, hasViewer, viewerActive, onShow3d }: Props) {
  const svgUrl = safeUrl(status.svg_url);
  const photoUrl = safeUrl(status.photo_url);
  // svg_id changes per job, so a redraw never reuses the old picture's ids.
  const prefix = `pic-${(status.svg_id || status.id).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const svg = useSvg(svgUrl, prefix);
  const [mix, setMix] = useState(0);
  const waiting = status.status === "queued" || status.status === "drawing" || (!svg && status.status !== "error");

  return (
    <article className="card picture-card" aria-busy={waiting}>
      <header className="card-head">
        <span className="index">{index + 1}</span>
        <span className="kind">{status.kind}</span>
        {status.mock && <span className="badge-sample">Sample data</span>}
        <span className={`pill pill-${status.status}`}>
          {status.status !== "done" && status.status !== "error" && <span className="pulse" aria-hidden />}
          {PILL[status.status] ?? status.status}
        </span>
      </header>

      <div className="frame">
        {svg?.svg ? (
          <div className="stack" style={{ "--ar": svg.svg.size[0] / svg.svg.size[1] } as CSSProperties}>
            <div className="svg-layer" style={{ opacity: photoUrl ? 1 - mix / 100 : 1 }} dangerouslySetInnerHTML={{ __html: svg.svg.markup }} />
            {photoUrl && (
              <img className="photo-layer" src={photoUrl} alt="Generated photo-style version of the drawing" style={{ opacity: mix / 100 }} />
            )}
          </div>
        ) : status.status === "error" ? (
          <div className="frame-message error-text" role="alert">
            <strong>This picture could not be drawn.</strong>
            <span>{status.error || "No reason was given."}</span>
            <span className="muted">Edit the request in the plan above and press Redraw.</span>
          </div>
        ) : svg?.error ? (
          <div className="frame-message error-text">The drawing arrived but could not be shown.</div>
        ) : (
          <div className="placeholder">
            <div className="shimmer" aria-hidden />
            <p className="wait-line" aria-live="polite">
              {status.status === "queued" ? (
                "Waiting for its turn…"
              ) : (
                <Elapsed
                  startedAt={status.started_at}
                  render={(s) => `Drawing… ${formatSeconds(s)}. Detailed pictures can take a couple of minutes.`}
                />
              )}
            </p>
          </div>
        )}
      </div>

      <p className="request-line">{status.request}</p>

      <footer className="card-foot">
        {photoUrl && svg?.svg && (
          <label className="mix">
            <span>Drawing</span>
            <input type="range" min={0} max={100} value={mix} onChange={(e) => setMix(Number(e.target.value))} aria-label="Fade between drawing and photo" />
            <span>Photo</span>
          </label>
        )}
        <div className="foot-row">
          <span className="muted small">
            {status.status === "building_3d" ? (
              <Elapsed startedAt={status.started_at} render={(s) => `Building 3D… ${formatSeconds(s)}`} />
            ) : status.timings?.total_s != null ? (
              `Ready in ${formatSeconds(Math.round(status.timings.total_s))}${status.cached ? " (cached)" : ""}`
            ) : null}
          </span>
          <span className="foot-actions">
            {hasViewer && (
              <button type="button" className={`btn btn-small ${viewerActive ? "btn-live" : "btn-quiet"}`} onClick={onShow3d} aria-pressed={viewerActive}>
                {viewerActive ? "Showing in 3D" : "View in 3D"}
              </button>
            )}
            {svg?.svg && (
              <button type="button" className="btn btn-small btn-quiet" onClick={() => downloadSvg(svg.svg!.markup, `${status.id}.svg`)}>
                Download SVG
              </button>
            )}
          </span>
        </div>
        {photoUrl && <p className="fineprint">Generated image, not real anatomy.</p>}
      </footer>
    </article>
  );
});
