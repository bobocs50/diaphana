import { useEffect, useRef, useState } from "react";
import { motionFrame, motionSeconds } from "./motions";
import styles from "./AclLesson.module.css";

export type KneeSide = "left" | "right";
type Props = { side: KneeSide; modelUrl: string; modelScale: number };
const drawer = "anterior-drawer";

export default function AclLesson({ side, modelUrl, modelScale }: Props) {
  const [view, setView] = useState<"3D" | "2D">("3D");
  const [step, setStep] = useState<"tear" | "motion">("tear");
  const [play, setPlay] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const host = useRef<HTMLDivElement>(null);
  const drawing = useRef<SVGGElement>(null);
  const viewer = useRef<Awaited<ReturnType<typeof import("./aclViewer").openAclViewer>> | null>(null);

  useEffect(() => {
    if (view !== "3D" || !host.current) return;
    const element = host.current;
    const abort = new AbortController();
    setStatus("loading");
    import("./aclViewer").then(({ openAclViewer }) => openAclViewer(element, side, modelUrl, modelScale, abort.signal))
      .then(result => {
        if (abort.signal.aborted) { result.dispose(); return; }
        viewer.current = result;
        setStatus("ready");
      }).catch(() => { if (!abort.signal.aborted) setStatus("error"); });
    return () => { abort.abort(); viewer.current?.dispose(); viewer.current = null; };
  }, [side, modelUrl, modelScale, view]);

  useEffect(() => {
    let frame = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const move = (metres: number) => {
      viewer.current?.setSlide(metres);
      drawing.current?.setAttribute("transform", "translate(" + (metres * 2800) + " 0)");
    };
    const run = () => {
      cancelAnimationFrame(frame);
      move(0);
      viewer.current?.setChapter(step);
      if (step === "tear" || (view === "3D" && status !== "ready")) return;
      if (reduced.matches) { move(motionFrame(drawer, 0.5, true).slide); return; }
      const start = performance.now();
      const advance = (now: number) => {
        const t = Math.min(1, (now - start) / (motionSeconds(drawer) * 1000));
        move(motionFrame(drawer, t).slide);
        if (t < 1) frame = requestAnimationFrame(advance);
      };
      frame = requestAnimationFrame(advance);
    };
    run();
    reduced.addEventListener("change", run);
    return () => { cancelAnimationFrame(frame); reduced.removeEventListener("change", run); };
  }, [step, play, view, status]);

  return <section className={styles.lesson} aria-label="ACL illustration">
    <header><h2>{side === "left" ? "Left" : "Right"} knee · ACL tear</h2>
      <div className={styles.buttons} aria-label="View">{(["2D", "3D"] as const).map(v =>
        <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>{v}</button>)}</div>
    </header>
    <div className={styles.buttons} aria-label="Chapters">
      <button type="button" aria-pressed={step === "tear"} onClick={() => setStep("tear")}>What tore?</button>
      <button type="button" aria-pressed={step === "motion"} onClick={() => { setStep("motion"); setPlay(n => n + 1); }}>Why can it give way?</button>
    </div>
    <p aria-live="polite">{step === "tear" ? "The red band is the anterior cruciate ligament (ACL). The gap illustrates a complete tear." : "The ACL normally limits how far the shin slides forward under the thigh. A torn ACL can let the shin shift farther, making the knee feel unstable."}</p>
    <div className={styles.picture}>
      {view === "3D" && <div className={styles.viewer} ref={host} />}
      {view === "3D" && status !== "ready" && <p className={styles.notice} role="status">{status === "loading" ? "Loading the knee…" : "The 3D view is unavailable."} <button type="button" onClick={() => setView("2D")}>Open 2D drawing</button></p>}
      {view === "2D" && <svg viewBox="0 0 400 250" role="img" aria-label="Side-view illustration of a complete ACL tear. The two red ends are separated. The shin moves toward the front in the movement chapter.">
        <text x="380" y="24" textAnchor="end">Front →</text>
        <path className={styles.bone} d="M130 -10h42l1 65q0 15 12 24q25 16 18 36q-5 18-24 19q-16 0-25-9q-12 12-28 6q-17-6-14-24q2-12 15-30q9-11 8-24z"/>
        <path className={styles.ligament} d="M153 110l11 12"/>
        <g ref={drawing}>
          <path className={styles.bone} d="M118 147q11-10 29-5q14 3 27-1q20-6 42 0q6 3 1 12q-4 10-18 15q-14 6-17 25l-3 66h-38l-4-64q-1-14-14-24q-17-14-5-24z"/>
          <path className={styles.ligament} d="M176 135l12 13"/>
        </g>
        <text x="215" y="70">Thigh bone</text><text x="240" y="201">Shin bone</text>
        <text x="36" y="125" fill="#aa292c">Torn ACL</text><path d="M101 122l51 4" stroke="#aa292c" fill="none"/>
      </svg>}
    </div>
    <footer><span>Illustration, movement exaggerated.</span>{step === "motion" && <button type="button" onClick={() => setPlay(n => n + 1)}>Replay movement</button>}{view === "3D" && step === "tear" && <span>Drag to rotate.</span>}</footer>
    <small className={styles.credit}>Reference model from the <a href="https://openanatomy.org/atlas-pages/atlas-spl-knee.html">SPL Knee Atlas</a>, Brigham and Women’s Hospital. The tear and movement are illustrated.</small>
  </section>;
}
