// How solid each structure of the detailed pack is drawn. Kept apart from three.js so the rules can be
// tested: above all, that a finding never switches off what the user has switched on.

export interface VisibilityInput {
  /** The pack's own group of the structure: "bone", "ligament"... */
  group: string;
  /** Its opacity in the pack as shipped. */
  base: number;
  /** Whether a region is on screen at all. */
  region: boolean;
  /** The doctor (or the transcript) marked this structure. */
  marked: boolean;
  /** Something in the pack is marked and the camera is in on it: the rest steps back so it shows through. */
  focused: boolean;
  /** A mark lies inside the joint (cruciate ligament, meniscus, cartilage): look into it. */
  inner: boolean;
  /** The user switched this group off. */
  hidden: boolean;
  /** The route asked to keep this structure visible around the marks even if its group is off. */
  kept: boolean;
  /** Only these structures are to be seen (a tapped structure, isolated), or null. */
  alone: boolean | null;
}

/** What stays of an unmarked group while the camera is on a mark: a faint context, never nothing. */
const CONTEXT: Record<string, number> = { bone: 0.24, cartilage: 0.12, meniscus: 0.12, ligament: 0.1, tendon: 0.1, muscle: 0.03, fat: 0.03, vessel: 0.05, nerve: 0.05 };

/**
 * 0 hidden .. 1 solid. The opacity rules of the F13-to-3D lane's focus.js for the resting knee (see into the
 * joint when the problem is inside it; muscles, fat, vessels and nerves stay a hint), and on top of them:
 * with a mark in focus, everything unmarked thins to a faint context so the mark is never buried. Only the
 * user's own switches (and isolating one structure) take a group off the screen.
 */
export function kneeOpacity(v: VisibilityInput): number {
  if (!v.region) return 0;
  if (v.alone !== null) return v.alone ? 1 : 0.03;
  if (v.marked) return 1;
  if (v.hidden && !v.kept) return 0;
  if (v.focused) return Math.min(v.base, CONTEXT[v.group] ?? 0.08);
  if (v.group === "bone") return v.inner ? 0.28 : 0.9;
  if (v.group === "cartilage") return v.inner ? 0.45 : 0.9;
  if (v.group === "muscle" || v.group === "fat") return 0.05;
  if (v.group === "vessel" || v.group === "nerve") return 0.12;
  return v.base;
}

/**
 * A structure of the whole body while marks stand on it (D-026): the marked ones solid, the bones the route
 * names around them see-through, everything else a ghost. The rule of the transcript lane's live page
 * (web/src/live/scene3d.js, paint).
 */
export function bodyOpacity(v: { base: number; marked: boolean; context: boolean; anyMarked: boolean; lumbar?: boolean }): number {
  if (v.marked) return 1;
  if (v.context) return v.anyMarked ? 0.4 : 0.95;
  return Math.min(v.base, v.lumbar ? 0.008 : 0.04);
}

/**
 * Where to look for marks that have no region of their own: the box around them, seen from the front and
 * a little from their own side of the body, far enough for a wrist as for a shoulder to fill the view.
 * Boxes are [min x, y, z, max x, y, z] in metres.
 */
export function frameMarks(boxes: readonly number[][], from?: readonly number[]): { at: number[]; look: number[] } | null {
  if (boxes.length === 0) return null;
  const lo = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b[k]))), hi = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[k + 3])));
  const look = lo.map((v, k) => (v + hi[k]) / 2);
  const radius = Math.max(0.07, Math.hypot(...hi.map((v, k) => v - lo[k])) / 2);
  const dir = from ?? [look[0] >= 0 ? 0.45 : -0.45, 0.15, 1], len = Math.hypot(...dir);
  return { look, at: look.map((v, k) => v + (dir[k] / len) * radius * 4.6) };
}

export function isLumbarPart(id: string): boolean {
  return id === "sacrum" || /^(?:intervertebral_disk_of_)?(?:first|second|third|fourth|fifth)_lumbar_vertebra$/.test(id);
}

/** Whether a mark lies inside the joint, by the pack's own ids. */
export function isInner(ids: Iterable<string>): boolean {
  for (const id of ids) if (/cruciate|menisc|cartilage/.test(id)) return true;
  return false;
}

/**
 * A camera flight at progress e (0..1, already eased): the look-at point moves straight, the direction turns
 * evenly, and the distance shrinks by equal ratios, so a fly-in from the whole body to a knee feels like one
 * steady glide instead of rushing in at the end.
 */
export function glide(from: { at: number[]; look: number[] }, to: { at: number[]; look: number[] }, e: number): { at: number[]; look: number[] } {
  const look = from.look.map((v, k) => v + (to.look[k] - v) * e);
  const a = from.at.map((v, k) => v - from.look[k]), b = to.at.map((v, k) => v - to.look[k]);
  const da = Math.hypot(...a) || 1e-6, db = Math.hypot(...b) || 1e-6;
  const dir = a.map((v, k) => (v / da) * (1 - e) + (b[k] / db) * e);
  const len = Math.hypot(...dir) || 1e-6;
  const dist = Math.exp(Math.log(da) * (1 - e) + Math.log(db) * e);
  return { look, at: look.map((v, k) => v + (dir[k] / len) * dist) };
}

/**
 * The light body gives way to the full one: how see-through each is at `t` (0 to 1 of the swap), for a
 * structure that is itself `level` opaque. What the eye gets stays at `level` throughout, so a solid body
 * never turns glassy on the way and an x-ray never thickens. In the first part the full body comes up over
 * the light one; in the last part what is left of a solid light body goes, drawn over the full one.
 */
export function swapShares(t: number, level: number): { light: number; full: number; lightOnTop: boolean } {
  const a = Math.min(1, Math.max(0, t) / SWAP_RISE);
  const full = level * a;
  // Two see-through layers cover 1 - (1 - light)(1 - full) of what is behind them; solved for `light`, so
  // that the two together cover `level`. A solid structure stays solid until the full one is solid too.
  const stays = full >= 1 ? 1 : (level - full) / (1 - full);
  if (t <= SWAP_RISE) return { light: stays, full, lightOnTop: false };
  return { light: stays * (1 - (Math.min(1, t) - SWAP_RISE) / (1 - SWAP_RISE)), full, lightOnTop: true };
}
const SWAP_RISE = 0.6;
