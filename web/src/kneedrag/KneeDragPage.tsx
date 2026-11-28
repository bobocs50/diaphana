// The drag prototype, at ?knee=drag: one 3D knee the doctor clicks (what the talk is about), talks about (each
// sentence pinned to that part, D-025) and drags (why the knee gives way, docs/FRONTEND.md 3.2b). A separate
// page: the stage and its flow are untouched. Illustration only, labelled so on the canvas (D-028).
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Eyebrow, Glass, Mono, Pill } from "../kit";
import { partOf } from "../body3d/atlas";
import { SAMPLE_SCRIPT } from "../stage/sample";
import { MODES, MODE_LABEL, REST, type KneeMode, type Pose } from "./drag";
import { KneeScene } from "./kneeScene";
import { addPose, pinnedByPart, replayAt, replayPlan, replaySeconds, type SessionEvent } from "./session";
import styles from "./KneeDragPage.module.css";

/** Seconds between the sample transcript's sentences: the visit's own pace is too slow to try things out. */
const SAMPLE_GAP = 2.2;
const SAMPLE_TEXTS = new Set(SAMPLE_SCRIPT.map((s) => s.text));

const label = (id: string | null) => (id ? partOf("knee", id)?.label ?? id : "No part chosen");

export function KneeDragPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<KneeScene | null>(null);
  const t0 = useRef(0);
  const events = useRef<SessionEvent[]>([]);
  const [said, setSaid] = useState<SessionEvent[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const currentRef = useRef<string | null>(null);
  const [mode, setMode] = useState<KneeMode>("healthy");
  const [typed, setTyped] = useState("");
  const [hover, setHover] = useState<"drag" | "pick" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [samplePlaying, setSamplePlaying] = useState(false);
  const sampleTimers = useRef<number[]>([]);
  const [replay, setReplay] = useState<{ shown: number } | null>(null);
  const replaying = useRef(false);
  const [hasSession, setHasSession] = useState(false);

  const now = () => (performance.now() - t0.current) / 1000;
  const record = useCallback((e: SessionEvent) => {
    events.current = [...events.current, e];
    setHasSession(true);
    if (e.kind === "say") setSaid((s) => [...s, e]);
  }, []);

  const choose = useCallback((id: string | null) => {
    if (replaying.current || id === currentRef.current) return;
    currentRef.current = id;
    setCurrent(id);
    sceneRef.current?.setCurrent(id);
    record({ at: now(), kind: "select", part: id });
  }, [record]);

  const say = useCallback((text: string) => {
    record({ at: now(), kind: "say", part: currentRef.current, text });
  }, [record]);

  useEffect(() => {
    t0.current = performance.now();
    const scene = new KneeScene(canvasRef.current!, hostRef.current!, {
      onPick: (id) => { if (id) choose(id); },
      onPose: (pose: Pose) => {
        if (replaying.current) return;
        events.current = addPose(events.current, now(), pose);
        if (events.current.length) setHasSession(true);
      },
      onHover: setHover,
    });
    sceneRef.current = scene;
    // For headless checks in dev: where a part is on screen, so a script can click and drag it.
    if (import.meta.env.DEV) Object.assign(window, { __kneeScene: scene });
    // A scene let go of before its knee arrived (React mounts twice in dev) must not mark the page loaded.
    let live = true;
    scene.load().then(() => { if (live) setLoaded(true); }, (err) => console.error("[kneedrag] knee.glb did not load", err));
    return () => {
      live = false;
      scene.dispose();
    };
  }, [choose]);

  // The sample transcript: its sentences one after another, each pinned to the part current when it comes.
  const stopSample = () => {
    sampleTimers.current.forEach((t) => clearTimeout(t));
    sampleTimers.current = [];
    setSamplePlaying(false);
  };
  const playSample = () => {
    stopSample();
    setSamplePlaying(true);
    sampleTimers.current = SAMPLE_SCRIPT.map((line, i) => window.setTimeout(() => {
      say(line.text);
      if (i === SAMPLE_SCRIPT.length - 1) setSamplePlaying(false);
    }, 200 + i * SAMPLE_GAP * 1000));
  };
  useEffect(() => () => sampleTimers.current.forEach((t) => clearTimeout(t)), []);

  const pickMode = (m: KneeMode) => {
    if (m === mode || replay) return;
    setMode(m);
    sceneRef.current?.setMode(m);
    record({ at: now(), kind: "mode", mode: m });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (text) say(text);
    setTyped("");
  };

  const startReplay = () => {
    const scene = sceneRef.current;
    if (!scene || replay) return;
    const plan = replayPlan(events.current);
    const total = replaySeconds(plan);
    const live = { part: currentRef.current, mode };
    // A replay starts from how the page opened: no part, a healthy knee.
    const start = { part: null, mode: "healthy" as KneeMode };
    replaying.current = true;
    stopSample();
    const began = performance.now();
    const tick = () => {
      const t = (performance.now() - began) / 1000;
      const s = replayAt(plan, Math.min(t, total), start);
      scene.setCurrent(s.part);
      scene.setMode(s.mode);
      scene.setOutsidePose(s.pose);
      setReplay({ shown: s.said });
      setCurrent(s.part);
      setMode(s.mode);
      if (t < total) {
        requestAnimationFrame(tick);
        return;
      }
      replaying.current = false;
      setReplay(null);
      scene.setOutsidePose(REST);
      scene.setOutsidePose(null);
      scene.setCurrent(live.part);
      scene.setMode(live.mode);
      setCurrent(live.part);
      setMode(live.mode);
    };
    requestAnimationFrame(tick);
  };

  const shown = replay ? said.slice(0, replay.shown) : said;
  const pinsRef = useRef<HTMLDivElement>(null);
  // The newest sentence is kept in view, however long the list has grown.
  useEffect(() => {
    pinsRef.current?.querySelector("[data-latest]")?.closest("section")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [shown.length]);
  const groups = pinnedByPart(shown);
  const latest = shown[shown.length - 1];

  return (
    <main className={styles.page}>
      <section className={styles.stage} aria-label="Knee">
        <div ref={hostRef} className={styles.host} data-hover={hover ?? undefined} data-replay={replay ? "" : undefined}>
          <canvas ref={canvasRef} className={styles.canvas} />
        </div>
        <p className={styles.illustration}>Illustration, movement exaggerated</p>
        {current && (
          <Glass className={styles.current}>
            <span className={styles.dot} aria-hidden="true" />
            <span>Talking about: {label(current)}</span>
          </Glass>
        )}
        {!loaded && <p className={styles.loading}>Loading the knee</p>}
        <p className={styles.hint}>{replay ? "Replaying the visit" : "Click a part to talk about it · drag the shin"}</p>
      </section>

      <aside className={styles.panel}>
        <Glass className={styles.box}>
          <Eyebrow>Why the knee gives way</Eyebrow>
          <div className={styles.modes} role="radiogroup" aria-label="The ACL">
            {MODES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} className={styles.mode} disabled={!!replay} onClick={() => pickMode(m)}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          <div className={styles.row}>
            <Pill tone="white" onClick={() => sceneRef.current?.showMovement()} disabled={!loaded || !!replay}>Show movement</Pill>
            <Pill tone="glass" onClick={startReplay} disabled={!hasSession || !!replay}>Replay</Pill>
          </div>
        </Glass>

        <Glass className={styles.box}>
          <Eyebrow>What the doctor says</Eyebrow>
          <form className={styles.say} onSubmit={submit}>
            <input className={styles.input} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={current ? `About the ${label(current).toLowerCase()}…` : "Click a part first, then type"} aria-label="Sentence" disabled={!!replay} />
            <Pill tone="white" type="submit" disabled={!typed.trim() || !!replay}>Pin</Pill>
          </form>
          <div className={styles.row}>
            <Pill tone="glass" onClick={playSample} disabled={samplePlaying || !!replay}>
              {samplePlaying ? "Playing sample…" : "Play sample transcript"}
            </Pill>
            <Mono className={styles.sampleTag}>Sample, not a real visit</Mono>
          </div>
        </Glass>

        <Glass className={[styles.box, styles.pins].join(" ")} aria-label="Pinned sentences">
          <Eyebrow>Pinned to the knee</Eyebrow>
          {groups.length === 0 && <p className={styles.empty}>Nothing said yet. Each sentence sticks to the part that is current when it is said.</p>}
          <div ref={pinsRef} className={styles.groups}>
          {groups.map((g) => (
            <section key={g.part ?? "none"} className={styles.group} data-current={g.part === current ? "" : undefined}>
              <h3 className={styles.part}>
                {g.part && <span className={g.part === current ? styles.dot : styles.dotQuiet} aria-hidden="true" />}
                {label(g.part)}
              </h3>
              <ul className={styles.sentences}>
                {g.sentences.map((s) => (
                  <li key={s.at} className={styles.sentence} data-latest={latest && latest.at === s.at ? "" : undefined}>
                    {s.text}
                    {SAMPLE_TEXTS.has(s.text) && <Mono className={styles.tag}>sample</Mono>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          </div>
        </Glass>
      </aside>
    </main>
  );
}
