import { useLayoutEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { DURATION, EASE_ENTER } from "../kit";
import { AskPalette, type Offer } from "./AskPalette";
import { BOARD, type Explainer } from "./board";
import { ExplainerBoard, type DeckAt } from "./ExplainerBoard";
import type { Patient } from "./profile";
import type { Digest, Topic } from "./summary";
import { TakeHome, TakeHomeTabs, type Tab } from "./TakeHome";
import { TopBar } from "./TopBar";
import type { Source, Visit } from "./visit";
import home from "./TakeHome.module.css";
import styles from "./Stage.module.css";

/** What the deck shows: the explanation and its box, or the question whose slides are on their way. */
export interface Deck { explainer: Explainer | null; step: number; waitingFor: string | null; at: DeckAt | null }

export type ReportPhaseProps = {
  patient: Patient;
  visit: Visit;
  date: string;
  /** The visit told again: its summary, or what stands in for one. */
  digest: Digest;
  /** The summary is still being written. */
  summaryLoading: boolean;
  /** Pages to read on about what the visit calls the problem, from the agreed medical sites. */
  sources: readonly Source[];
  tab: Tab;
  deck: Deck;
  /** A question is being answered right now. */
  busy: boolean;
  /** What the ask box offers to take. */
  offers: readonly Offer[];
  draft: string;
  /** The knee drawing of the drawing step, for the slides. */
  drawing: string;
  onTab: (tab: Tab) => void;
  onDraft: (text: string) => void;
  onAsk: (question: string, title?: string) => void;
  onTopic: (topic: Topic) => void;
  onGo: (by: number) => void;
  onStep: (step: number) => void;
  onPrev: () => void;
  onClose: () => void;
};

// The Report phase: what the patient takes home, as two pages of the same stage. "Explore" is the one it
// opens on: the knee on the left, on the right half one deck of slides standing turned a little, as a
// board stands in a room, and at the foot of the stage one ask box; every question adds its slides to the
// deck, and while a slide is up the knee shows what it is about. "Your visit" is the visit as it was. Every
// sentence was said in the visit, comes from the server's answer to it, or is labelled a sample (R3).
export function ReportPhase(p: ReportPhaseProps) {
  const reduce = useReducedMotion() ?? false;
  // The slide has a fixed size of its own; the deck shows it as large as its room allows.
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = slot.current;
    if (!el) return;
    const fit = () => el.style.setProperty("--k", String(el.clientWidth / BOARD.width));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [p.tab]);
  return (
    <div className={`${styles.phase} ${home.report}`} data-tab={p.tab}>
      <TopBar patient={p.patient} label="take-home report" back={{ label: "Back to visit", onClick: p.onPrev }} primary={{ label: "End visit", onClick: p.onClose }}>
        <TakeHomeTabs tab={p.tab} onTab={p.onTab} />
      </TopBar>
      {p.tab === "visit" ? (
        <TakeHome
          date={p.date}
          digest={p.digest}
          loading={p.summaryLoading}
          bubbles={p.visit.bubbles}
          findings={p.visit.findings}
          facts={p.digest.source === "facts" ? [] : p.visit.facts}
          sources={p.sources}
          onTopic={p.onTopic}
        />
      ) : (
        <motion.section
          key="explore"
          className={home.deck}
          id="takehome-page"
          role="tabpanel"
          aria-labelledby="takehome-explore"
          data-keeps-clear
          initial={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0, transition: { duration: reduce ? DURATION.mid : DURATION.slow, ease: EASE_ENTER } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } }}
        >
          <div ref={slot} className={home.slot}>
            <div className={home.slide}>
              <ExplainerBoard explainer={p.deck.explainer} step={p.deck.step} waitingFor={p.deck.waitingFor} deck={p.deck.at} drawing={p.drawing} mirrored={p.patient.side === "left"} onGo={p.onGo} onStep={p.onStep} />
            </div>
          </div>
        </motion.section>
      )}
      {p.tab === "explore" && (
        <motion.div
          className={home.asking}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, transition: { duration: reduce ? DURATION.mid : DURATION.slow, ease: EASE_ENTER, delay: reduce ? 0 : 0.1 } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE_ENTER } }}
        >
          <AskPalette draft={p.draft} busy={p.busy} offers={p.offers} onDraft={p.onDraft} onAsk={p.onAsk} />
          <p className={home.note}>Not medical advice · Tap a part of the knee to ask about it</p>
        </motion.div>
      )}
    </div>
  );
}
