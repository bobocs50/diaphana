// The shapes of the voice ribbon: three layers that lie behind one another. The front one is a band whose
// thickness changes along its length and with the voice, so it reads as a ribbon turning in space; the two
// behind it are thin lines. Every layer repeats after half its width, because the stage shows it twice as
// wide as itself and slides it along by that half: the loop has no seam.

export const RIBBON_WIDTH = 1600;
export const RIBBON_HEIGHT = 96;
/** The length after which every layer repeats. */
export const RIBBON_PERIOD = RIBBON_WIDTH / 2;
const STEP = 8;
const TURN = (2 * Math.PI) / RIBBON_PERIOD;

/** How high a voice of loudness `level` (0-1) swings, in the units of the drawing: 4 in silence, 22 at full voice. */
export function swing(level: number): number {
  return 4 + 18 * Math.min(1, Math.max(0, level));
}

/** The middle line of a layer at x: two waves, `waves` and one turn per period, `phase` apart from the other layers. */
export function centre(x: number, amp: number, waves: number, phase: number): number {
  return RIBBON_HEIGHT / 2 + Math.sin(x * TURN * waves + phase) * amp + Math.sin(x * TURN + phase * 0.5) * amp * 0.35;
}

/** How thick the front band is at x: thin where it turns edge-on, thicker in between and with a louder voice. */
export function thickness(x: number, level: number): number {
  const loud = Math.min(1, Math.max(0, level));
  return 1.2 + (2.4 + 5 * loud) * (0.5 + 0.5 * Math.sin(x * TURN * 2 + 1.3));
}

/** A thin line along a layer's middle. */
export function linePath(amp: number, waves: number, phase: number): string {
  let d = "";
  for (let x = 0; x <= RIBBON_WIDTH; x += STEP) d += `${x === 0 ? "M" : "L"}${x} ${centre(x, amp, waves, phase).toFixed(1)}`;
  return d;
}

/** The front band as a closed shape: along its upper edge and back along its lower one. */
export function bandPath(level: number, waves: number, phase: number): string {
  const amp = swing(level);
  let upper = "", lower = "";
  for (let x = 0; x <= RIBBON_WIDTH; x += STEP) {
    const y = centre(x, amp, waves, phase), half = thickness(x, level) / 2;
    upper += `${x === 0 ? "M" : "L"}${x} ${(y - half).toFixed(1)}`;
    lower = `L${x} ${(y + half).toFixed(1)}` + lower;
  }
  return `${upper}${lower}Z`;
}
