// The side a few structures of the open region are looked at from, when a caller names it. Without a name
// the camera picks the side they lie on (focusPose.ts); with one it goes where it is told.

/**
 * The part of the camera's picture to draw when something stands on the bottom `floor` pixels of a canvas
 * of w x h and the picture is moved sideways by `shift` (a share of the width): the whole picture is drawn
 * smaller, so it ends where the floor begins, with its top edge and its middle where they were. The six
 * numbers are those of three's `setViewOffset`; null means the picture as it is.
 */
export function floorView(w: number, h: number, floor: number, shift: number): [number, number, number, number, number, number] | null {
  const room = Math.max(1, h - Math.max(0, floor));
  const k = h / room;
  if (k - 1 < 0.0005 && Math.abs(shift) < 0.0005) return null;
  return [w, h, -shift * w - ((k - 1) * w) / 2, 0, w * k, h * k];
}

export type ViewAngle = "front" | "front-outer" | "back" | "outer" | "inner" | "above";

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
    "front-outer": [0.56 * s, 0.12, 0.82],
    back: [0.2 * s, 0.14, -1],
    outer: [s, 0.1, 0.25],
    inner: [-s, 0.1, 0.25],
    above: [0, 1, 0.4],
  }[angle];
  const len = Math.hypot(...dir);
  return dir.map((v) => v / len);
}
