import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { partOf } from "../body3d/atlas";
import { DURATION, EASE_ENTER } from "../kit";
import { saidAt, type Deck, type DeckSource, type Slide } from "./slides";
import { BOARD_ATTR } from "./SlidePointer";
import { clock, type Bubble, type Finding } from "./visit";
import styles from "./Report.module.css";

export type SlideDeckProps = {
  deck: Deck;
  /** The summary is still being written. */
  loading: boolean;
  bubbles: readonly Bubble[];
  /** What the doctor marked, for the colour and the note beside a structure's name. */
  findings: readonly Finding[];
  date: string;
  /** The case's own region, as its button says it: "Left knee". */
  caseLabel: string;
  /** What can be shown and hidden where the camera is: the knee's groups, or the body's systems. */
  groups: { group: string; count: number; shown: boolean }[];
  onGroup: (group: string) => void;
  /** Whether the camera is out on the whole body. */
  zoomedOut: boolean;
  onZoom: (out: boolean) => void;
  /** The step on the board changed: the structures it is about, or the Explore step. */
  onStep: (partIds: string[], explore: boolean) => void;
};

/** The last step of every run: the patient looks around alone. */
const EXPLORE = "explore";
const SOURCE: Record<DeckSource, string> = {
  summary: "Written by AI from your doctor's words",
  facts: "From your visit, in plain words",
  sample: "Sample: your doctor's own words, no AI summary",
};
// Shown when nothing was said at all: a notice about the app, not about the patient.
const NOTHING: Slide = { key: "nothing", kicker: "Your visit", line: "Nothing was recorded in this visit.", more: ["Go back to the visit and press Listen, or play the sample visit."], partIds: [], from: null, to: null };

/** A short sentence can be large; a long one steps down so the slide never scrolls for one idea. */
const sizeOf = (line: string) => (line.length <= 80 ? "l" : line.length <= 150 ? "m" : "s");

// A step swaps in from the side it was asked from and leaves the other way, quicker than it came
// (docs/DESIGN.md 7); its words follow the frame, one after another.
const swap: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 18, filter: "blur(3px)" }),
  center: { opacity: 1, x: 0, filter: "blur(0px)", transition: { duration: DURATION.slow, ease: EASE_ENTER, staggerChildren: 0.04 } },
  exit: (dir: number) => ({ opacity: 0, x: dir * -10, filter: "blur(2px)", transition: { duration: DURATION.fast, ease: EASE_ENTER } }),
};
const fade: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1, transition: { duration: DURATION.fast } },
  exit: { opacity: 0, transition: { duration: DURATION.fast } },
};
const word: Variants = { enter: { opacity: 0, y: 6 }, center: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE_ENTER } } };
const still: Variants = { enter: {}, center: {} };

