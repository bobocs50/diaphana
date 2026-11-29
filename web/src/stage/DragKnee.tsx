import { useEffect, useRef, useState } from "react";
import type { KneeMode } from "../body3d/kneeDrag/drag";
import { scrubPose } from "./liveAnimation";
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
  /** Hidden, the knee stays loaded, so coming back to it does not wait for the model again. */
  shown: boolean;
  onPick: (id: string | null) => void;
  /** Where the slider holds the knee, 0 to 1, or null when the doctor's hand has it (liveAnimation.ts). */
  scrub: number | null;
  /** The doctor took hold of the knee: the slider lets go of it. */
  onGrab: () => void;
  /** The doctor panel's hold on this knee too (captain, 2026-11-29): what is shown, how far it is pulled apart, the bones as glass. */
  look?: { shown: readonly string[] | null; apart: number; boneOpacity: number | null };
};

// The one draggable knee of the live visit (D-030): the knee-drag scene (body3d/kneeDrag) mounted on the
// stage as it is. A click makes a part current, a drag on the shin moves it by the mode's rules, and a
// change of mode plays the movement once, so the doctor's choice is seen before anyone drags.
export function DragKnee({ side, modelUrl, mode, current, show, injury, shown, onPick, scrub, onGrab, look }: DragKneeProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<KneeScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pickRef = useRef(onPick);
  // The latest wishes, for the moment the model has loaded.
  const want = useRef({ mode, current });
  useEffect(() => {
    pickRef.current = onPick;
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
  const shownKey = look?.shown ? look.shown.join("|") : null;
  useEffect(() => {
    if (!ready) return;
    scene.current?.setVisible(shownKey === null ? null : shownKey.split("|").filter(Boolean));
  }, [shownKey, ready]);
  useEffect(() => {
    if (ready) scene.current?.setApart(look?.apart ?? 0);
  }, [look?.apart, ready]);
  useEffect(() => {
    if (ready) scene.current?.setBoneOpacity(look?.boneOpacity ?? null);
  }, [look?.boneOpacity, ready]);
  useEffect(() => {
    if (!show || !ready || !shown) return;
    // The camera has to see it: the movement starts once the knee is on screen.
    const id = window.setTimeout(() => scene.current?.showMovement(), 350);
    return () => window.clearTimeout(id);
  }, [show, ready, shown]);

  // Each count plays once: the knee is hidden and shown again between the steps, and a knee shown again, or
  // mounted again for another visit, must not replay an injury that was already seen.
  const injured = useRef(injury);
  useEffect(() => {
    if (injury <= injured.current || !ready) return;
    if (!shown) {
      injured.current = injury;
      return;
    }
    const id = window.setTimeout(() => {
      injured.current = injury;
      scene.current?.showInjury();
    }, 350);
    return () => window.clearTimeout(id);
  }, [injury, ready, shown]);

  // The slider holds the knee in place; let go, it springs back and the hand can drag it again.
  useEffect(() => {
    if (!ready) return;
    scene.current?.setOutsidePose(scrub === null ? null : scrubPose(mode, scrub));
  }, [scrub, mode, ready]);

  return (
    <div
      ref={host}
      className={styles.dragKnee}
      data-shown={shown}
      aria-hidden={!shown}
      // Before the scene hears the press, so the hand can take the shin straight from the slider.
      onPointerDownCapture={() => {
        if (scrub === null) return;
        scene.current?.setOutsidePose(null);
        onGrab();
      }}
    >
      {!ready && shown && <p className={styles.dragNote} role="status">{failed ? "The 3D knee could not load." : "Loading the knee…"}</p>}
    </div>
  );
}
