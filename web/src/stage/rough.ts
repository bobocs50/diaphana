// Lines as a hand draws them, for the explainer board: a box whose sides bow a little and overshoot their
// corners, an arrow, a line under a headline, a loop round a part. The wobble comes from a seeded generator,
// so the same board is drawn the same way every time and a test can hold it.

/** A small seeded generator (mulberry32): numbers in 0..1. */
function seeded(seed: number): () => number {
  let a = (seed >>> 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (v: number) => v.toFixed(1);

/** One stroke from a to b: nearly straight, bowed by up to `wobble` and starting and ending a touch off its marks. */
function stroke(rand: () => number, x1: number, y1: number, x2: number, y2: number, wobble: number): string {
  const j = () => (rand() - 0.5) * 2 * wobble;
  const mx = (x1 + x2) / 2 + j(), my = (y1 + y2) / 2 + j();
  return `M${n(x1 + j() / 2)} ${n(y1 + j() / 2)}Q${n(mx)} ${n(my)} ${n(x2 + j() / 2)} ${n(y2 + j() / 2)}`;
}

/** A box of w by h drawn as four strokes, each running a little past its corner. `inset` keeps the pen inside the box's own area. */
export function roughRect(w: number, h: number, seed: number, inset = 2, wobble = 1.4): string {
  const rand = seeded(seed), over = 3;
  const l = inset, t = inset, r = Math.max(inset, w - inset), b = Math.max(inset, h - inset);
  return [
    stroke(rand, l - over, t, r + over * rand(), t, wobble),
    stroke(rand, r, t - over * rand(), r, b + over * rand(), wobble),
    stroke(rand, r + over * rand(), b, l - over * rand(), b, wobble),
    stroke(rand, l, b + over * rand(), l, t - over, wobble),
  ].join("");
}

/** A line under a word, w long. */
export function roughLine(w: number, seed: number, wobble = 1.6): string {
  return stroke(seeded(seed), 1, 3, Math.max(1, w - 1), 3, wobble);
}

/** An arrow pointing down, h long, in a box 20 wide. */
export function roughArrow(h: number, seed: number): string {
  const rand = seeded(seed), tip = h - 2;
  return `${stroke(rand, 10, 1, 10, tip, 1.2)}${stroke(rand, 5, tip - 6, 10, tip, 0.6)}${stroke(rand, 15, tip - 6, 10, tip, 0.6)}`;
}

/** A loop round a part: a little more than one turn of an uneven ellipse, as a pen circles something. */
export function roughLoop(cx: number, cy: number, rx: number, ry: number, seed: number): string {
  const rand = seeded(seed), steps = 26, turns = 1.12, start = -2.4 + rand() * 0.4;
  const pts = Array.from({ length: steps + 1 }, (_, i) => {
    const a = start + (i / steps) * turns * 2 * Math.PI;
    // The pen drifts outwards as it goes round, so the end passes the start instead of meeting it.
    const k = 1 + (rand() - 0.5) * 0.07 + (i / steps) * 0.06;
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
  });
  // Through the midpoints of the points, each point a control: a smooth line with no corner at any of them.
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) d += `Q${n(pts[i][0])} ${n(pts[i][1])} ${n((pts[i][0] + pts[i + 1][0]) / 2)} ${n((pts[i][1] + pts[i + 1][1]) / 2)}`;
  return d;
}
