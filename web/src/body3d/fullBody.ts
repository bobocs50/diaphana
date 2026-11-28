// The body in full detail: the atlas viewer's own model (atlas/public/models: BodyParts3D 4.0, CC BY 4.0, as
// optimised by human-atlas, MIT), 2.3 million triangles in 15 chunks. The stage opens on the light body.glb,
// fetches this one behind it and lets it take the light one's place. This file reads the chunks into one
// set of buffers per system, so a system is still one draw call. It knows nothing of three.js.

export interface FullIndexPart { id: string; name: string; system: string; chunk: number; positions: number; normals: number; indices: number; vertexCount: number; indexCount: number }
export interface FullIndex { chunks: { url: string; bytes: number; gzip?: string }[]; parts: FullIndexPart[] }

/** Positions in metres, normals as signed shorts (the graphics card normalises them), indices into both. */
export interface FullBuffers { position: Float32Array; normal: Int16Array; index: Uint32Array }
/** One structure: which buffers it lies in, where its triangles are there, and the box around it. */
export interface FullPart { id: string; group: string; buffers: string; start: number; count: number; min: number[]; max: number[] }
/** `buffers` holds one entry per system, and one per structure that has to stay a mesh of its own. */
export interface FullBody { buffers: Map<string, FullBuffers>; parts: FullPart[] }

interface Slot { part: FullPart; vertexAt: number }
export interface FullPlan { body: FullBody; slots: (Slot | null)[] }

const count = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new Error("the full body's index is not what was expected");
  return v;
};

export function parseFullIndex(json: unknown): FullIndex {
  const j = json as { chunks?: unknown; parts?: unknown } | null;
  if (!j || !Array.isArray(j.chunks) || !Array.isArray(j.parts)) throw new Error("the full body's index is not what was expected");
  const chunks = j.chunks.map((c: { url?: unknown; bytes?: unknown; gzip?: unknown }) => {
    if (typeof c?.url !== "string") throw new Error("the full body's index is not what was expected");
    return { url: c.url, bytes: count(c.bytes), ...(typeof c.gzip === "string" ? { gzip: c.gzip } : {}) };
  });
  const parts = j.parts.map((p: Record<string, unknown>) => {
    if (typeof p?.id !== "string" || count(p.chunk) >= chunks.length) throw new Error("the full body's index is not what was expected");
    return { id: p.id, name: typeof p.name === "string" ? p.name : p.id, system: typeof p.system === "string" ? p.system : "", chunk: count(p.chunk), positions: count(p.positions), normals: count(p.normals), indices: count(p.indices), vertexCount: count(p.vertexCount), indexCount: count(p.indexCount) };
  });
  return { chunks, parts };
}

/**
 * Room for every structure of the model, before a single chunk has arrived. `named` gives a mesh of the
 * model its id and system on the stage (undefined leaves it out); the ids in `alone` get buffers of their
 * own instead of a place in their system's.
 */
export function planFullBody(index: FullIndex, named: (part: FullIndexPart) => { id: string; group: string } | undefined, alone: ReadonlySet<string>): FullPlan {
  const sizes = new Map<string, { vertices: number; indices: number }>();
  const slots = index.parts.map((p): Slot | null => {
    const name = named(p);
    if (!name) return null;
    const key = alone.has(name.id) ? `part:${name.id}` : name.group;
    const size = sizes.get(key) ?? { vertices: 0, indices: 0 };
    sizes.set(key, size);
    const slot = { part: { id: name.id, group: name.group, buffers: key, start: size.indices, count: p.indexCount, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }, vertexAt: size.vertices };
    size.vertices += p.vertexCount;
    size.indices += p.indexCount;
    return slot;
  });
  const buffers = new Map<string, FullBuffers>();
  for (const [key, size] of sizes) buffers.set(key, { position: new Float32Array(size.vertices * 3), normal: new Int16Array(size.vertices * 3), index: new Uint32Array(size.indices) });
  return { body: { buffers, parts: slots.filter((s): s is Slot => !!s).map((s) => s.part) }, slots };
}

/** Copies the structures of one chunk to their places. Throws when the chunk is shorter than the index says. */
export function fillChunk(plan: FullPlan, index: FullIndex, chunk: number, data: ArrayBuffer): void {
  index.parts.forEach((p, i) => {
    const slot = plan.slots[i];
    if (p.chunk !== chunk || !slot) return;
    const n = p.vertexCount * 3;
    if (p.positions + n * 4 > data.byteLength || p.normals + n * 2 > data.byteLength || p.indices + p.indexCount * 4 > data.byteLength) throw new Error("a chunk of the full body is incomplete");
    const to = plan.body.buffers.get(slot.part.buffers)!;
    const position = new Float32Array(data, p.positions, n);
    to.position.set(position, slot.vertexAt * 3);
    to.normal.set(new Int16Array(data, p.normals, n), slot.vertexAt * 3);
    const index32 = new Uint32Array(data, p.indices, p.indexCount);
    for (let k = 0; k < index32.length; k++) {
      if (index32[k] >= p.vertexCount) throw new Error("a chunk of the full body is incomplete");
      to.index[slot.part.start + k] = index32[k] + slot.vertexAt;
    }
    const { min, max } = slot.part;
    for (let k = 0; k < n; k++) {
      const v = position[k], axis = k % 3;
      if (v < min[axis]) min[axis] = v;
      if (v > max[axis]) max[axis] = v;
    }
  });
}

/**
 * The bytes of one chunk. A host may send a .gz file as it is or already unpacked (Content-Encoding), so the
 * payload itself says which: the same check as atlas/app/model-download.ts.
 */
export async function readChunk(response: Response, expectedBytes: number): Promise<ArrayBuffer> {
  if (!response.ok) throw new Error("a chunk of the full body did not load");
  const payload = await response.arrayBuffer();
  const head = new Uint8Array(payload, 0, Math.min(2, payload.byteLength));
  const packed = head[0] === 0x1f && head[1] === 0x8b;
  const data = packed ? await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : payload;
  if (data.byteLength !== expectedBytes) throw new Error("a chunk of the full body is incomplete");
  return data;
}

export interface FullSource {
  indexUrl: string;
  /** The address of a chunk file, from the name the index gives it; undefined when this build does not ship it. */
  chunkUrl: (listed: string) => string | undefined;
  named: (part: FullIndexPart) => { id: string; group: string } | undefined;
}

/** Fetches the whole model, three chunks at a time. Rejects on the first thing that goes wrong. */
export async function loadFullBody(source: FullSource, alone: ReadonlySet<string>, signal: AbortSignal): Promise<FullBody> {
  const res = await fetch(source.indexUrl, { signal });
  if (!res.ok) throw new Error("the full body's index did not load");
  const index = parseFullIndex(await res.json());
  const plan = planFullBody(index, source.named, alone);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < index.chunks.length) {
      const i = next++, chunk = index.chunks[i];
      const url = source.chunkUrl(chunk.gzip ?? `${chunk.url}.gz`) ?? source.chunkUrl(chunk.url);
      if (!url) throw new Error("a chunk of the full body is not part of this build");
      fillChunk(plan, index, i, await readChunk(await fetch(url, { signal }), chunk.bytes));
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return plan.body;
}
