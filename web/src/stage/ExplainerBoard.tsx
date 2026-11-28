import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { partOf } from "../body3d/atlas";
import { sanitizeSvg } from "../live/svg";
import { BOARD, DRAW_SECONDS, partsOnDrawing, stepParts, type BoardSource, type Explainer } from "./board";
import { roughArrow, roughLine, roughLoop, roughRect } from "./rough";
import styles from "./Explainer.module.css";

/** Where the deck is: the slide shown, of how many in all, and whether it goes on by itself. */
export interface DeckAt {
  /** The slide shown, counted from 1 over every explanation in the deck. */
  at: number;
  total: number;
  playing: boolean;
  /** How long the slide has before the next one is drawn, in seconds. */
  seconds: number;
  /** The 3D is playing one of the knee's fixed movements for this slide. */
  illustration: boolean;
}

export type ExplainerBoardProps = {
  /** What to draw, or null while there is nothing yet. */
  explainer: Explainer | null;
  /** The box being told now: it and the ones before it are on the slide. */
  step: number;
  /** The question being answered, shown while its sketch is not there yet. */
  waitingFor: string | null;
  deck: DeckAt | null;
  /** The knee drawing of the drawing step, as SVG text with its parts named in data-part. */
  drawing: string;
  /** The drawing shows a right knee; a left knee is the same drawing mirrored. */
  mirrored: boolean;
  /** One slide back or on, through the whole deck. */
  onGo: (by: number) => void;
  /** To a box of the explanation that is shown. */
  onStep: (step: number) => void;
  onPause: (paused: boolean) => void;
};

const FROM: Record<BoardSource, string> = {
  answer: "From your visit · AI answer",
  sample: "Sample · your doctor's own words",
  summary: "From your visit · AI summary",
  doctor: "Your doctor's own words",
  demo: "Sample explanation, written for the demo",
};
/** The pen starts a moment after a new explanation is on the deck, once the eye is there. */
const START = 0.25;

const when = (at: number, lasts: number): CSSProperties => ({ "--at": `${at.toFixed(2)}s`, "--for": `${lasts.toFixed(2)}s` } as CSSProperties);

/** A stroke that draws itself: `at` seconds after it appears, in `lasts` seconds. */
function Ink({ d, at, lasts }: { d: string; at: number; lasts: number }) {
  return <path className={styles.ink} d={d} pathLength={1} style={when(at, lasts)} />;
}

/** A sentence written out: its words appear one after another, as a hand writes them. */
function Written({ text, at, lasts }: { text: string; at: number; lasts: number }) {
  const words = text.split(" ");
  const each = lasts / Math.max(1, words.length);
  return (
    <span className={styles.words} aria-label={text}>
      {words.map((w, i) => <span key={i} aria-hidden="true" className={styles.word} style={when(at + i * each, Math.max(0.12, each))}>{w} </span>)}
    </span>
  );
}

/** A hand-drawn frame as big as the element it lies in, whatever its text wraps to. */
function Frame({ seed, at, lasts, children, className, current, long }: { seed: number; at: number; lasts: number; children: ReactNode; className: string; current?: boolean; /** A long sentence is written smaller. */ long?: "m" | "l" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Layout sizes, so the scale the deck is shown at does not change what is measured.
    const observer = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={className} data-current={current || undefined} data-long={long}>
      {size && (
        <svg className={styles.frame} width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
          <Ink d={roughRect(size.w, size.h, seed)} at={at} lasts={lasts} />
        </svg>
      )}
      {children}
    </div>
  );
}