// The visit as slides on one board: a big line in plain words, one idea per step, numbered, with Back and
// Continue. The last step hands the body over to the patient.
export function SlideDeck({ deck, loading, bubbles, findings, date, caseLabel, groups, onGroup, zoomedOut, onZoom, onStep }: SlideDeckProps) {
  const reduce = useReducedMotion() ?? false;
  const slides = useMemo(() => (deck.slides.length ? deck.slides : [NOTHING]), [deck.slides]);
  const keys = useMemo(() => [...slides.map((s) => s.key), EXPLORE], [slides]);
  // The step is kept by name: a question asked later adds a slide, and the reader must stay where they are.
  const [at, setAt] = useState(keys[0]);
  const [dir, setDir] = useState(1);
  const [transcript, setTranscript] = useState(false);
  const index = Math.max(0, keys.indexOf(at));
  const slide = index < slides.length ? slides[index] : null;
  const go = (to: number) => {
    if (to < 0 || to >= keys.length || to === index) return;
    setDir(to > index ? 1 : -1);
    setAt(keys[to]);
  };

  // The camera follows the board: to the structure a slide is about, out to the whole body on Explore.
  const parts = slide?.partIds.join(",") ?? "";
  const explore = !loading && slide === null;
  useEffect(() => {
    if (!loading) onStep(parts ? parts.split(",") : [], explore);
  }, [loading, parts, explore, onStep]);

  const onKey = (e: KeyboardEvent) => {
    if (loading || transcript || (e.target as HTMLElement).closest("input, textarea")) return;
    if (e.key === "ArrowRight") go(index + 1);
    if (e.key === "ArrowLeft") go(index - 1);
  };
  const view = transcript ? "transcript" : loading ? "loading" : keys[index];
  const stepping = !transcript && !loading;
  const item = reduce ? still : word;

  return (
    <motion.section
      className={styles.deck}
      aria-label="Your visit, step by step"
      onKeyDown={onKey}
      // The board rises once the camera has settled on the structure: the picture first, then the words.
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0, transition: { duration: reduce ? DURATION.mid : 0.5, ease: EASE_ENTER, delay: reduce ? 0 : 0.4 } }}
      exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } }}
    >
      <div className={styles.card} {...{ [BOARD_ATTR]: "" }}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>Your visit · {date}</p>
          {stepping && <p className={styles.count} aria-label={`Step ${index + 1} of ${keys.length}`}>{index + 1} / {keys.length}</p>}
        </header>
        <div className={styles.body} aria-live="polite">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div key={view} className={styles.slide} custom={dir} variants={reduce ? fade : swap} initial="enter" animate="center" exit="exit">
              {transcript ? (
                <>
                  <motion.h2 className={styles.kicker} variants={item}>What your doctor said</motion.h2>
                  {bubbles.length === 0 && <motion.p className={styles.note} variants={item}>Nothing was recorded in this visit.</motion.p>}
                  <motion.ol className={styles.spoken} variants={item}>
                    {bubbles.map((b) => <li key={b.id}><span className={styles.time}>{clock(b.at)}</span>{b.text}</li>)}
                  </motion.ol>
                </>
              ) : loading ? (
                <>
                  <motion.h2 className={styles.kicker} variants={item}>Your summary</motion.h2>
                  <motion.p className={`${styles.line} ${styles.waiting}`} data-size="l" role="status" variants={item}>Putting your visit into plain words</motion.p>
                </>
              ) : slide ? (
                <>
                  <motion.h2 className={styles.kicker} variants={item}>{slide.kicker}</motion.h2>
                  <motion.p className={styles.line} data-size={sizeOf(slide.line)} variants={item}>{slide.line}</motion.p>
                  {slide.more.length > 0 && (
                    <motion.ul className={styles.more} variants={item}>{slide.more.map((m, i) => <li key={i}>{m}</li>)}</motion.ul>
                  )}
                  {(slide.partIds.length > 0 || saidAt(slide)) && (
                    <motion.div className={styles.about} variants={item}>
                      {slide.partIds.map((id) => {
                        const found = findings.find((f) => f.id === id);
                        // The manifest's label and the doctor's own note; never a name of our own (R3).
                        const label = partOf("knee", id)?.label ?? id;
                        // Without a model the route's note is only the name the doctor used, which the label already says.
                        const note = found?.note && found.note.toLowerCase() !== label.toLowerCase() ? found.note : "";
                        return (
                          <p key={id} className={styles.part}>
                            <i className={styles.dot} data-kind={found?.kind ?? "noted"} />
                            {label}
                            {note && <span>{note}</span>}
                          </p>
                        );
                      })}
                      {saidAt(slide) && <p className={styles.said}>Said at {saidAt(slide)}</p>}
                    </motion.div>
                  )}
                </>
              ) : (
                <>
                  <motion.h2 className={styles.kicker} variants={item}>Explore</motion.h2>
                  <motion.p className={styles.line} data-size="l" variants={item}>Now look around for yourself.</motion.p>
                  <motion.div className={styles.views} role="group" aria-label="Where to look" variants={item}>
                    <button type="button" className={styles.view} aria-pressed={!zoomedOut} onClick={() => onZoom(false)}>{caseLabel}</button>
                    <button type="button" className={styles.view} aria-pressed={zoomedOut} onClick={() => onZoom(true)}>Whole body</button>
                  </motion.div>
                  <motion.div className={styles.shown} role="group" aria-label={zoomedOut ? "Shown in the body" : "Shown in the knee"} variants={item}>
                    {groups.map((g) => (
                      <button key={g.group} type="button" className={styles.group} aria-pressed={g.shown} onClick={() => onGroup(g.group)}>{g.group}<span>{g.count}</span></button>
                    ))}
                  </motion.div>
                  <motion.p className={styles.hint} variants={item}>Drag to turn · scroll to zoom · tap a part</motion.p>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        {/* The foot is always there, so the board keeps its height whatever it shows */}
        <footer className={styles.foot}>
          {transcript ? (
            <button type="button" className={styles.back} onClick={() => setTranscript(false)}><ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />Back to the slides</button>
          ) : (
            <>
              <button type="button" className={styles.back} disabled={loading || index === 0} onClick={() => go(index - 1)}><ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />Back</button>
              <nav className={styles.steps} aria-label="Steps">
                {!loading && keys.map((key, i) => (
                  <button key={key} type="button" className={styles.dash} data-state={i < index ? "done" : "ahead"} aria-current={i === index ? "step" : undefined} aria-label={`Step ${i + 1} of ${keys.length}: ${i < slides.length ? slides[i].kicker : "Explore"}`} onClick={() => go(i)} />
                ))}
              </nav>
              <button type="button" className={styles.next} disabled={loading || index === keys.length - 1} onClick={() => go(index + 1)}>{index === slides.length - 1 ? "Explore" : "Continue"}<ArrowRight size={15} strokeWidth={2} aria-hidden="true" /></button>
            </>
          )}
        </footer>
      </div>
      <div className={styles.caption}>
        <p>{!loading && deck.slides.length > 0 && SOURCE[deck.source]}<span>Not medical advice</span></p>
        {/* Quiet on purpose: the slides are the report, the transcript is the record behind them */}
        {!transcript && <button type="button" className={styles.toggle} onClick={() => setTranscript(true)}>Full transcript</button>}
      </div>
    </motion.section>
  );
}
