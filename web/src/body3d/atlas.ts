// The anatomy the stage shows after the particle intro, read from the packs the F13-to-3D lane ships in
// frontend/public/anatomy (read-only here): the whole body (BodyParts3D, CC BY 4.0), the detailed knee
// (SPL Knee Atlas, 3D Slicer licence), and regions.json, which says where the knee sits in the body.
// Every name shown comes from the manifests; nothing is named here (R5).
import bodyUrl from "../../../frontend/public/anatomy/body.glb?url";
import kneeUrl from "../../../frontend/public/anatomy/knee.glb?url";
import bodyManifest from "../../../frontend/public/anatomy/body.manifest.json";
import kneeManifest from "../../../frontend/public/anatomy/knee.manifest.json";
import regionsJson from "../../../frontend/public/anatomy/regions.json";

export type PackId = "body" | "knee";

export interface Part {
  /** The mesh name in the GLB. */
  id: string;
  label: string;
  /** "bone", "ligament", "skeletal"...: the pack's own grouping. */
  group: string;
  pack: PackId;
  source: string;
}

export interface Region {
  pack: string;
  scale: number[];
  position: number[];
  /** Where the camera looks, and how big the thing there is, in metres. */
  focus: number[];
  radius: number;
  /** Body meshes the detailed pack replaces. */
  bodyParts: string[];
}

interface ManifestRow { id: string; label: string; group: string; source: string }
const rows = (list: ManifestRow[], pack: PackId): Part[] => list.map((p) => ({ id: p.id, label: p.label, group: p.group, pack, source: p.source }));

export const ATLAS = {
  bodyUrl,
  kneeUrl,
  body: rows(bodyManifest as ManifestRow[], "body"),
  knee: rows(kneeManifest as ManifestRow[], "knee"),
  regions: regionsJson as Record<string, Region>,
};

export const KNEE_IDS = new Set(ATLAS.knee.map((p) => p.id));
const BY_ID = { body: new Map(ATLAS.body.map((p) => [p.id, p])), knee: new Map(ATLAS.knee.map((p) => [p.id, p])) };

export function partOf(pack: PackId, id: string): Part | null {
  return BY_ID[pack].get(id) ?? null;
}

/** The region of a case: "left" + "knee" -> regions.json "left-knee". */
export function regionFor(side: string, region: string): Region | null {
  return ATLAS.regions[`${side}-${region}`] ?? null;
}

/** The knee pack's groups in the order a reader meets them, each with its structures. */
export function kneeGroups(): { group: string; parts: Part[] }[] {
  const out: { group: string; parts: Part[] }[] = [];
  for (const p of ATLAS.knee) {
    const g = out.find((x) => x.group === p.group);
    if (g) g.parts.push(p);
    else out.push({ group: p.group, parts: [p] });
  }
  return out;
}

/** The credits both packs ask for (frontend/public/anatomy/ATTRIBUTION.md). */
export const CREDITS = [
  "Whole body: BodyParts3D 4.0, © The Database Center for Life Science, CC BY 4.0, as simplified by the human-atlas project (MIT).",
  "Knee: SPL Knee Atlas, Surgical Planning Laboratory, Brigham and Women's Hospital, Harvard Medical School, via Open Anatomy (3D Slicer licence). One reference knee, not a patient's scan; not for clinical use.",
];
