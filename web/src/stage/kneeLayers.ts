// The doctor's panel in the live visit (D-040; captain, 2026-11-29): groups of the knee switched on and off
// while the animation plays or stands still. Pure, so it can be tested.

export type Layer = "bones" | "ligaments" | "menisci" | "kneecap" | "muscles" | "leg";

/** The switches, in the panel's order, with their names on screen. */
export const LAYERS: readonly { id: Layer; label: string }[] = [
  { id: "bones", label: "Bones" },
  { id: "kneecap", label: "Kneecap" },
  { id: "ligaments", label: "Ligaments" },
  { id: "menisci", label: "Menisci" },
  { id: "muscles", label: "Muscles" },
  { id: "leg", label: "Leg" },
];

export type Layers = Record<Layer, boolean>;

/** The one knee look (D-040): the joint and the leg's outline; the muscles are off until asked for. */
export const KNEE_LOOK: Layers = { bones: true, kneecap: true, ligaments: true, menisci: true, muscles: false, leg: true };

const KNEECAP = "patella";

/** The knee pack's structures to show solid, by the switches: everything else of the pack is a faint trace. */
export function kneeShown(layers: Layers, pack: readonly { id: string; group: string }[]): string[] {
  return pack
    .filter((p) => {
      if (p.id === KNEECAP) return layers.kneecap;
      if (p.group === "bone" || p.group === "cartilage") return layers.bones;
      if (p.group === "ligament" || p.group === "tendon") return layers.ligaments;
      if (p.group === "meniscus") return layers.menisci;
      if (p.group === "muscle") return layers.muscles;
      return false;
    })
    .map((p) => p.id);
}

/** The body's systems to hide for the switches: the leg's outline is its skeleton. */
export function bodyHidden(layers: Layers): string[] {
  return layers.leg ? [] : ["skeletal"];
}

/** Whether anything differs from the one look, so `Show all` has something to bring back. */
export function changed(layers: Layers, apart: number): boolean {
  return apart > 0 || (Object.keys(KNEE_LOOK) as Layer[]).some((k) => layers[k] !== KNEE_LOOK[k]);
}
