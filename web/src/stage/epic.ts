// The deck's clock: when each piece of a slide is drawn. Pure functions, so the times can be tested and a
// headless check can seek to them.

/** A slide's size in its own pixels; the deck scales it to its room. Wider than the flat deck's: it is a presentation slide. */
export const SHEET = { width: 760, height: 540 };
/**
 * The slide on a phone held upright (captain, 2026-11-29): a tall sheet as wide as the screen, so its words
 * are drawn at a size that can be read there. The same boxes in the same order, under one another.
 */
export const SHEET_TALL = { width: 390, height: 580 };
/** Up to this width the stage is one column (Stage.module.css). */
export const NARROW_STAGE = 900;
/**
 * The window the tall sheet is for: a one-column stage that is taller than wide. The same words stand in the
 * style sheets that lay the phone's take-home out (Stage.module.css, EpicReport.module.css). A phone on its
 * side keeps the wide sheet: the tall one would be a strip there.
 */
export const TALL_STAGE = `(max-width: ${NARROW_STAGE}px) and (orientation: portrait)`;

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
  return { tag: on.intro ? 0.2 : null, head, headFor, under, arrow: on.arrow ? lead : null, frame, text, textFor, sketch, sketchFor, loop, label, end };
}

/** A breath between two boxes of one slide. */
const BETWEEN = 0.35;

/**
 * A slide that tells several boxes draws them one after another: each box's times, counted from the moment
 * the slide comes up. Only the first box brings the question, the headline and the knee drawing with it.
 */
export function timelinesOf(boxes: readonly { sentence: string; arrow: boolean; circled: boolean }[], headline: string, intro: boolean): Timeline[] {
  let after = 0;
  return boxes.map((box, i) => {
    const first = intro && i === 0;
    const tl = timelineOf(box.sentence, headline, { intro: first, arrow: box.arrow, sketch: first, circled: box.circled });
    const on = (at: number) => at + after, maybe = (at: number | null) => (at === null ? null : at + after);
    const moved: Timeline = { ...tl, tag: maybe(tl.tag), head: on(tl.head), under: on(tl.under), arrow: maybe(tl.arrow), frame: on(tl.frame), text: on(tl.text), sketch: maybe(tl.sketch), loop: on(tl.loop), label: on(tl.label), end: on(tl.end) };
    after = moved.end + BETWEEN;
    return moved;
  });
}
