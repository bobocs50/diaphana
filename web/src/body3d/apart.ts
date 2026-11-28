// The region pulled apart: every structure of the detailed pack moves out of the joint, first a little way
// with the others of its group, then to a place of its own on a flat sheet. The sheet is laid out by the
// atlas viewer's own code (atlas/app/explosion-layout.ts, human-atlas, MIT) and the two-step move is the
// one of its "Explode anatomy" slider (atlas/app/scene.tsx), scaled from a whole body down to a region.
import type { Part } from "../../../atlas/app/anatomy";
import { createExplosionLayout } from "../../../atlas/app/explosion-layout";

/** One structure of the pack where it stands assembled: its box in the world, in metres. */
export interface ApartPiece { id: string; group: string; min: number[]; max: number[] }
export interface ApartPlan { offsets: Map<string, number[]>; width: number; height: number }

/** The viewer spreads the systems of a 1.7 m body on a ring of 0.48 m before it lays them out. */
const RING_PER_HEIGHT = 0.48 / 1.7;
/** Up to this share of the slider the groups part; after it every piece goes to its own place. */
const GROUPS_UNTIL = 0.45;

/**
 * How far each structure has moved at `amount` (0 assembled, 1 every piece on its own), as an offset in
 * the world from where it stands assembled. `focus` and `radius` say where the region is and how big.
 */
export function pullApart(pieces: readonly ApartPiece[], focus: readonly number[], radius: number, amount: number, aspect = 1): ApartPlan {
  const layout = createExplosionLayout(pieces.map((p) => ({ id: p.id, system: p.group, bounds: [p.min, p.max] })) as unknown as Part[], aspect);
  const groups = [...new Set(pieces.map((p) => p.group))];
  const ring = RING_PER_HEIGHT * radius * 2;
  const a = Math.min(1, Math.max(0, amount));
  const offsets = new Map<string, number[]>();
  for (const p of pieces) {
    const c = [0, 1, 2].map((k) => (p.min[k] + p.max[k]) / 2);
    const angle = (groups.indexOf(p.group) / groups.length) * Math.PI * 2;
    const out = [Math.sin(angle) * ring, (c[1] - focus[1]) * 0.28, Math.cos(angle) * ring];
    if (a <= GROUPS_UNTIL) {
      offsets.set(p.id, out.map((v) => (v * a) / GROUPS_UNTIL));
      continue;
    }
    const t = (a - GROUPS_UNTIL) / (1 - GROUPS_UNTIL), cell = layout.cells.get(p.id)!;
    const sheet = [focus[0] + cell.x - c[0], focus[1] + cell.y - c[1], focus[2] - c[2]];
    offsets.set(p.id, out.map((v, k) => v + (sheet[k] - v) * t));
  }
  return { offsets, width: layout.width, height: layout.height };
}

/** How far the joint opens, in shares of the region's radius: the bones along the leg, the kneecap to the front. */
const OPEN = { bone: 0.5, front: 0.85, pad: 0.2, side: 0.42 };

/**
 * The joint opened along the leg (captain, 2026-11-28: "kneecap out front, femur up, tibia down, menisci
 * floating between"): where each structure stands at `amount`, as an offset from where it stands assembled.
 * The thigh's side goes up and the shin's side down, each bone's cartilage a little less far, so it lifts
 * off its bone; the kneecap, with what belongs to it, comes out to the front; the menisci and the
 * ligaments inside the joint stay where they are, floating between the bones, which is where the eye is;
 * a band on the side of the joint steps out to its side. `side` says which side of the joint a structure
 * is on (motions.ts, jointSide). The axes are the scene's: +y up, +z the front.
 */
export function openJoint(pieces: readonly ApartPiece[], focus: readonly number[], radius: number, amount: number, side: (id: string, group: string) => "upper" | "lower" | "across"): ApartPlan {
  const a = Math.min(1, Math.max(0, amount));
  const offsets = new Map<string, number[]>();
  for (const p of pieces) {
    const cx = (p.min[0] + p.max[0]) / 2, of = side(p.id, p.group);
    let d = [0, 0, 0];
    if (/patell/.test(p.id) || p.group === "fat") d = [0, 0.1, OPEN.front];
    else if (p.group === "meniscus") d = [0, 0, 0];
    else if (of === "upper") d = [0, p.group === "cartilage" ? OPEN.bone - OPEN.pad : OPEN.bone, 0];
    else if (of === "lower") d = [0, -(p.group === "cartilage" ? OPEN.bone - OPEN.pad : OPEN.bone), 0];
    else if (/collateral|iliotibial/.test(p.id)) d = [Math.sign(cx - focus[0]) * OPEN.side, 0, 0];
    else if (p.group !== "ligament") d = [Math.sign(cx - focus[0]) * OPEN.side * 1.6, 0, -OPEN.side];
    offsets.set(p.id, d.map((v) => v * radius * a));
  }
  return { offsets, width: 2 * radius * (1 + OPEN.side), height: 2 * radius * (1 + OPEN.bone) };
}
