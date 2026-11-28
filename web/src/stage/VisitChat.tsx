import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUp } from "lucide-react";
import { DURATION, EASE_ENTER } from "../kit";
import { saidAt, type Digest, type DigestSource, type Topic } from "./summary";
import type { Fact } from "../live/types";
import { clock, type Asked, type Bubble, type Finding, type Source } from "./visit";
import styles from "./Chat.module.css";

/** One turn of the chat after the summary: a question with its answer, or a topic the patient tapped. */
export type Turn =
  | { kind: "asked"; id: number; asked: Asked }
  | { kind: "topic"; id: number; topic: Topic; /** The doctor's own sentences from that part of the visit. */ words: Bubble[] };

export type VisitChatProps = {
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
  turns: readonly Turn[];
  /** The question that is being answered right now. */
  pending: string | null;
  suggestions: readonly string[];
  /** What stands in the ask box; a tap on a structure in 3D writes a question into it. */
  draft: string;
  /** The turn whose sketch is on the board, if any. */
  onBoard: number | null;
  onDraft: (text: string) => void;
  onAsk: (question: string) => void;
  onTopic: (topic: Topic) => void;
  /** Draw a turn's sketch on the board again. */
  onSketch: (turn: Turn) => void;
};

const SOURCE: Record<DigestSource, { tag: string; line: string }> = {
  summary: { tag: "AI summary", line: "Written by AI from your doctor's words" },
  facts: { tag: "From your visit", line: "From your visit, in plain words" },
  sample: { tag: "Sample", line: "Sample: your doctor's own words, no AI summary" },
};
/** The transcript shows this many sentences until the patient asks for all of them. */
const FEW = 3;

/** "orthoinfo.aaos.org": where a link goes says more in a narrow column than a page's long title. */
const site = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

function Sources({ sources }: { sources: readonly Source[] }) {
  if (sources.length === 0) return null;
  return (
    <p className={styles.sources}>
      <span>{sources.some((s) => s.sample) ? "Sample sources" : "Read more"}</span>
      {sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>{site(s.url)}</a>)}
    </p>
  );
}

