// The particle human as one React component: tell it whether the body is formed, which rings to show and
// which one to light; it loads the body pack and runs the scene (docs/FRONTEND.md 6.2).
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { loadBodyPack } from "./bodyPack";
import { StageScene, type RingSpec } from "./stageScene";
import styles from "./StageBody.module.css";

export type { RingSpec };

export interface StageBodyProps {
  /** true assembles the body, false dissolves it. */
  formed: boolean;
  /** One ring around the knee per entry, the first on top. */
  rings: readonly RingSpec[];
  /** The ring to light; the others dim. */
  focus?: string | null;
  /** The anatomy credit, once the pack is in: the caller shows it (R5). */
  onCredit?: (source: string) => void;
  className?: string;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

declare global {
  interface Window {
    /** Read by the frame-rate check in the browser; not an API for the app. */
    __stageScene?: StageScene;
  }
}

export function StageBody({ formed, rings, focus = null, onCredit, className }: StageBodyProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<StageScene | null>(null);
  const creditRef = useRef(onCredit);
  useEffect(() => {
    creditRef.current = onCredit;
  });
  const reduced = useReducedMotion() ?? false;
  const [webgl] = useState(hasWebGL);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!webgl || !hostRef.current || !canvasRef.current) return;
    const ctrl = new AbortController();
    const scene = new StageScene(canvasRef.current, hostRef.current, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    sceneRef.current = scene;
    window.__stageScene = scene;
    loadBodyPack(`${import.meta.env.BASE_URL}atlas/`, ctrl.signal)
      .then((pack) => {
        scene.setPack(pack);
        setReady(true);
        creditRef.current?.(pack.source);
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      ctrl.abort();
      scene.dispose();
      sceneRef.current = null;
      if (window.__stageScene === scene) delete window.__stageScene;
      setReady(false);
    };
  }, [webgl]);

  // Keyed on content: a caller that builds a fresh array each render must not rebuild the rings.
  const ringKey = JSON.stringify(rings);
  useEffect(() => {
    sceneRef.current?.setRings(JSON.parse(ringKey) as RingSpec[]);
  }, [ringKey, ready]);
  useEffect(() => {
    sceneRef.current?.setFocus(focus);
  }, [focus, ringKey, ready]);
  useEffect(() => {
    sceneRef.current?.setReducedMotion(reduced);
  }, [reduced, ready]);
  // The body only starts to assemble once its points are in, so the first frames are never a half cloud.
  useEffect(() => {
    if (ready) sceneRef.current?.setFormed(formed);
  }, [formed, ready]);

  const cls = [styles.host, className].filter(Boolean).join(" ");
  if (!webgl) return <div className={cls}><p className={styles.note}>This browser cannot show the 3D body.</p></div>;
  return (
    <div ref={hostRef} className={cls}>
      <canvas ref={canvasRef} className={styles.canvas} aria-label="A human body drawn in particles, with a ring around the left knee for each topic." role="img" />
      {error && <p className={styles.note}>The 3D body did not load ({error}).</p>}
    </div>
  );
}
