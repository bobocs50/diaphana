import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CALIBRATION, MODE_LABEL, MODES, REST, SHOW_SECONDS, respond, showInput, type KneeMode, type Pose } from "./drag";
import { addPose, replayAt, replayPlan, replaySeconds, type SessionEvent } from "./session";
import { MAX_EVENTS, patientMovementLink, type MovementMemory } from "./replayLink";
import type { KneeScene } from "./kneeScene";
import styles from "../AclLesson.module.css";

interface Props {
  side: "left" | "right";
  modelUrl: string;
  view: "2D" | "3D";
  openDrawing: () => void;
  recording?: MovementMemory;
  received?: SessionEvent[] | null;
}

export function MovementLesson({ side, modelUrl, view, openDrawing, recording, received }: Props) {
  const local = useRef<MovementMemory>({ mode: "healthy", events: [] });
  const memory = recording ?? local.current;
  const [mode, setMode] = useState<KneeMode>(memory.mode);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [review, setReview] = useState<{ frames: { mode: KneeMode; pose: Pose }[]; index: number } | null>(null);
  const [hasMotion, setHasMotion] = useState(() => memory.events.some(e => e.kind === "pose"));
  const [full, setFull] = useState(memory.events.length >= MAX_EVENTS);
  const [url, setUrl] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const lower = useRef<SVGGElement>(null);
  const upperBand = useRef<SVGLineElement>(null);
  const displayed = useRef<Pose>(REST);
  const scene = useRef<KneeScene | null>(null);
  const clock = useRef(performance.now() / 1000 - (memory.events.at(-1)?.at ?? 0));
  const frame = useRef(0);
  const replaying = useRef(false);
  const at = () => performance.now() / 1000 - clock.current;
  function capture(pose: Pose) {
    if (replaying.current || memory.events.length >= MAX_EVENTS) return;
    const next = addPose(memory.events, at(), pose);
    if (memory.events === next) return;
    memory.events = next;
    setHasMotion(true);
    if (next.length === MAX_EVENTS) setFull(true);
  }

  function draw(pose: Pose) {
    displayed.current = pose;
    const dx = pose.slide / CALIBRATION.clamps.forward * 33;
    const dy = pose.bend * 4;
    lower.current?.setAttribute("transform", "translate(" + dx + " " + dy + ") rotate(" + (pose.bend * 32) + " 182 147)");
    upperBand.current?.setAttribute("x2", String(182 + dx));
    upperBand.current?.setAttribute("y2", String(147 + dy));
  }

  // React replaces the ligament line when the mode changes during a replay.
  useLayoutEffect(() => { if (view === "2D") draw(displayed.current); }, [mode, view]);

  useEffect(() => {
    if (view !== "3D" || !host.current) return;
    const container = host.current;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Interactive " + side + " knee. Drag the shin, or use Show movement.");
    container.append(canvas);
    let active = true;
    let instance: KneeScene | undefined;
    setReady(false);
    setFailed(false);
    import("./kneeScene").then(async ({ KneeScene }) => {
      if (!active) return;
      instance = new KneeScene(canvas, container, {
        onPose: capture,
        onPick: () => {},
        onHover: kind => { container.style.cursor = kind === "drag" ? "ew-resize" : "grab"; },
      }, side);
      scene.current = instance;
      instance.setMode(memory.mode);
      await instance.load(modelUrl);
      if (active) setReady(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      instance?.dispose();
      scene.current = null;
      canvas.remove();
    };
  }, [view, modelUrl, side, memory]);

  useEffect(() => {
    setPlaying(false);
    setReview(null);
    setMode(memory.mode);
    return () => {
      cancelAnimationFrame(frame.current);
      replaying.current = false;
      const last = memory.events.at(-1);
      if (last?.kind === "pose" && memory.events.length < MAX_EVENTS) memory.events = addPose(memory.events, at(), REST);
    };
  }, [view, memory]);

  function select(next: KneeMode) {
    if (next === mode) return;
    cancelAnimationFrame(frame.current);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { scene.current?.setOutsidePose(REST); scene.current?.setOutsidePose(null); }
    draw(REST);
    setMode(next);
    memory.mode = next;
    scene.current?.setMode(next);
    const last = memory.events.at(-1);
    if (last?.kind === "mode") last.mode = next;
    else if (memory.events.length < MAX_EVENTS) memory.events.push({ kind: "mode", at: at(), mode: next });
    if (memory.events.length === MAX_EVENTS) setFull(true);
  }

  function display(shownMode: KneeMode, pose: Pose) {
    setMode(shownMode);
    scene.current?.setMode(shownMode);
    scene.current?.setOutsidePose(pose);
    draw(pose);
  }

  function play(plan: SessionEvent[]) {
    if (!plan.length) return;
    cancelAnimationFrame(frame.current);
    replaying.current = true;
    setPlaying(true);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Show the furthest recorded pose for each mode, advancing only when the reader asks.
      const frames: { mode: KneeMode; pose: Pose }[] = [];
      let shownMode: KneeMode = "healthy";
      for (const event of plan) {
        if (event.kind === "mode") shownMode = event.mode;
        if (event.kind !== "pose") continue;
        const last = frames.at(-1);
        if (!last || last.mode !== shownMode) frames.push({ mode: shownMode, pose: event.pose });
        else if (Math.hypot(event.pose.slide, event.pose.twist, event.pose.bend) >= Math.hypot(last.pose.slide, last.pose.twist, last.pose.bend)) last.pose = event.pose;
      }
      if (frames.length) {
        setReview({ frames, index: 0 });
        display(frames[0].mode, frames[0].pose);
      } else stop();
      return;
    }
    const start = performance.now(), end = replaySeconds(plan);
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const state = replayAt(plan, Math.min(end, t), { part: null, mode: "healthy" });
      display(state.mode, state.pose);
      if (t < end) { frame.current = requestAnimationFrame(tick); return; }
      stop();
    };
    frame.current = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame.current);
    replaying.current = false;
    setReview(null);
    setPlaying(false);
    scene.current?.setOutsidePose(REST);
    scene.current?.setOutsidePose(null);
    scene.current?.setMode(memory.mode);
    setMode(memory.mode);
    draw(REST);
  }

  function demonstrate() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const pose = respond(memory.mode, showInput(SHOW_SECONDS / 2));
      scene.current?.showStill(pose);
      draw(pose);
      capture(pose);
      return;
    }
    if (view === "3D") { scene.current?.showMovement(); return; }
    cancelAnimationFrame(frame.current);
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const pose = respond(memory.mode, showInput(t));
      draw(pose);
      capture(pose);
      if (t < SHOW_SECONDS) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  function newRecording() {
    stop();
    clock.current = performance.now() / 1000;
    memory.events = [{ at: 0, kind: "mode", mode: memory.mode }];
    setHasMotion(false); setFull(false); setUrl(""); setCopyStatus("");
  }

  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopyStatus("Link copied."); }
    catch { setCopyStatus("Press and hold or right-click the patient link to copy it."); }
  }

  const usable = view === "2D" || ready;
  return <>
    <p>The ACL helps hold the shin steady when you turn. With a complete tear, the shin can slide farther forward and twist under the thigh. That shift can feel like the knee is giving way.</p>
    <div className={styles.buttons} aria-label="Compare the ligament">
      {MODES.map(m => <button type="button" key={m} aria-pressed={mode === m} disabled={playing} onClick={() => select(m)}>{MODE_LABEL[m]}</button>)}
    </div>
    {mode === "graft" && <p>New ligament shows how a graft can steady the knee. It illustrates one treatment option.</p>}
    <div className={styles.picture}>
      {view === "3D" ? <div ref={host} className={styles.dragViewer}/> :
        <svg viewBox="0 0 400 250" role="img" aria-label={"Side view of the moving shin: " + MODE_LABEL[mode]}>
          <text x="382" y="24" textAnchor="end">Front →</text>
          <path className={styles.bone} d="M142 -10h42l-1 68q1 12 13 26q23 21 13 39q-10 14-30 6q-18 12-38-1q-19-14-5-36q12-19 9-35z"/>
          <g ref={lower} transform="translate(0 0)">
            <path className={styles.bone} d="M136 149q9-10 33-7q18 3 35-2q20-3 30 5q0 13-20 23q-14 8-16 28l-3 62h-44l-2-61q-1-20-12-28q-11-11-1-20z"/>
            {mode === "torn" && <path className={styles.ligament} d="M179 140l5 9"/>}
          </g>
          {mode === "torn" ? <path className={styles.ligament} d="M163 109l7 12"/> :
            <line ref={upperBand} x1="163" y1="109" x2="182" y2="147" stroke={mode === "graft" ? "#008673" : "#a57816"} strokeWidth="7" strokeLinecap="round"/>}
          <text x="20" y="220">Shin bone</text>
        </svg>}
      {view === "3D" && !ready && <div className={styles.notice} role="status">{failed ? "The 3D knee could not load." : "Loading the knee…"}<button onClick={openDrawing}>Open 2D drawing</button></div>}
    </div>
    <footer><span>Illustration, movement exaggerated.</span>{view === "3D" && <span>Drag the shin or turn the view.</span>}</footer>
    <div className={styles.buttons}>
      <button type="button" disabled={!usable || playing} onClick={demonstrate}>Show movement</button>
      {received && <button type="button" disabled={!usable || playing} onClick={() => play(received)}>Replay doctor’s movement</button>}
      {hasMotion && <button type="button" disabled={!usable || playing} onClick={() => play(replayPlan(memory.events))}>Replay my movement</button>}
      {review && review.index + 1 < review.frames.length && <button type="button" onClick={() => {
        const index = review.index + 1;
        display(review.frames[index].mode, review.frames[index].pose);
        setReview({ ...review, index });
      }}>Next position</button>}
      {playing && <button type="button" onClick={stop}>Stop replay</button>}
    </div>
    {received === null && <p role="status">This replay link is incomplete. Ask for a new link or try the movement above.</p>}
    {recording && <>
      <div className={styles.buttons}>
        <button type="button" disabled={!hasMotion || playing} onClick={() => { setUrl(patientMovementLink(memory.events, side, location.origin) ?? ""); setCopyStatus(""); }}>Create patient replay link</button>
        {hasMotion && <button type="button" disabled={playing} onClick={newRecording}>Start a new recording</button>}
      </div>
      {full && <p role="status">The recording is full. Share it or start a new recording.</p>}
      {url && <div className={styles.buttons}>
        <a href={url} target="_blank" rel="noreferrer">Open patient replay</a>
        <button type="button" onClick={copy}>Copy replay link</button>
        <span role="status">{copyStatus}</span>
      </div>}
    </>}
  </>;
}
