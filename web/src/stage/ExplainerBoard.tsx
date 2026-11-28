import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "motion/react";
import { Play } from "lucide-react";
import { partOf } from "../body3d/atlas";
import { DURATION, EASE_ENTER } from "../kit";
import { sanitizeSvg } from "../live/svg";
import { BOARD, motionFor, partsOnDrawing, type BoardSource, type Explainer } from "./board";
import type { MotionName } from "./stageApi";
import { roughArrow, roughLine, roughLoop, roughRect } from "./rough";
import styles from "./Explainer.module.css";

export type ExplainerBoardProps = {
  /** What to draw, or null while the answer is on its way. */
  explainer: Explainer | null;
  /** The question being answered, shown while its sketch is not there yet. */
  waitingFor: string | null;
  /** The knee drawing of the drawing step, as SVG text with its parts named in data-part. */
  drawing: string;
  /** The drawing shows a right knee; a left knee is the same drawing mirrored. */
  mirrored: boolean;
  /** Play one of the knee's fixed movements in the scene beside the board. */
  onMotion: (name: MotionName) => void;
};

const FOOT: Record<BoardSource, string> = {
  answer: "AI answer from your visit",
  sample: "Sample answer: your doctor's own words",
  summary: "AI summary of your visit",
  doctor: "Your doctor's own words",
};
/** The camera is still on its way when the board appears: the pen starts once it is nearly there. */
const START = 0.55;
/** The whole sketch draws itself in about this long. */
const DRAW = 1.5;

const when = (at: number, lasts: number): CSSProperties => ({ "--at": `${(START + at).toFixed(2)}s`, "--for": `${lasts.toFixed(2)}s` } as CSSProperties);

/** A stroke that draws itself: `at` seconds after the board appears, in `lasts` seconds. */
function Ink({ d, at, lasts, red = false }: { d: string; at: number; lasts: number; red?: boolean }) {
  return <path className={styles.ink} data-red={red || undefined} d={d} pathLength={1} style={when(at, lasts)} />;
}

/** A hand-drawn frame as big as the element it lies in, whatever its text wraps to. */
function Frame({ seed, at, lasts, children, className }: { seed: number; at: number; lasts: number; children: ReactNode; className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Layout sizes, so the board's place in the scene does not change what is measured.
    const observer = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={className}>
      {size && (
        <svg className={styles.frame} width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
          <Ink d={roughRect(size.w, size.h, seed)} at={at} lasts={lasts} />
        </svg>
      )}
      {children}
    </div>
  );
}

