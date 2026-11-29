// Movement you can see (D-040): a leg movement is watched from far enough back to show the thigh and the
// shin, from the outer side of the leg, and the camera stays there until the movement is over. The stage's
// own close side view shows the joint only, so the bend reads as two bones touching, not a leg bending.

/** Seconds the camera takes out to the leg view: the movement starts once it is there. */
export const LEG_FLIGHT = 1.2;

/** How far the camera stands from the knee, in metres: with the stage's 30° lens about 0.7 m of leg is in view. */
export const LEG_REACH = 1.3;

/**
 * Where the camera stands and looks for a leg movement of the knee at `focus`: from the outer side of the
 * leg (the side away from the body's middle), a little from the front and above, the knee in the middle.
 */
export function legView(focus: readonly number[], reach = LEG_REACH): { at: number[]; look: number[] } {
  const [x, y, z] = focus;
  const out = Math.sign(x) || 1;
  const dir = [out, 0.08, 0.2];
  const length = Math.hypot(...dir);
  return { at: [x + (dir[0] / length) * reach, y + (dir[1] / length) * reach, z + (dir[2] / length) * reach], look: [x, y, z] };
}
