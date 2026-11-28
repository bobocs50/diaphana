import { useEffect, useState } from "react";
import { safeUrl } from "./api/client";
import type { Part } from "./api/types";
import { AnatomyViewer, type ViewerSource } from "./viewer/AnatomyViewer";

// `/?glb=<url>&manifest=<url>`: checks a fixture model with no backend running.
export function BareViewer({ glb, manifest }: { glb: string; manifest: string | null }) {
  const [parts, setParts] = useState<Part[] | null>(manifest ? null : []);
  const [error, setError] = useState<string | null>(null);
  const glbUrl = safeUrl(glb);
  const manifestUrl = safeUrl(manifest);

  useEffect(() => {
    if (!manifestUrl) return;
    fetch(manifestUrl)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: unknown) => {
        if (!Array.isArray(j)) throw new Error("not a list");
        setParts(j as Part[]);
      })
      .catch(() => setError("The manifest could not be loaded."));
  }, [manifestUrl]);

  const source: ViewerSource | null =
    glbUrl && parts ? { key: glbUrl, glbUrl, manifest: parts, svgId: null, svgUrl: null, mock: false } : null;

  return (
    <div className="page bare">
      <header className="masthead">
        <div className="brand">
          <span className="brand-name">Body Explained</span>
          <span className="eyebrow">Model check</span>
        </div>
        <span className="muted small mono">{glb}</span>
      </header>
      {!glbUrl && <div className="notice">The glb parameter is not a usable URL.</div>}
      {error && <div className="notice">{error}</div>}
      {source && <AnatomyViewer source={source} />}
    </div>
  );
}
