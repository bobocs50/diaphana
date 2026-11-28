import { useEffect, useState } from "react";
import { safeUrl } from "./api/client";
import type { Layout, Part } from "./api/types";
import { AnatomyViewer, type ViewerSource } from "./viewer/AnatomyViewer";

// The URLs come from the address bar, so a shared link must not make this page load files from another site.
function sameOriginUrl(url: string | null | undefined): string | null {
  const safe = safeUrl(url);
  return safe && new URL(safe).origin === location.origin ? safe : null;
}

// `/?glb=<url>&manifest=<url>[&layout=<url>]`: checks a fixture model with no backend running.
export function BareViewer({ glb, manifest, layout }: { glb: string; manifest: string | null; layout?: string | null }) {
  const [parts, setParts] = useState<Part[] | null>(manifest ? null : []);
  const [depth, setDepth] = useState<Layout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const glbUrl = sameOriginUrl(glb);
  const manifestUrl = sameOriginUrl(manifest);
  const layoutUrl = sameOriginUrl(layout);

  useEffect(() => {
    if (!layoutUrl) return;
    fetch(layoutUrl)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: unknown) => {
        if (!j || typeof j !== "object" || !Array.isArray((j as Layout).parts)) throw new Error("not a layout");
        setDepth(j as Layout);
      })
      .catch(() => setError("The layout could not be loaded."));
  }, [layoutUrl]);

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
    glbUrl && parts ? { key: glbUrl, glbUrl, manifest: parts, svgId: null, svgUrl: null, mock: false, layout: depth } : null;

  return (
    <div className="page bare">
      <header className="masthead">
        <div className="brand">
          <span className="brand-name">Body Explained</span>
          <span className="eyebrow">Model check</span>
        </div>
        <span className="muted small mono">{glb}</span>
      </header>
      {!glbUrl && <div className="notice">The glb parameter is not a usable URL on this site.</div>}
      {error && <div className="notice">{error}</div>}
      {source && <AnatomyViewer source={source} />}
    </div>
  );
}