/** The knee drawing, framed on its shapes, with a red loop drawn round the part in question. */
function KneeSketch({ drawing, mirrored, names, label }: { drawing: string; mirrored: boolean; names: readonly string[]; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const asked = names.join("|");
  useLayoutEffect(() => {
    const el = host.current;
    const node = sanitizeSvg(drawing);
    if (!el || !node) return;
    node.setAttribute("aria-hidden", "true");
    el.replaceChildren(node);
    const wanted = new Set(asked.split("|"));
    // The board is put into the scene a frame after it is made, and shapes cannot be measured before that:
    // the drawing is framed and the loop drawn as soon as it has a size.
    let done = false;
    const build = () => {
      if (done || !node.isConnected) return;
      // Boxes as [left, top, right, bottom] in the drawing's own units.
      type Box = [number, number, number, number];
      const boxes: { box: Box; asked: boolean }[] = [];
      node.querySelectorAll<SVGGraphicsElement>("[data-part]").forEach((g) => {
        const b = g.getBBox();
        if (b.width && b.height) boxes.push({ box: [b.x, b.y, b.x + b.width, b.y + b.height], asked: wanted.has(g.getAttribute("data-part") ?? "") });
      });
      const around = (list: Box[]): Box | null => (list.length ? [Math.min(...list.map((b) => b[0])), Math.min(...list.map((b) => b[1])), Math.max(...list.map((b) => b[2])), Math.max(...list.map((b) => b[3]))] : null);
      const frame = around(boxes.map((b) => b.box)), part = around(boxes.filter((b) => b.asked).map((b) => b.box));
      if (!frame) return;
      done = true;
      const pad = 14;
      node.setAttribute("viewBox", `${frame[0] - pad} ${frame[1] - pad} ${frame[2] - frame[0] + 2 * pad} ${frame[3] - frame[1] + 2 * pad}`);
      if (!part) return;
      const loop = document.createElementNS("http://www.w3.org/2000/svg", "path");
      // A loop a little wider than the part, and never so thin that a slim ligament is hidden under the line.
      const rx = Math.max((part[2] - part[0]) * 0.75, 20), ry = Math.max((part[3] - part[1]) * 0.68, 20);
      loop.setAttribute("d", roughLoop((part[0] + part[2]) / 2, (part[1] + part[3]) / 2, rx, ry, 11));
      loop.setAttribute("pathLength", "1");
      loop.setAttribute("class", styles.loop);
      node.appendChild(loop);
    };
    const observer = new ResizeObserver(build);
    observer.observe(el);
    build();
    return () => observer.disconnect();
  }, [drawing, asked]);
  return (
    <figure className={styles.knee} style={when(DRAW * 0.3, 0.4)}>
      <div ref={host} className={styles.kneeDrawing} data-mirrored={mirrored} />
      <figcaption className={styles.kneeLabel} style={when(DRAW * 0.85, 0.3)}>{label}</figcaption>
    </figure>
  );
}

// The explainer board: paper with dots, a handwritten headline, a few boxes joined by arrows, and the knee
// drawing with the part in question circled, all drawn in as if by a pen. It stands in the 3D scene beside
// the knee (StageBody `stand`), so its size is fixed and its words must fit: longer text is written smaller.
export function ExplainerBoard({ explainer, waitingFor, drawing, mirrored, onMotion }: ExplainerBoardProps) {
  const onDrawing = useMemo(() => partsOnDrawing(drawing), [drawing]);
  // The board a movement was last played from: it then says that the movement is an illustration (D-028).
  const [played, setPlayed] = useState<string | null>(null);
  // A movement is offered once, on the first box it belongs to.
  const moves = useMemo(() => {
    const seen = new Set<string>();
    return (explainer?.steps ?? []).map((s) => {
      const m = motionFor(s.partIds);
      if (!m || seen.has(m.name)) return null;
      seen.add(m.name);
      return m;
    });
  }, [explainer]);
  const circled = explainer?.partIds.find((id) => onDrawing.has(id));
  const letters = explainer ? explainer.headline.length + explainer.steps.reduce((sum, s) => sum + s.text.length, 0) : 0;
  const steps = explainer?.steps ?? [];
  const gap = DRAW * 0.55 / Math.max(1, steps.length);
  return (
    <motion.article
      className={styles.sheet}
      style={{ width: BOARD.width, height: BOARD.height }}
      aria-label={explainer ? `Sketch: ${explainer.headline}` : "Sketch"}
      aria-live="polite"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: DURATION.slow, ease: EASE_ENTER } }}
      exit={{ opacity: 0, transition: { duration: DURATION.mid, ease: EASE_ENTER } }}
    >
      {explainer ? (
        <div key={explainer.key} className={styles.sketch} data-dense={letters > 330 ? "l" : letters > 220 ? "m" : "s"} data-alone={!circled}>
          <Frame className={styles.tag} seed={1} at={0} lasts={0.25}><span className={styles.written} style={when(0, 0.25)}>{explainer.tag}</span></Frame>
          <h2 className={styles.headline}>
            <span className={styles.written} style={when(0.1, 0.3)}>{explainer.headline}</span>
            <svg className={styles.underline} viewBox="0 0 220 6" preserveAspectRatio="none" aria-hidden="true"><Ink d={roughLine(220, 2)} at={0.2} lasts={0.3} /></svg>
          </h2>
          <div className={styles.columns}>
            <ol className={styles.steps}>
              {steps.map((s, i) => (
                <li key={i} className={styles.step}>
                  {i > 0 && <svg className={styles.arrow} width="20" height="18" viewBox="0 0 20 18" aria-hidden="true"><Ink d={roughArrow(18, 20 + i)} at={DRAW * 0.25 + i * gap - 0.12} lasts={0.16} /></svg>}
                  <Frame className={styles.box} seed={30 + i} at={DRAW * 0.25 + i * gap} lasts={0.34}>
                    <span className={styles.written} style={when(DRAW * 0.25 + i * gap + 0.05, 0.3)}>{s.text}</span>
                    {moves[i] && (
                      <button type="button" className={`${styles.play} ${styles.written}`} style={when(DRAW * 0.25 + i * gap + 0.2, 0.3)} aria-label={moves[i].label} title={moves[i].label} onClick={() => { onMotion(moves[i]!.name); setPlayed(explainer.key); }}>
                        <Play size={11} strokeWidth={2.4} aria-hidden="true" />
                      </button>
                    )}
                  </Frame>
                </li>
              ))}
            </ol>
            {circled && <KneeSketch drawing={drawing} mirrored={mirrored} names={onDrawing.get(circled) ?? []} label={partOf("knee", circled)?.label ?? circled} />}
          </div>
          <p className={styles.foot} style={when(DRAW * 0.9, 0.3)}>{FOOT[explainer.source]}{explainer.askDoctor && " · Ask your doctor at your next visit"}{played === explainer.key && " · Illustration, movement exaggerated"}</p>
        </div>
      ) : (
        <div key="waiting" className={styles.sketch}>
          {waitingFor && <Frame className={styles.tag} seed={1} at={-START} lasts={0.25}><span>{waitingFor}</span></Frame>}
          <p className={styles.waiting} role="status">Sketching your answer<span aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>
          <svg className={styles.scribble} viewBox="0 0 220 6" preserveAspectRatio="none" aria-hidden="true"><path className={styles.pencil} d={roughLine(220, 5)} pathLength={1} /></svg>
        </div>
      )}
    </motion.article>
  );
}
