// The epic deck's clock (scout prototype): when the pen does what on a slide, and which sentence of the
// visit a slide's narration quotes. Pure functions, so the times can be tested and a headless check can
// seek to them. Nothing is written here: a narration is a sentence the doctor said, or there is none (R3).
import type { Bubble } from "./visit";

/** A slide's size in its own pixels; the deck scales it to its room. Wider than the flat deck's: it is a presentation slide. */
export const SHEET = { width: 760, height: 540 };

/** When each piece of a slide is drawn, in seconds from the moment the slide comes up. */
export interface Timeline {
  /** The question's frame and words; null on a slide that only adds a box to a sheet already drawn. */
  tag: number | null;
  head: number;
  headFor: number;
  under: number;
  /** The arrow from the box before; null for the first box. */
  arrow: number | null;
  frame: number;
  text: number;
  textFor: number;
  /** The knee drawing is traced; null when it is already on the sheet. */
  sketch: number | null;
  sketchFor: number;
  /** The red loop comes last, then the name of what it goes round. */
  loop: number;
  label: number;
  /** The narration's words light up from here, for this long. */
  say: number;
  sayFor: number;
  /** The pen is done: Next may appear. */
  end: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The order is a hand's at a whiteboard: the question, the headline and its line, then the arrow, the box and
 * its sentence, then the knee, and the red loop last (captain, 2026-11-28).
 */
export function timelineOf(sentence: string, headline: string, on: { intro: boolean; arrow: boolean; sketch: boolean; circled: boolean }): Timeline {
  const headFor = clamp(headline.length * 0.04, 0.35, 0.9);
  const head = 0.65;
  const under = head + headFor;
  const lead = on.intro ? under + 0.4 : 0.15;
  const frame = lead + (on.arrow ? 0.3 : 0);
  const text = frame + 0.3;
  const textFor = clamp(sentence.length * 0.028, 0.6, 3.2);
  let at = text + textFor + 0.15;
  const sketch = on.sketch && on.circled ? at : null;
  const sketchFor = 1.7;
  if (sketch !== null) at += sketchFor + 0.1;
  const loop = at;
  const label = loop + 0.5;
  const end = on.circled ? label + 0.5 : at;
  return { tag: on.intro ? 0.2 : null, head, headFor, under, arrow: on.arrow ? lead : null, frame, text, textFor, sketch, sketchFor, loop, label, say: frame, sayFor: Math.max(0.8, end - frame - 0.3), end };
}

// Words too common to tell two sentences apart.
const COMMON = new Set(["your", "they", "that", "this", "with", "from", "have", "will", "them", "then", "what", "when"]);
const wordsOf = (text: string) => new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.slice(0, 5)));

/**
 * The sentence of the visit a box restates: the one that shares most of the box's own words, if it shares
 * most of them. null when none does: the slide then quotes nobody rather than the wrong sentence.
 */
export function narrationFor(sentence: string, bubbles: readonly Bubble[]): Bubble | null {
  const mine = wordsOf(sentence);
  if (mine.size === 0) return null;
  let best: Bubble | null = null, most = 0;
  for (const b of bubbles) {
    const theirs = wordsOf(b.text);
    const shared = [...mine].filter((w) => theirs.has(w)).length / mine.size;
    if (shared > most) [best, most] = [b, shared];
  }
  return most >= 0.6 ? best : null;
}
