import { useEffect, useRef, useState } from "react";
import type { KneeMode } from "../body3d/kneeDrag/drag";
import type { KneeScene } from "../body3d/kneeDrag/kneeScene";
import styles from "./Stage.module.css";

export type DragKneeProps = {
  side: "left" | "right";
  modelUrl: string;
  /** Healthy, torn or with the new ligament: how the shin answers the drag (drag.ts). */
  mode: KneeMode;
  /** The part the talk is about, drawn red (D-025). */
  current: string | null;
  /** Counts up each time the movement should play by itself once. */
  show: number;
  /** Counts up each time how it happened should play once (D-032). It leaves the knee torn. */
  injury: number;
  /** The injury movement is over: the ligament is torn and the knee is back at rest. */
  onInjuryDone: () => void;
  /** Hidden, the knee stays loaded, so coming back to it does not wait for the model again. */
  shown: boolean;
  onPick: (id: string | null) => void;
};

// The one draggable knee of the live visit (D-030): the knee-drag scene (body3d/kneeDrag) mounted on the
// stage as it is. A click makes a part current, a drag on the shin moves it by the mode's rules, and a
// change of mode plays the movement once, so the doctor's choice is seen before anyone drags.
export function DragKnee({ side, modelUrl, mode, current, show, injury, onInjuryDone, shown, onPick }: DragKneeProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<KneeScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pickRef = useRef(onPick);
  const injuryDoneRef = useRef(onInjuryDone);
  // The latest wishes, for the moment the model has loaded.
  const want = useRef({ mode, current });
  useEffect(() => {
    pickRef.current = onPick;
    injuryDoneRef.current = onInjuryDone;
    want.current = { mode, current };
  });

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `The ${side} knee in 3D. Tap a part to talk about it, drag the shin to show how it moves.`);
    canvas.className = styles.dragCanvas;
    container.append(canvas);
    let active = true;
    let instance: KneeScene | undefined;
    import("../body3d/kneeDrag/kneeScene")
      .then(async ({ KneeScene }) => {
        if (!active) return;
        instance = new KneeScene(canvas, container, {
          onPose: () => undefined,
          onPick: (id) => pickRef.current(id),
          onHover: (kind) => { container.style.cursor = kind === "drag" ? "ew-resize" : kind === "pick" ? "pointer" : "grab"; },
        }, side);
        scene.current = instance;
        // Headless checks find the parts on screen through this; the built app has no such handle.
        if (import.meta.env.DEV) (window as unknown as { __dragKnee?: KneeScene }).__dragKnee = instance;
        instance.setMode(want.current.mode);
        await instance.load(modelUrl);
        if (!active) return;
        instance.setCurrent(want.current.current);
        setReady(true);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      instance?.dispose();
      scene.current = null;
      canvas.remove();
    };
  }, [side, modelUrl]);

  useEffect(() => {
    scene.current?.setMode(mode);
  }, [mode, ready]);
  useEffect(() => {
    scene.current?.setCurrent(current);
  }, [current, ready]);
  useEffect(() => {
    if (!show || !ready || !shown) return;
    // The camera has to see it: the movement starts once the knee is on screen.
    const id = window.setTimeout(() => scene.current?.showMovement(), 350);
    return () => window.clearTimeout(id);
  }, [show, ready, shown]);

  // Each count plays once: the knee is hidden and shown again between the problem's shots, and showing it
  // again must not replay an injury that was already seen.
  const injured = useRef(0);
  useEffect(() => {
    if (injury <= injured.current || !ready) return;
    if (!shown) {
      injured.current = injury;
      return;
    }
    const id = window.setTimeout(() => {
      injured.current = injury;
      scene.current?.showInjury(() => injuryDoneRef.current());
    }, 350);
    return () => window.clearTimeout(id);
  }, [injury, ready, shown]);

  return (
    <div ref={host} className={styles.dragKnee} data-shown={shown} aria-hidden={!shown}>
      {!ready && shown && <p className={styles.dragNote} role="status">{failed ? "The 3D knee could not load." : "Loading the knee…"}</p>}
    </div>
  );
}
