// Where the label of a marked structure stands: beside its point, joined to it by a thin line. When marks
// lie close together their labels would cover each other, so they are moved apart, each keeping its line.

/** How far to the right of its point a label starts, in pixels. */
export const LABEL_ASIDE = 96;
/** How far above its point a label's middle sits when nothing is in the way. */
export const LABEL_RISE = -66;
const GAP = 8;

export interface LabelBox { x: number; y: number; w: number; h: number }

/**
 * The vertical offset of each label's middle from its own point (negative is up), in the order given.
 * A label keeps LABEL_RISE unless that would put it on top of one already placed; then it moves down
 * just far enough to clear it.
 */
export function spreadLabels(points: readonly LabelBox[]): number[] {
  const order = points.map((_, i) => i).sort((a, b) => points[a].y - points[b].y);
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  const out = new Array<number>(points.length).fill(LABEL_RISE);
  for (const i of order) {
    const p = points[i];
    const left = p.x + LABEL_ASIDE, right = left + p.w;
    let mid = p.y + LABEL_RISE;
    // Each move pushes the label further down, clear of the one it met, so it can meet each placed label
    // at most once: the passes are bounded, and a rounding tie can never spin the loop.
    for (let pass = 0; pass <= placed.length; pass++) {
      const hit = placed.find((q) => right + GAP > q.left && left < q.right + GAP && mid + p.h / 2 + GAP > q.top && mid - p.h / 2 < q.bottom + GAP);
      if (!hit) break;
      mid = hit.bottom + GAP + p.h / 2 + 0.5;
    }
    placed.push({ left, right, top: mid - p.h / 2, bottom: mid + p.h / 2 });
    out[i] = mid - p.y;
  }
  return out;
}
