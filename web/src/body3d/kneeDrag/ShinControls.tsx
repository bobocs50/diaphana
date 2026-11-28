import { useEffect, useRef, useState } from "react";
import type { ImplantAsk } from "../implants";
import type { StageScene } from "../stageScene";
import { MODE_LABEL, MODES, type KneeMode } from "./drag";
import { addPose } from "./session";
import { MAX_EVENTS, patientMovementLink, type MovementMemory } from "./movementShare";
import styles from "../StageBody.module.css";

export function ShinControls({scene, fixed, treating, side, memory, implants, injury = 0}: {
  implants: readonly ImplantAsk[]; scene: StageScene; fixed: boolean; treating: boolean; side: "left" | "right"; memory: MovementMemory;
  /** Counts the times how it happened was asked for (D-032): each new count plays it once. */
  injury?: number;
}) {
  const [choice, select] = useState<KneeMode | null>(null);
  const mode = fixed ? "graft" : treating ? null : choice;
  const [wide, setWide] = useState(false);
  const [canShare, setCanShare] = useState(() => memory.events.some(e => e.kind === "pose"));
  const [link, setLink] = useState("");
  const clock = useRef(performance.now()/1000 - (memory.events.at(-1)?.at ?? 0));
  const at = () => performance.now()/1000 - clock.current;

  useEffect(() => {
    scene.onShinPose = pose => {
      if (memory.events.length >= MAX_EVENTS) return;
      const next = addPose(memory.events, at(), pose);
      if (next === memory.events) return;
      memory.events = next;
      setCanShare(true);
      setLink("");
    };
    return () => { scene.setShin(null); scene.onShinPose = undefined; };
  }, [scene, memory]);

  useEffect(() => {
    if (mode && (memory.events.length === 0 || memory.mode !== mode)) {
      if (memory.events.length < MAX_EVENTS) memory.events.push({kind:"mode",mode,at:at()});
      memory.mode = mode;
      setLink("");
    }
    scene.setShin(mode);
    if (mode === null) setWide(false);
  }, [scene, memory, mode]);

  // How it happened leaves the knee torn, so the choice follows it there and the drag starts from what was shown.
  // Not during the treatment: by then the talk is about the fix.
  const played = useRef(0);
  useEffect(() => {
    if (injury <= played.current) return;
    played.current = injury;
    if (fixed || treating) return;
    scene.playInjury(() => { select("torn"); setWide(false); });
  }, [scene, injury, fixed, treating]);

  if (treating && !fixed) return null;
  function compare(next: KneeMode) {
    if (!choice) scene.frameShin(false);
    select(next);
  }
  return <section className={styles.shinControls} aria-label="Compare ACL movement">
    {fixed ? <strong>Test the new ligament</strong> :
      <div className={styles.modes}>{MODES.map(m =>
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => compare(m)}>{MODE_LABEL[m]}</button>
      )}</div>}
    {mode && <div className={styles.modes}>
      <button type="button" onClick={() => scene.showShinMovement()}>Show movement</button>
      <button type="button" onClick={() => { scene.frameShin(!wide); setWide(!wide); }}>{wide ? "Zoom to knee" : "Whole body"}</button>
      {canShare && (link ? <a href={link} target="_blank" rel="noreferrer">Open patient replay</a> :
        <button type="button" onClick={() => setLink(patientMovementLink(memory.events,side,location.origin,implants) ?? "")}>Share replay</button>)}
    </div>}
  </section>;
}