/** The knee drawing, traced by the pen and framed on its shapes, with a red loop drawn round the part in question. */
function KneeSketch({ drawing, mirrored, names, label, at }: { drawing: string; mirrored: boolean; names: readonly string[]; label: string; at: number }) {
  const host = useRef<HTMLDivElement>(null);
  const node = useRef<SVGSVGElement | null>(null);
  const asked = names.join("|");
  // The drawing itself: put in once, each of its shapes traced as a stroke before its colour comes.
  useLayoutEffect(() => {
    const el = host.current;
    const svg = sanitizeSvg(drawing);
    if (!el || !svg) return;
    svg.setAttribute("aria-hidden", "true");
    const shapes = Array.from(svg.querySelectorAll<SVGGeometryElement>("[data-part] path, [data-part] ellipse, [data-part] circle, [data-part] rect, [data-part] polygon, [data-part] line, [data-part] polyline"));
    shapes.forEach((shape, i) => {
      shape.setAttribute("pathLength", "1");
      shape.classList.add(styles.traced);
      shape.style.setProperty("--at", `${(at + (i / Math.max(1, shapes.length)) * DRAW_SECONDS * 0.7).toFixed(2)}s`);
    });
    el.replaceChildren(svg);
    node.current = svg;
    // Framed on its parts, so the joint fills the room it has and the labels' margin is left out.
    const boxes = Array.from(svg.querySelectorAll<SVGGraphicsElement>("[data-part]")).map((g) => g.getBBox()).filter((b) => b.width && b.height);
    if (boxes.length) {
      const left = Math.min(...boxes.map((b) => b.x)), top = Math.min(...boxes.map((b) => b.y));
      const right = Math.max(...boxes.map((b) => b.x + b.width)), bottom = Math.max(...boxes.map((b) => b.y + b.height));
      const pad = 14;
      svg.setAttribute("viewBox", `${left - pad} ${top - pad} ${right - left + 2 * pad} ${bottom - top + 2 * pad}`);
    }
    return () => {
      node.current = null;
    };
  }, [drawing, at]);
  // The loop: drawn again whenever another part is in question.
  useLayoutEffect(() => {
    const svg = node.current;
    if (!svg) return;
    const wanted = new Set(asked.split("|"));
    const boxes = Array.from(svg.querySelectorAll<SVGGraphicsElement>("[data-part]")).filter((g) => wanted.has(g.getAttribute("data-part") ?? "")).map((g) => g.getBBox()).filter((b) => b.width && b.height);
    if (!boxes.length) return;
    const left = Math.min(...boxes.map((b) => b.x)), top = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.width)), bottom = Math.max(...boxes.map((b) => b.y + b.height));
    const loop = document.createElementNS("http://www.w3.org/2000/svg", "path");
    // A loop a little wider than the part, and never so thin that a slim ligament is hidden under the line.
    loop.setAttribute("d", roughLoop((left + right) / 2, (top + bottom) / 2, Math.max((right - left) * 0.75, 20), Math.max((bottom - top) * 0.68, 20), 11));
    loop.setAttribute("pathLength", "1");
    loop.setAttribute("class", styles.loop);
    svg.appendChild(loop);
    return () => loop.remove();
  }, [drawing, at, asked]);
  return (
    <figure className={styles.knee}>
      <div ref={host} className={styles.kneeDrawing} data-mirrored={mirrored} />
      <figcaption key={asked} className={styles.kneeLabel}>{label}</figcaption>
    </figure>
  );
}