// The take-home as a chat on the right: first the summary of the visit, then what the doctor said, then
// whatever the patient asks. Every answer also draws itself on the board in the 3D scene (ReportPhase).
export function VisitChat({ date, digest, loading, bubbles, findings, facts, sources, turns, pending, suggestions, draft, onBoard, onDraft, onAsk, onTopic, onSketch }: VisitChatProps) {
  const reduce = useReducedMotion() ?? false;
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [all, setAll] = useState(false);
  const busy = pending !== null;
  const empty = bubbles.length === 0;

  // The newest turn is what the patient is waiting for: the log follows it.
  const count = turns.length;
  useEffect(() => {
    const el = log.current;
    if (el && (count > 0 || busy)) el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [count, busy, reduce]);
  // A question written by a tap on the body is there to be sent or changed: the box takes the keyboard.
  useEffect(() => {
    if (draft) field.current?.focus({ preventScroll: true });
  }, [draft]);
  // The ask box is where the patient starts; a finger does not get a keyboard thrown up unasked.
  useEffect(() => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) field.current?.focus({ preventScroll: true });
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = draft.trim();
    if (!q || busy) return;
    onAsk(q);
    onDraft("");
  };
  const shown = all ? bubbles : bubbles.slice(0, FEW);

  return (
    <motion.section
      className={styles.chat}
      aria-label="Your visit"
      data-keeps-clear
      initial={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0, transition: { duration: reduce ? DURATION.mid : DURATION.slow, ease: EASE_ENTER, delay: reduce ? 0 : 0.12 } }}
      exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } }}
    >
      <div className={styles.panel}>
        <div ref={log} className={styles.log} role="log" aria-live="polite" aria-label="Your visit and your questions">
          <article className={styles.summary} aria-label="Summary of your visit">
            <header className={styles.kicker}>
              <span>Your visit · {date}</span>
              {!loading && !empty && <span className={styles.tag}>{SOURCE[digest.source].tag}</span>}
            </header>
            {loading ? (
              <p className={`${styles.lead} ${styles.waiting}`} role="status">Putting your visit into plain words</p>
            ) : empty ? (
              <>
                <p className={styles.lead}>Nothing was recorded in this visit.</p>
                <p className={styles.text}>Go back to the visit and press Listen, or play the sample visit.</p>
              </>
            ) : (
              <>
                {digest.blocks.map((b, i) => (
                  <section key={b.key} className={styles.block}>
                    <h3 className={styles.label}>{b.kicker}</h3>
                    <ul className={styles.rows} data-lead={i === 0 || undefined}>{b.lines.map((line, k) => <li key={k}>{line}</li>)}</ul>
                    {i === 0 && findings.length > 0 && (
                      <ul className={styles.findings} aria-label="Named in your visit">
                        {findings.map((f) => (
                          <li key={f.id} data-kind={f.kind}>
                            {f.label}
                            {/* Without a model the route's note is only the name the doctor used, which the label already says. */}
                            {f.note && f.note.toLowerCase() !== f.label.toLowerCase() && <span>{f.note}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
                {digest.topics.length > 0 && (
                  <section className={styles.block}>
                    <h3 className={styles.label}>Parts of your visit</h3>
                    <div className={styles.topics}>
                      {digest.topics.map((t) => (
                        <button key={t.key} type="button" className={styles.topic} onClick={() => onTopic(t)}>
                          {t.title}
                          {saidAt(t) && <span>{clock(t.from ?? 0)}</span>}
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                {digest.forDoctor.length > 0 && (
                  <section className={styles.block}>
                    <h3 className={styles.label}>For my doctor</h3>
                    <ul className={styles.rows}>{digest.forDoctor.map((q) => <li key={q}>{q}</li>)}</ul>
                  </section>
                )}
                <p className={styles.fine}>{SOURCE[digest.source].line}</p>
              </>
            )}
          </article>

          {!empty && (
            <article className={styles.said} aria-label="What your doctor said">
              <header className={styles.kicker}><span>What your doctor said</span></header>
              <ol className={styles.spoken}>
                {shown.map((b) => <li key={b.id}><span className={styles.time}>{clock(b.at)}</span>{b.text}</li>)}
              </ol>
              {bubbles.length > FEW && (
                <button type="button" className={styles.toggle} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : "Full transcript"}</button>
              )}
            </article>
          )}

          {!empty && facts.length > 0 && (
            <article className={styles.said} aria-label="Good to know">
              <header className={styles.kicker}><span>Good to know</span></header>
              {facts.slice(0, 4).map((f, i) => (
                <section key={i} className={styles.block}>
                  <h3 className={styles.fact}>{f.head}</h3>
                  {f.body && <p className={styles.text}>{f.body}</p>}
                </section>
              ))}
            </article>
          )}
          {!empty && sources.length > 0 && (
            <article className={styles.said} aria-label="Read more">
              <header className={styles.kicker}>
                <span>Read more</span>
                {sources.some((s) => s.sample) && <span className={styles.tag}>Sample</span>}
              </header>
              <p className={styles.fine}>Trusted medical sites, found for your diagnosis.</p>
              <ul className={styles.links}>
                {sources.slice(0, 4).map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}
              </ul>
            </article>
          )}

          {turns.map((turn) =>
            turn.kind === "asked" ? (
              <div key={turn.id} className={styles.turn}>
                <p className={styles.question}>{turn.asked.question}</p>
                <article className={styles.answer} data-on-board={onBoard === turn.id || undefined}>
                  <header className={styles.kicker}>
                    <span>{turn.asked.head}</span>
                    {turn.asked.sample && <span className={styles.tag}>Sample answer</span>}
                  </header>
                  <p className={styles.text}>{turn.asked.body}</p>
                  {turn.asked.askDoctor && <p className={styles.askDoctor}>Ask your doctor at your next visit</p>}
                  <Sources sources={turn.asked.sources} />
                  <button type="button" className={styles.toggle} onClick={() => onSketch(turn)}>Show the sketch</button>
                </article>
              </div>
            ) : (
              <div key={turn.id} className={styles.turn}>
                <p className={styles.question}>{turn.topic.title}</p>
                <article className={styles.answer} data-on-board={onBoard === turn.id || undefined}>
                  <header className={styles.kicker}><span>Your doctor said{saidAt(turn.topic) && ` · ${saidAt(turn.topic)}`}</span></header>
                  {turn.words.length > 0
                    ? <ol className={styles.spoken}>{turn.words.map((b) => <li key={b.id}><span className={styles.time}>{clock(b.at)}</span>{b.text}</li>)}</ol>
                    : <p className={styles.text}>{turn.topic.said}</p>}
                  <button type="button" className={styles.toggle} onClick={() => onSketch(turn)}>Show the sketch</button>
                </article>
              </div>
            ),
          )}
          {busy && (
            <div className={styles.turn}>
              <p className={styles.question}>{pending}</p>
              <p className={`${styles.text} ${styles.waiting}`} role="status">Looking through your visit</p>
            </div>
          )}
        </div>

        <div className={styles.composer}>
          {suggestions.length > 0 && (
            <div className={styles.starters} role="group" aria-label="Questions to start from">
              {suggestions.map((q) => <button key={q} type="button" className={styles.starter} disabled={busy} onClick={() => onAsk(q)}>{q}</button>)}
            </div>
          )}
          <form className={styles.field} onSubmit={submit}>
            <input ref={field} value={draft} onChange={(e) => onDraft(e.target.value)} maxLength={500} placeholder="Ask about your visit" aria-label="Ask about your visit" enterKeyHint="send" />
            <button type="submit" className={styles.send} disabled={busy || !draft.trim()} aria-label="Ask"><ArrowUp size={16} strokeWidth={2.2} aria-hidden="true" /></button>
          </form>
        </div>
      </div>
      <p className={styles.caption}>Not medical advice · Drag the knee to turn it, tap a part to ask about it</p>
    </motion.section>
  );
}
