import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fillChunk, parseFullIndex, planFullBody, readChunk, type FullIndex } from "./fullBody";

/** One chunk in the model's own layout: per structure float positions, short normals, 32-bit indices. */
function chunkOf(parts: { positions: number[]; indices: number[] }[]): { data: ArrayBuffer; rows: { positions: number; normals: number; indices: number; vertexCount: number; indexCount: number }[] } {
  const rows: { positions: number; normals: number; indices: number; vertexCount: number; indexCount: number }[] = [];
  let at = 0;
  for (const p of parts) {
    const positions = at; at += p.positions.length * 4;
    const normals = at; at += p.positions.length * 2; at += at % 4;
    const indices = at; at += p.indices.length * 4;
    rows.push({ positions, normals, indices, vertexCount: p.positions.length / 3, indexCount: p.indices.length });
  }
  const data = new ArrayBuffer(at);
  parts.forEach((p, i) => {
    new Float32Array(data, rows[i].positions, p.positions.length).set(p.positions);
    new Int16Array(data, rows[i].normals, p.positions.length).fill(100 + i);
    new Uint32Array(data, rows[i].indices, p.indices.length).set(p.indices);
  });
  return { data, rows };
}

const tri = (x: number) => ({ positions: [x, 0, 0, x + 1, 0, 0, x, 2, 0], indices: [0, 1, 2] });
const first = chunkOf([tri(0), tri(10)]), second = chunkOf([tri(20), tri(30)]);
const index: FullIndex = {
  chunks: [{ url: "/models/body-0.bin", bytes: first.data.byteLength }, { url: "/models/body-1.bin", bytes: second.data.byteLength }],
  parts: [{ id: "A", name: "Femur", system: "skeletal", chunk: 0, ...first.rows[0] }, { id: "B", name: "Biceps", system: "muscular", chunk: 0, ...first.rows[1] }, { id: "C", name: "Tibia", system: "skeletal", chunk: 1, ...second.rows[0] }, { id: "X", name: "Left out", system: "skeletal", chunk: 1, ...second.rows[1] }],
};
const named = (p: { id: string }) => ({ A: { id: "femur", group: "skeletal" }, B: { id: "biceps", group: "muscular" }, C: { id: "tibia", group: "skeletal" } })[p.id];

describe("the full body", () => {
  it("puts the structures of a system into one set of buffers, whatever chunk they came in", () => {
    const plan = planFullBody(index, named, new Set());
    fillChunk(plan, index, 1, second.data);
    fillChunk(plan, index, 0, first.data);
    const bone = plan.body.buffers.get("skeletal")!;
    expect([...bone.position]).toEqual([0, 0, 0, 1, 0, 0, 0, 2, 0, 20, 0, 0, 21, 0, 0, 20, 2, 0]);
    expect([...bone.index]).toEqual([0, 1, 2, 3, 4, 5]);
    expect([...bone.normal.slice(0, 3)]).toEqual([100, 100, 100]);
    expect([...plan.body.buffers.keys()].sort()).toEqual(["muscular", "skeletal"]);
  });

  it("says where each structure's triangles are and how big it is, and leaves out what the stage does not know", () => {
    const plan = planFullBody(index, named, new Set());
    fillChunk(plan, index, 0, first.data);
    fillChunk(plan, index, 1, second.data);
    expect(plan.body.parts).toEqual([
      { id: "femur", group: "skeletal", buffers: "skeletal", start: 0, count: 3, min: [0, 0, 0], max: [1, 2, 0] },
      { id: "biceps", group: "muscular", buffers: "muscular", start: 0, count: 3, min: [10, 0, 0], max: [11, 2, 0] },
      { id: "tibia", group: "skeletal", buffers: "skeletal", start: 3, count: 3, min: [20, 0, 0], max: [21, 2, 0] },
    ]);
  });

  it("gives a structure that has to stand alone its own buffers", () => {
    const plan = planFullBody(index, named, new Set(["tibia"]));
    fillChunk(plan, index, 0, first.data);
    fillChunk(plan, index, 1, second.data);
    expect([...plan.body.buffers.get("part:tibia")!.index]).toEqual([0, 1, 2]);
    expect([...plan.body.buffers.get("skeletal")!.index]).toEqual([0, 1, 2]);
    expect(plan.body.parts[2]).toMatchObject({ id: "tibia", buffers: "part:tibia", start: 0, count: 3 });
  });

  it("refuses a chunk that is shorter than the index says, or that points outside a structure", () => {
    const plan = planFullBody(index, named, new Set());
    expect(() => fillChunk(plan, index, 0, first.data.slice(0, first.data.byteLength - 4))).toThrow();
    const bad = chunkOf([{ positions: tri(0).positions, indices: [0, 1, 7] }, tri(10)]);
    expect(() => fillChunk(plan, index, 0, bad.data)).toThrow();
  });

  it("refuses an index that is not one", () => {
    expect(() => parseFullIndex({ chunks: [], parts: "no" })).toThrow();
    expect(() => parseFullIndex({ chunks: [{ url: "a", bytes: 4 }], parts: [{ id: "A", name: "A", system: "s", chunk: 1, positions: 0, normals: 0, indices: 0, vertexCount: 0, indexCount: 0 }] })).toThrow();
    expect(() => parseFullIndex({ chunks: [{ url: "a", bytes: 4 }], parts: [{ id: "A", name: "A", system: "s", chunk: 0, positions: -1, normals: 0, indices: 0, vertexCount: 0, indexCount: 0 }] })).toThrow();
    expect(parseFullIndex(JSON.parse(JSON.stringify(index)))).toEqual(index);
  });

  it("reads a chunk whether the host sent the .gz as it is or unpacked it on the way", async () => {
    const raw = new Uint8Array(first.data);
    expect(new Uint8Array(await readChunk(new Response(gzipSync(raw)), raw.byteLength))).toEqual(raw);
    expect(new Uint8Array(await readChunk(new Response(raw), raw.byteLength))).toEqual(raw);
  });

  it("refuses a chunk of the wrong size and an answer that is not a file", async () => {
    await expect(readChunk(new Response(new Uint8Array(8)), 12)).rejects.toThrow();
    await expect(readChunk(new Response("not found", { status: 404 }), 9)).rejects.toThrow();
  });
});