// One slide of the deck: paper with dots, the question, a handwritten headline, then the boxes drawn so far
// joined by arrows, the one of this slide written out in full, and the knee drawing with the part in
// question circled. Everything is drawn in, stroke by stroke, and every word of the explanation is on the
// slide. The way through the deck is on the slide too. Its size is fixed and the deck scales it (ReportPhase).
export function ExplainerBoard({ explainer, step, waitingFor, deck, drawing, mirrored, onGo, onStep, onPause }: ExplainerBoardProps) {
  const onDrawing = useMemo(() => partsOnDrawing(drawing), [drawing]);
  const steps = explainer?.steps ?? [];
  const at = Math.min(step, steps.length - 1);
  const circled = explainer ? stepParts(explainer, at).find((id) => onDrawing.has(id)) ?? explainer.partIds.find((id) => onDrawing.has(id)) : undefined;
  return (
    <article className={styles.sheet} style={{ width: BOARD.width, height: BOARD.height }} aria-label={explainer ? `Slide: ${explainer.headline}` : "Slides"}>
      {explainer ? (
        <div key={explainer.key} className={styles.sketch} data-alone={!circled}>
          <header className={styles.top}>
            <Frame className={styles.tag} seed={1} at={START} lasts={0.25}><span>{explainer.title}</span></Frame>
            {deck && <span className={styles.count} aria-label={`Slide ${deck.at} of ${deck.total}`}>{deck.at} / {deck.total}</span>}
          </header>
          <h2 className={styles.headline}>
            <Written text={explainer.headline} at={START + 0.1} lasts={0.4} />
            <svg className={styles.underline} viewBox="0 0 220 6" preserveAspectRatio="none" aria-hidden="true"><Ink d={roughLine(220, 2)} at={START + 0.4} lasts={0.3} /></svg>
          </h2>
          <div className={styles.columns}>
            <ol className={styles.steps} aria-live="polite">
              {steps.slice(0, at + 1).map((s, i) => {
                // The first box waits for the headline; a later one is drawn as soon as its slide comes.
                const from = i === 0 ? START + 0.6 : 0.1;
                return (
                  <li key={i} className={styles.step}>
                    {i > 0 && <svg className={styles.arrow} width="20" height="14" viewBox="0 0 20 14" aria-hidden="true"><Ink d={roughArrow(14, 20 + i)} at={0} lasts={0.16} /></svg>}
                    <Frame className={styles.box} seed={30 + i} at={from} lasts={0.4} current={i === at} long={s.text.length > 190 ? "l" : s.text.length > 110 ? "m" : undefined}>
                      <Written text={s.text} at={from + 0.15} lasts={Math.min(DRAW_SECONDS - 0.4, 0.3 + s.text.length * 0.012)} />
                    </Frame>
                  </li>
                );
              })}
              {explainer.askDoctor && <li className={styles.doctor}><Written text="Ask your doctor at your next visit." at={START + 1.2} lasts={0.5} /><span>Saved under “For my doctor” in Your visit</span></li>}
            </ol>
            {circled && <KneeSketch drawing={drawing} mirrored={mirrored} names={onDrawing.get(circled) ?? []} label={partOf("knee", circled)?.label ?? circled} at={START + 0.5} />}
          </div>
          <footer className={styles.foot}>
            <p className={styles.from}>{FROM[explainer.source]}{deck?.illustration && " · Illustration, movement exaggerated"}</p>
            {deck && (
              <div className={styles.player}>
                <div className={styles.dots} role="group" aria-label="Steps of this explanation">
                  {steps.map((_, i) => <button key={i} type="button" aria-label={`Step ${i + 1}`} aria-current={i === at ? "step" : undefined} onClick={() => onStep(i)} />)}
                </div>
                <button type="button" className={styles.round} aria-label="Back" disabled={deck.at <= 1} onClick={() => onGo(-1)}><ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" /></button>
                <button type="button" className={styles.round} aria-label={deck.playing ? "Pause" : "Play"} onClick={() => onPause(deck.playing)}>
                  {deck.playing ? <Pause size={13} strokeWidth={2.4} aria-hidden="true" /> : <Play size={13} strokeWidth={2.4} aria-hidden="true" />}
                </button>
                <button type="button" className={styles.round} aria-label="Next" disabled={deck.at >= deck.total} onClick={() => onGo(1)}><ArrowRight size={14} strokeWidth={2.2} aria-hidden="true" /></button>
              </div>
            )}
          </footer>
          {/* A thin line along the foot of the slide: how long it still has before the next one is drawn */}
          {deck?.playing && <i key={`${at}`} className={styles.progress} style={{ "--for": `${deck.seconds.toFixed(2)}s` } as CSSProperties} aria-hidden="true" />}
        </div>
      ) : waitingFor ? (
        <div key="waiting" className={styles.sketch}>
          <header className={styles.top}><Frame className={styles.tag} seed={1} at={0} lasts={0.25}><span>{waitingFor}</span></Frame></header>
          <p className={styles.waiting} role="status">Sketching your answer<span aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>
          <svg className={styles.scribble} viewBox="0 0 220 6" preserveAspectRatio="none" aria-hidden="true"><path className={styles.pencil} d={roughLine(220, 5)} pathLength={1} /></svg>
        </div>
      ) : (
        <div key="empty" className={styles.sketch}>
          <p className={styles.waiting}>Your slides appear here.</p>
        </div>
      )}
    </article>
  );
}
