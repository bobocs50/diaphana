// Reads web/public/atlas/body.json + body.bin, written by web/tools/extract_body_pack.py: a point cloud over
// the skin and the left knee bones, cut out of the human-atlas BodyParts3D data (docs/FRONTEND.md 6.2).
// BodyParts3D is CC BY 4.0, so its credit line travels with the pack and is shown on the stage (R5).

export interface LegSection { y: number; cx: number; cz: number; rx: number; rz: number }
interface PackMeshJson { id: string; src: string; name: string; p: number; v: number; i: number; n: number }
export interface BodyPackJson {
  source: string;
  axes: string;
  centre: [number, number, number];
  half: number;
  points: { p: number; count: number };
  knee: { side: string; centre: [number, number, number]; sections: LegSection[] };
  meshes: PackMeshJson[];
}

export interface PackMesh { id: string; name: string; positions: Float32Array; indices: Uint16Array }
export interface Knee { centre: [number, number, number]; sections: LegSection[] }
export interface BodyPack {
  source: string;
  /** xyz in metres: y up, +x the patient's left, +z the front. */
  points: Float32Array;
  knee: Knee;
  /** Not drawn yet: the zoom (docs/FRONTEND.md 6.3) turns these solid. Ids are the F13 data-part names (6.4). */
  meshes: PackMesh[];
}

function positions(bin: ArrayBuffer, offset: number, count: number, centre: readonly number[], half: number): Float32Array {
  if (offset < 0 || offset + count * 6 > bin.byteLength) throw new Error("body pack: positions run past the end of body.bin");
  const q = new Int16Array(bin, offset, count * 3);
  const out = new Float32Array(q.length);
  for (let k = 0; k < q.length; k++) out[k] = (q[k] / 32767) * half + centre[k % 3];
  return out;
}

export function decodeBodyPack(meta: BodyPackJson, bin: ArrayBuffer): BodyPack {
  const meshes = meta.meshes.map((m) => {
    if (m.i < 0 || m.i + m.n * 2 > bin.byteLength) throw new Error(`body pack: indices of ${m.id} run past the end of body.bin`);
    return { id: m.id, name: m.name, positions: positions(bin, m.p, m.v, meta.centre, meta.half), indices: new Uint16Array(bin, m.i, m.n) };
  });
  return {
    source: meta.source,
    points: positions(bin, meta.points.p, meta.points.count, meta.centre, meta.half),
    knee: { centre: meta.knee.centre, sections: meta.knee.sections },
    meshes,
  };
}

export async function loadBodyPack(baseUrl: string, signal?: AbortSignal): Promise<BodyPack> {
  const [meta, bin] = await Promise.all(
    ["body.json", "body.bin"].map(async (name) => {
      const res = await fetch(baseUrl + name, { signal });
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      return res;
    }),
  );
  return decodeBodyPack((await meta.json()) as BodyPackJson, await bin.arrayBuffer());
}
