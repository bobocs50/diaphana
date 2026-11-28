// Where the label of a marked structure stands: beside its point, joined to it by a thin line. It stays
// inside the free middle of the stage, so it never lies on a panel; and when marks lie close together
// their labels are moved apart, each keeping its line.

/** How far beside its point a label starts, in pixels. */
export const LABEL_ASIDE = 96;
/** How far above its point a label's middle sits when nothing is in the way. */
export const LABEL_RISE = -66;
const GAP = 8;

export interface LabelBox { x: number; y: number; w: number; h: number }
/** A label's left edge and its middle, both measured from its own point (negative is left and up). */
export interface LabelPlace { dx: number; dy: number }

/**
 * The place of each label, in the order given. A label stands to the right of its point; where that would
 * leave `area` (the free middle, in the same pixels as the points) it stands to the left; where neither side
 * has room it is pushed back inside, above its point. A label that would lie on one already placed moves
 * down just far enough to clear it.
 */
export function spreadLabels(points: readonly LabelBox[], area: { left: number; right: number } = { left: -Infinity, right: Infinity }): LabelPlace[] {
  const order = points.map((_, i) => i).sort((a, b) => points[a].y - points[b].y);
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  const out: LabelPlace[] = points.map(() => ({ dx: LABEL_ASIDE, dy: LABEL_RISE }));
  for (const i of order) {
    const p = points[i];
    const fitsRight = p.x + LABEL_ASIDE + p.w <= area.right, fitsLeft = p.x - LABEL_ASIDE - p.w >= area.left;
    let left = fitsRight || !fitsLeft ? p.x + LABEL_ASIDE : p.x - LABEL_ASIDE - p.w;
    if (!fitsRight && !fitsLeft) left = Math.max(area.left, Math.min(area.right - p.w, left));
    const right = left + p.w;
    let mid = p.y + LABEL_RISE;
    // Each move pushes the label further down, clear of the one it met, so it can meet each placed label
    // at most once: the passes are bounded, and a rounding tie can never spin the loop.
    for (let pass = 0; pass <= placed.length; pass++) {
      const hit = placed.find((q) => right + GAP > q.left && left < q.right + GAP && mid + p.h / 2 + GAP > q.top && mid - p.h / 2 < q.bottom + GAP);
      if (!hit) break;
      mid = hit.bottom + GAP + p.h / 2 + 0.5;
    }
    placed.push({ left, right, top: mid - p.h / 2, bottom: mid + p.h / 2 });
    out[i] = { dx: left - p.x, dy: mid - p.y };
  }
  return out;
}

/** The line from a point to its label: its length in pixels and its angle in degrees. It ends on the label's near edge. */
export function leaderTo(place: LabelPlace, w: number, h: number): { len: number; ang: number } {
  const beside = place.dx > 0 || place.dx + w < 0;
  const x = place.dx > 0 ? place.dx : place.dx + w < 0 ? place.dx + w : 0;
  const y = beside ? place.dy : place.dy < 0 ? place.dy + h / 2 : place.dy - h / 2;
  return { len: Math.hypot(x, y), ang: (Math.atan2(y, x) * 180) / Math.PI };
}
