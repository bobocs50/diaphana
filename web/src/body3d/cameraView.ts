// The side a few structures of the open region are looked at from, when a caller names it. Without a name
// the camera picks the side they lie on (focusPose.ts); with one it goes where it is told.

export type ViewAngle = "front" | "back" | "outer" | "inner" | "above";

/**
 * The direction from what is looked at to the camera, as a unit vector. `side` is +1 for a left limb and -1
 * for a right one (the axes are: +x the patient's left, +y up, +z the front), so "outer" is always away
 * from the other leg. Every view but "above" stands a little above level, and the side views a little to
 * the front: straight on, a joint looks flat.
 */
export function viewDirection(angle: ViewAngle, side: number): number[] {
  const s = side < 0 ? -1 : 1;
  const dir = {
    front: [0.2 * s, 0.14, 1],
    back: [0.2 * s, 0.14, -1],
    outer: [s, 0.1, 0.25],
    inner: [-s, 0.1, 0.25],
    above: [0, 1, 0.4],
  }[angle];
  const len = Math.hypot(...dir);
  return dir.map((v) => v / len);
}
