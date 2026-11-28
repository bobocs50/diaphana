import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KNEE_IDS } from "../body3d/atlas";
import { kneeIdFor, linkMarks, partsForStroke, sketchReduce, strokeKind, withSketch, type Point, type Sketch } from "./sketch";

// The knee drawing the step shows, read as text: every part it names must be a structure of the knee pack.
const drawing = readFileSync(new URL("../../../samples/knee-labelled.svg", import.meta.url), "utf8");
const drawingParts = [...new Set([...drawing.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]))];

const circle = (cx: number, cy: number, r: number): Point[] =>
  Array.from({ length: 25 }, (_, i) => ({ x: cx + r * Math.cos((i / 24) * 2 * Math.PI), y: cy + r * Math.sin((i / 24) * 2 * Math.PI) }));
const line = (from: Point, to: Point, n = 10): Point[] => Array.from({ length: n + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }));
const last = (h: Sketch[]) => h[h.length - 1];

describe("the knee drawing", () => {
  it("names only structures of the knee pack", () => {
    expect(drawingParts.length).toBeGreaterThanOrEqual(10);
    for (const part of drawingParts) expect(KNEE_IDS.has(kneeIdFor(part) ?? ""), part).toBe(true);
  });

  it("reads the drawing's names with the transcript's rules", () => {
    expect(kneeIdFor("anterior-cruciate-ligament")).toBe("anterior_cruciate_ligament");
    expect(kneeIdFor("medial-collateral-ligament")).toBe("tibial_collateral_ligament");
    expect(kneeIdFor("lateral-collateral-ligament")).toBe("fibular_collateral_ligament");
    expect(kneeIdFor("articular-cartilage")).toBe("femoral_cartilage");
    expect(kneeIdFor("background")).toBeNull();
  });
});

describe("a stroke on the drawing", () => {
  // Boxes in drawing units: a small ligament in the middle, a wide cartilage whose middle is in the same place.
  const boxes = { acl: { x: -10, y: -20, w: 20, h: 40 }, cartilage: { x: -120, y: -15, w: 240, h: 30 }, femur: { x: -60, y: -160, w: 120, h: 120 }, tibia: { x: -60, y: 40, w: 120, h: 120 } };

  it("tells a tap from a loop from a line", () => {
    expect(strokeKind([{ x: 1, y: 1 }])).toBe("tap");
    expect(strokeKind(line({ x: 0, y: 0 }, { x: 3, y: 2 }))).toBe("tap");
    expect(strokeKind(circle(0, 0, 30))).toBe("loop");
    expect(strokeKind(line({ x: 0, y: 0 }, { x: 80, y: 0 }))).toBe("line");
  });

  it("means the part under a tap, and nothing on the background", () => {
    expect(partsForStroke([{ x: 0, y: 0 }], () => "acl", boxes)).toEqual(["acl"]);
    expect(partsForStroke([{ x: 0, y: 0 }], () => null, boxes)).toEqual([]);
  });

  it("means every part a loop goes round, and not a big part whose middle it happens to circle", () => {
    expect(partsForStroke(circle(0, 0, 30), () => "femur", boxes)).toEqual(["acl"]);
    expect(partsForStroke(circle(0, 0, 175), () => null, boxes).sort()).toEqual(["acl", "cartilage", "femur", "tibia"]);
  });

  it("falls back to what a loop crossed when it goes round nothing whole", () => {
    expect(partsForStroke(circle(0, -100, 20), (p) => (p.y < -100 ? "femur" : null), boxes)).toEqual(["femur"]);
  });

  it("means the part a line crosses most", () => {
    const pts = line({ x: 0, y: 0 }, { x: 100, y: 0 });
    expect(partsForStroke(pts, (p) => (p.x < 80 ? "acl" : "femur"), boxes)).toEqual(["acl"]);
    expect(partsForStroke(pts, (p) => (p.x < 50 ? "acl" : "femur"), boxes).sort()).toEqual(["acl", "femur"]);
  });
});

describe("the drawing's history", () => {
  const tap = { type: "stroke" as const, points: [{ x: 0, y: 0 }] };
  const ink = { type: "stroke" as const, points: circle(0, 0, 30) };

  it("marks with the visit time, keeps drawn ink, and lets a tap take a mark back", () => {
    let h = sketchReduce([], { ...ink, parts: ["anterior-cruciate-ligament"], at: 8 });
    expect(last(h).marks).toEqual([{ part: "anterior-cruciate-ligament", id: "anterior_cruciate_ligament", at: 8 }]);
    expect(last(h).strokes).toHaveLength(1);
    h = sketchReduce(h, { ...tap, parts: ["medial-meniscus"], at: 12 });
    expect(last(h).marks.map((m) => m.id)).toEqual(["anterior_cruciate_ligament", "medial_meniscus"]);
    expect(last(h).strokes).toHaveLength(1);
    h = sketchReduce(h, { ...tap, parts: ["medial-meniscus"], at: 14 });
    expect(last(h).marks.map((m) => m.id)).toEqual(["anterior_cruciate_ligament"]);
  });

  it("never marks twice, never marks the background, and takes back exactly the last stroke", () => {
    let h = sketchReduce([], { ...ink, parts: ["tibia"], at: 1 });
    h = sketchReduce(h, { ...ink, parts: ["tibia", "background"], at: 2 });
    expect(last(h).marks).toEqual([{ part: "tibia", id: "tibia", at: 1 }]);
    expect(sketchReduce(h, { type: "undo" })).toHaveLength(1);
    h = sketchReduce(h, { type: "clear" });
    expect(last(h)).toEqual({ marks: [], strokes: [] });
    expect(last(sketchReduce(h, { type: "undo" })).marks).toHaveLength(1);
  });
});

describe("marks and the transcript", () => {
  const bubbles = [
    { id: 0, at: 4, text: "So I have looked at your MRI." },
    { id: 1, at: 8, text: "Your left knee has a partial tear of the anterior cruciate ligament." },
  ];

  it("belong to the sentence being spoken when they were made", () => {
    const marks = [
      { part: "anterior-cruciate-ligament", id: "anterior_cruciate_ligament", at: 6 },
      { part: "tibia", id: "tibia", at: 8.5 },
      { part: "femur", id: "femur", at: 20 },
    ];
    expect([...linkMarks(bubbles, marks)]).toEqual([[1, ["anterior_cruciate_ligament", "tibia"]]]);
  });

  it("join the findings as the problem, with the manifest's label and the transcript's note", () => {
    const said = [{ id: "anterior_cruciate_ligament", pack: "knee" as const, label: "Anterior cruciate ligament", kind: "important" as const, note: "partly torn" }];
    expect(withSketch(said, [{ part: "anterior-cruciate-ligament", id: "anterior_cruciate_ligament", at: 6 }, { part: "medial-meniscus", id: "medial_meniscus", at: 9 }])).toEqual([
      { id: "anterior_cruciate_ligament", pack: "knee" as const, label: "Anterior cruciate ligament", kind: "damaged", note: "partly torn" },
      { id: "medial_meniscus", pack: "knee" as const, label: "Medial meniscus", kind: "damaged", note: "" },
    ]);
  });
});
