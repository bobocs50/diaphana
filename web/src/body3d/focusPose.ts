// Where the camera stands to show a few structures of an open region together: the question a patient asks
// at home is about one ligament, or the muscles above the joint, and the picture has to go there. Kept apart
// from three.js so the rule can be tested.

export interface FocusInput {
  /** The box around the structures: [min x, y, z, max x, y, z] in metres. */
  box: readonly number[];
  /** The middle of the open region and its size in metres, or null when no region is open. */
  region: { focus: readonly number[]; radius: number } | null;
  /** The direction the picture is looked at from so far: a unit vector from what is looked at to the camera. */
  from: readonly number[];
  /** How far off the camera stands when the whole region is the picture; it never stands farther off than that. */
  farthest: number;
  /** tan of half the vertical field of view, the canvas's width over its height, and the share of its width that is free. */
  tan: number;
  aspect: number;
  free: number;
}

/** The structures take about this share of the view's height and of its free width: what lies round them stays in the picture. */
const TALL = 0.42;
const WIDE = 0.5;
/** Never nearer than this share of the region's own framing: a small ligament still sits in a joint one can recognise. */
const NEAREST = 0.3;
/** How far the camera goes round to the side a structure lies on, once it lies well off the region's middle. */
const SWING = 0.8;

/**
 * The camera looks at the middle of the structures, near enough that they are the picture. A structure off
 * the middle of the region (the muscles behind the knee, a ligament on its outer side) is looked at from
 * its own side, so it is not hidden behind the joint; one in the middle keeps the region's own view.
 */
export function focusPose(v: FocusInput): { at: number[]; look: number[] } {
  const lo = v.box.slice(0, 3), hi = v.box.slice(3, 6);
  const look = lo.map((x, k) => (x + hi[k]) / 2);
  const size = Math.max(0.02, Math.hypot(...hi.map((x, k) => x - lo[k])));
  const fit = Math.max(size / TALL / (2 * v.tan), size / WIDE / (2 * v.tan * v.aspect * v.free));
  const depth = Math.min(v.farthest, Math.max(fit, v.farthest * NEAREST));
  let dir = [...v.from];
  if (v.region) {
    // Sideways only: how high a structure lies moves the picture, it does not turn it.
    const off = [look[0] - v.region.focus[0], 0, look[2] - v.region.focus[2]];
    const far = Math.hypot(...off);
    const pull = SWING * Math.min(1, far / (v.region.radius * 0.6));
    if (far > 1e-6) dir = dir.map((x, k) => x + (off[k] / far) * pull);
  }
  const len = Math.hypot(...dir) || 1;
  return { look, at: look.map((x, k) => x + (dir[k] / len) * depth) };
}

/** A flat board standing in the scene: its middle, the unit vectors along its width, its height and out of its face, and its size in metres. */
export interface Stand { at: number[]; right: number[]; up: number[]; normal: number[]; width: number; height: number }

/** With a board beside them the structures keep the left of the free view and the board takes the right. */
const PARTS_AT = -0.27;
const BOARD_AT = 0.22;
const BOARD_WIDE = 0.5;
const BOARD_TALL = 0.74;
/** The board stands this share of the way from the structures to the camera, so the joint is seen behind its edge. */
const BOARD_NEARER = 0.12;
/** Turned towards the structures by this angle, in radians: its far edge is the one beside them. */
const BOARD_TURN = 0.3;

const cross = (a: readonly number[], b: readonly number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: readonly number[]) => {
  const len = Math.hypot(...a) || 1;
  return a.map((x) => x / len);
};

/**
 * The same flight with room for a board beside the structures: the camera steps sideways so they stand in
 * the left of the free view, and a board `aspect` times as wide as it is tall stands in the right of it, a
 * little nearer than they are and turned towards them.
 */
export function besidePose(v: FocusInput, aspect: number): { camera: { at: number[]; look: number[] }; stand: Stand } {
  const alone = focusPose({ ...v, free: v.free * -2 * PARTS_AT });
  const off = alone.at.map((x, k) => x - alone.look[k]);
  const depth = Math.hypot(...off);
  const dir = unit(off);
  const right = unit(cross([0, 1, 0], dir));
  const up = cross(dir, right);
  const tall = 2 * depth * v.tan, wide = tall * v.aspect * v.free;
  const step = -PARTS_AT * wide;
  const camera = { at: alone.at.map((x, k) => x + right[k] * step), look: alone.look.map((x, k) => x + right[k] * step) };
  // Nearer things look bigger: the board is sized and placed for where it stands, not for where the structures are.
  const near = 1 - BOARD_NEARER;
  const width = Math.min(BOARD_WIDE * wide, BOARD_TALL * tall * aspect) * near;
  const at = camera.look.map((x, k) => x + right[k] * BOARD_AT * wide * near + dir[k] * BOARD_NEARER * depth);
  const normal = unit(dir.map((x, k) => x * Math.cos(BOARD_TURN) - right[k] * Math.sin(BOARD_TURN)));
  return { camera, stand: { at, right: cross(up, normal), up, normal, width, height: width / aspect } };
}
