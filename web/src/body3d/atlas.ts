// The anatomy the stage shows after the particle intro, read from the packs the F13-to-3D lane ships in
// frontend/public/anatomy (read-only here): the whole body (BodyParts3D, CC BY 4.0), the detailed knee
// (SPL Knee Atlas, 3D Slicer licence), and regions.json, which says where the knee sits in the body.
// Every name shown comes from the manifests; nothing is named here. Their credits are in the README (R5).
import bodyUrl from "../../../frontend/public/anatomy/body.glb?url";
import kneeUrl from "../../../frontend/public/anatomy/knee.glb?url";
import bodyManifest from "../../../frontend/public/anatomy/body.manifest.json";
import kneeManifest from "../../../frontend/public/anatomy/knee.manifest.json";
import regionsJson from "../../../frontend/public/anatomy/regions.json";
import fullIndexUrl from "../../../atlas/public/models/atlas.json?url";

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

interface ManifestRow { id: string; label: string; group: string; source: string; sourceId?: string }
const rows = (list: ManifestRow[], pack: PackId): Part[] => list.map((p) => ({ id: p.id, label: p.label, group: p.group, pack, source: p.source }));

export const ATLAS = {
  bodyUrl,
  kneeUrl,
  body: rows(bodyManifest as ManifestRow[], "body"),
  knee: rows(kneeManifest as ManifestRow[], "knee"),
  regions: regionsJson as Record<string, Region>,
};

// The chunk files of the atlas viewer's full model, by file name. Asked for by address only: they are fetched
// after the light body is on screen (fullBody.ts) and never become part of the script.
const fullChunks = new Map(Object.entries(import.meta.glob("../../../atlas/public/models/body-*.bin.gz", { query: "?url", import: "default", eager: true }) as Record<string, string>)
  .map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]));
const bySource = new Map((bodyManifest as ManifestRow[]).filter((p) => p.sourceId).map((p) => [p.sourceId!, { id: p.id, group: p.group }]));

/** Where the body in full detail is, and which of the stage's structures each of its meshes is (body.manifest.json: sourceId). */
export const FULL_BODY = {
  indexUrl: fullIndexUrl,
  chunkUrl: (listed: string) => fullChunks.get(listed.slice(listed.lastIndexOf("/") + 1)),
  named: (sourceId: string) => bySource.get(sourceId),
};

/**
 * How the atlas viewer draws each system of the whole body: its colour table and material settings, copied
 * from atlas/app/anatomy.ts and atlas/app/scene.tsx (human-atlas, MIT), so the body looks here as it does there.
 */
export const SYSTEM_LOOK = {
  color: {
    skeletal: "#e2d9ba", muscular: "#a85b50", cardiac: "#b96760", sensory: "#b0c8ce", arterial: "#c05245", venous: "#527c9f",
    nervous: "#d8b565", respiratory: "#b98991", digestive: "#b8916b", urinary: "#b47961", lymphatic: "#879f7c", endocrine: "#c5a09a",
    reproductive: "#bda098", integumentary: "#ba9b7d", connective: "#aec3bb",
  } as Record<string, string>,
  metalness: 0.08,
  roughness: 0.53,
  /** The body surface is off until someone switches it on, as in the atlas viewer's own defaults. */
  hidden: ["integumentary"],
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
