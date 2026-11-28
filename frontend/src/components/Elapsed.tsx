import { useEffect, useRef, useState } from "react";

// Its own component with its own timer so the 1 s tick re-renders only this text,
// never the card or the 3D canvas.
export function Elapsed({ startedAt, render }: { startedAt: number | null; render: (seconds: number) => string }) {
  // The browser's first sight of the picture covers a missing or skewed server clock.
  const seen = useRef(Date.now() / 1000);
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  const fromServer = startedAt && startedAt > 0 ? now - startedAt : NaN;
  const seconds = Number.isFinite(fromServer) && fromServer >= 0 && fromServer < 86400 ? fromServer : now - seen.current;
  return <>{render(Math.max(0, Math.floor(seconds)))}</>;
}

export function formatSeconds(s: number): string {
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
