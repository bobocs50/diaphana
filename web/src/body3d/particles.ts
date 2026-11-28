// The numbers behind the particle body, kept apart from three.js so they can be tested: where each point
// starts, when it leaves, and where the knee rings sit (docs/FRONTEND.md 6.2, frontend_references/17-19).
import type { Knee, LegSection } from "./bodyPack";

/** Whole assemble in seconds (1.4-2.0), of which the first third is the points leaving one after another (0-0.6 s). */
export const ASSEMBLE_SECONDS = 1.8;
export const DELAY_SHARE = 1 / 3;

/** Small seeded generator: the cloud looks the same on every load, so a demo take can be repeated. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

export interface Column { minY: number; maxY: number; cx: number; cz: number }

/** The tall box the points fly in from: as high as the body, centred on it. */
export function columnOf(points: Float32Array): Column {
  let minY = Infinity, maxY = -Infinity, sx = 0, sz = 0;
  for (let i = 0; i < points.length; i += 3) {
    sx += points[i];
    sz += points[i + 2];
    if (points[i + 1] < minY) minY = points[i + 1];
    if (points[i + 1] > maxY) maxY = points[i + 1];
  }
  const n = Math.max(1, points.length / 3);
  return { minY, maxY, cx: sx / n, cz: sz / n };
}

export interface FlightBuffers {
  /** Start of the flight: random in the column, wider sideways than deep. */
  from: Float32Array;
  /** 0-1 share of the leaving window; low points leave first, with noise, so the body builds upwards. */
  delay: Float32Array;
  /** 0-1 per point, for size and drift so no two points move alike. */
  seed: Float32Array;
}

export function bodyFlight(points: Float32Array, column: Column, rand: () => number): FlightBuffers {
  const n = points.length / 3;
  const from = new Float32Array(n * 3);
  const delay = new Float32Array(n);
  const seed = new Float32Array(n);
  const height = Math.max(1e-6, column.maxY - column.minY);
  for (let i = 0; i < n; i++) {
    from[i * 3] = column.cx + gauss(rand) * 0.24;
    from[i * 3 + 1] = column.minY + rand() * height * 1.04;
    from[i * 3 + 2] = column.cz + gauss(rand) * 0.11;
    delay[i] = Math.min(1, 0.7 * ((points[i * 3 + 1] - column.minY) / height) + 0.3 * rand());
    seed[i] = rand();
  }
  return { from, delay, seed };
}

/** The leg's outline at a height, read between the pack's sections; outside them the nearest one holds. */
export function sectionAt(sections: readonly LegSection[], y: number): LegSection {
  if (sections.length === 0) throw new Error("body pack: no leg sections");
  if (y <= sections[0].y) return { ...sections[0], y };
  for (let k = 1; k < sections.length; k++) {
    const a = sections[k - 1], b = sections[k];
    if (y > b.y) continue;
    const f = (y - a.y) / (b.y - a.y);
    const mix = (p: number, q: number) => p + (q - p) * f;
    return { y, cx: mix(a.cx, b.cx), cz: mix(a.cz, b.cz), rx: mix(a.rx, b.rx), rz: mix(a.rz, b.rz) };
  }
  return { ...sections[sections.length - 1], y };
}

/** Metres between two rings. The heights are layout only: a ring marks a topic, not a place in the knee. */
export const RING_SPACING = 0.055;

/** One ring per topic, stacked around the knee, the first topic on top. */
export function ringLayout(knee: Knee, count: number, spacing = RING_SPACING): LegSection[] {
  return Array.from({ length: count }, (_, k) => sectionAt(knee.sections, knee.centre[1] + ((count - 1) / 2 - k) * spacing));
}

export interface RingBuffers extends FlightBuffers {
  /** Ring centre at the point's own height; the shader adds the orbit. */
  centre: Float32Array;
  /** x radius, z radius, start angle, radians per second. */
  orbit: Float32Array;
  /** Which ring the point belongs to. */
  index: Float32Array;
}

/** The rings float just outside the skin, as loose bands (frontend_references/16). */
const RING_CLEARANCE = 1.16;
const RING_SPEED = 0.22;

export function ringFlight(rings: readonly LegSection[], perRing: number, rand: () => number): RingBuffers {
  const n = rings.length * perRing;
  const out: RingBuffers = {
    centre: new Float32Array(n * 3), orbit: new Float32Array(n * 4), index: new Float32Array(n),
    from: new Float32Array(n * 3), delay: new Float32Array(n), seed: new Float32Array(n),
  };
  rings.forEach((ring, r) => {
    for (let k = 0; k < perRing; k++) {
      const i = r * perRing + k;
      const y = ring.y + gauss(rand) * 0.005;
      const loose = RING_CLEARANCE * (1 + gauss(rand) * 0.07);
      out.centre.set([ring.cx, y, ring.cz], i * 3);
      // Neighbouring rings turn opposite ways, so the stack reads as separate bands.
      out.orbit.set([ring.rx * loose, ring.rz * loose, rand() * Math.PI * 2, r % 2 === 0 ? RING_SPEED : -RING_SPEED], i * 4);
      out.index[i] = r;
      // Sideways scatter at its own height: the bands are in place before the body is (frontend_references/18).
      out.from.set([ring.cx + (rand() - 0.5) * 0.9, y + gauss(rand) * 0.02, ring.cz + gauss(rand) * 0.12], i * 3);
      out.delay[i] = rand();
      out.seed[i] = rand();
    }
  });
  return out;
}

export interface DustBuffers { at: Float32Array; seed: Float32Array }

/** Faint dust far around the body (docs/FRONTEND.md 4): there from the start, never part of the assemble. */
export function dust(count: number, column: Column, rand: () => number): DustBuffers {
  const at = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const midY = (column.minY + column.maxY) / 2;
  for (let i = 0; i < count; i++) {
    at.set([column.cx + (rand() - 0.5) * 5.2, midY + (rand() - 0.5) * 2.6, column.cz - 1.6 + rand() * 2.0], i * 3);
    seed[i] = rand();
  }
  return { at, seed };
}

/** easeOutQuint, which is cubic-bezier(.22,1,.36,1): the entrance curve of docs/FRONTEND.md 4. The shader uses the same. */
export function easeEnter(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return 1 - Math.pow(1 - t, 5);
}

/** How far one point has come at overall progress p (0 empty, 1 formed). */
export function pointProgress(p: number, delay: number): number {
  return easeEnter((p - delay * DELAY_SHARE) / (1 - DELAY_SHARE));
}
