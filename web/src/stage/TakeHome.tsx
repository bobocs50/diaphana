import type { KeyboardEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { DURATION, EASE_ENTER } from "../kit";
import type { Fact } from "../live/types";
import { saidAt, type Digest, type DigestSource, type Topic } from "./summary";
import { clock, type Bubble, type Finding, type Source } from "./visit";
import styles from "./TakeHome.module.css";

/** The take-home's two pages: the visit as it was, and the knee to explore. */
export type Tab = "visit" | "explore";
const TABS: { id: Tab; label: string }[] = [{ id: "visit", label: "Your visit" }, { id: "explore", label: "Explore" }];

/** The two pages as one small control, for the top of the stage. */
export function TakeHomeTabs({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const keys = (e: KeyboardEvent) => {
    const at = TABS.findIndex((t) => t.id === tab);
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : -1;
    if (to < 0 || to >= TABS.length) return;
    e.stopPropagation();
    onTab(TABS[to].id);
    (e.currentTarget.children[to] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className={styles.tabs} role="tablist" aria-label="Your take-home" onKeyDown={keys}>
      {TABS.map((t) => (
        <button key={t.id} type="button" role="tab" id={`takehome-${t.id}`} aria-selected={tab === t.id} aria-controls="takehome-page" tabIndex={tab === t.id ? 0 : -1} onClick={() => onTab(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

export type TakeHomeProps = {
  date: string;
  digest: Digest;
  /** The summary is still being written. */
  loading: boolean;
  bubbles: readonly Bubble[];
  /** What the doctor marked: named under the summary's first line, each with the doctor's own word for it. */
  findings: readonly Finding[];
  /** The visit's plain-word facts, when they are not already the summary. */
  facts: readonly Fact[];
  /** Pages to read on, found for what the visit calls the problem. */
  sources: readonly Source[];
  onTopic: (topic: Topic) => void;
};

const SOURCE: Record<DigestSource, { tag: string; line: string }> = {
  summary: { tag: "AI summary", line: "Written by AI from your doctor's words" },
  facts: { tag: "From your visit", line: "From your visit, in plain words" },
  sample: { tag: "Sample", line: "Sample: your doctor's own words, no AI summary" },
  demo: { tag: "Sample", line: "Sample visit, written for the demo: not from a real visit" },
};

// "Your visit": the visit as it was, as a page of glass cards beside the whole body. What you have stands
// first and large, with the structures the doctor marked; then what happens next and what to watch for,
// the parts of the visit with their times (a tap draws one on the deck), the questions kept for the
// doctor, and everything the doctor said, sentence by sentence. The other page, Explore, is the deck and
// its ask box (ReportPhase).
export function TakeHome(p: TakeHomeProps) {
  const reduce = useReducedMotion() ?? false;
  const empty = p.bubbles.length === 0;
  const { digest } = p;
  const [first, ...rest] = digest.blocks;
  return (
    <motion.section
      className={styles.home}
      id="takehome-page"
      role="tabpanel"
      aria-labelledby="takehome-visit"
      aria-label="Your visit"
      data-keeps-clear
      initial={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0, transition: { duration: reduce ? DURATION.mid : DURATION.slow, ease: EASE_ENTER, delay: reduce ? 0 : 0.12 } }}
      exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } }}
    >
      <article className={`${styles.sheet} ${styles.hero}`}>
        <header className={styles.kicker}>
          <span>Your visit · {p.date}</span>
          {!p.loading && !empty && <span className={styles.tag}>{SOURCE[digest.source].tag}</span>}
        </header>
        {p.loading ? (
          <p className={`${styles.headline} ${styles.waiting}`} role="status">Putting your visit into plain words</p>
        ) : empty || !first ? (
          <>
            <h2 className={styles.headline}>Nothing was recorded in this visit.</h2>
            <p className={styles.text}>Go back to the visit and press Listen, or play the sample visit.</p>
          </>
        ) : (
          <>
            <p className={styles.label}>{first.kicker}</p>
            <h2 className={styles.headline}>{first.lines[0]}</h2>
            {first.lines.slice(1).map((line, i) => <p key={i} className={styles.second}>{line}</p>)}
            {p.findings.length > 0 && (
              <ul className={styles.findings} aria-label="Named in your visit">
                {p.findings.map((f) => (
                  <li key={f.id} data-kind={f.kind}>
                    {f.label}
                    {/* Without a model the route's note is only the name the doctor used, which the label already says. */}
                    {f.note && f.note.toLowerCase() !== f.label.toLowerCase() && <span>{f.note}</span>}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </article>

      {!p.loading && !empty && (
        <>
          {rest.map((b) => (
            <article key={b.key} className={styles.sheet}>
              <h3 className={styles.label}>{b.kicker}</h3>
              <ul className={styles.rows}>{b.lines.map((line, k) => <li key={k}>{line}</li>)}</ul>
            </article>
          ))}
          {digest.topics.length > 0 && (
            <article className={styles.sheet}>
              <h3 className={styles.label}>Parts of your visit</h3>
              <ul className={styles.parts}>
                {digest.topics.map((t) => (
                  <li key={t.key}>
                    <button type="button" onClick={() => p.onTopic(t)}>
                      <span className={styles.time}>{saidAt(t) ? clock(t.from ?? 0) : ""}</span>
                      <span>{t.title}</span>
                      <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className={styles.fine}>Tap one to see it drawn beside your knee.</p>
            </article>
          )}
          {digest.forDoctor.length > 0 && (
            <article className={styles.sheet}>
              <h3 className={styles.label}>For my doctor</h3>
              <ul className={styles.rows}>{digest.forDoctor.map((q) => <li key={q}>{q}</li>)}</ul>
              <p className={styles.fine}>Questions this visit left open, to bring to the next one.</p>
            </article>
          )}
          <article className={`${styles.sheet} ${styles.wide}`}>
            <h3 className={styles.label}>What your doctor said</h3>
            <ol className={styles.spoken}>{p.bubbles.map((b) => <li key={b.id}><span className={styles.time}>{clock(b.at)}</span>{b.text}</li>)}</ol>
          </article>
          {p.facts.length > 0 && (
            <article className={styles.sheet}>
              <h3 className={styles.label}>Good to know</h3>
              {p.facts.slice(0, 4).map((f, i) => (
                <div key={i}>
                  <p className={styles.fact}>{f.head}</p>
                  {f.body && <p className={styles.text}>{f.body}</p>}
                </div>
              ))}
            </article>
          )}
          {p.sources.length > 0 && (
            <article className={styles.sheet}>
              <h3 className={styles.label}>Read more{p.sources.some((s) => s.sample) && " · sample"}</h3>
              <ul className={styles.links}>
                {p.sources.slice(0, 4).map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}
              </ul>
              <p className={styles.fine}>Trusted medical sites, found for your diagnosis.</p>
            </article>
          )}
          <p className={`${styles.fine} ${styles.wide}`}>{SOURCE[digest.source].line} · Not medical advice</p>
        </>
      )}
    </motion.section>
  );
}
