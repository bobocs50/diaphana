// Shapes the doctor dashboard shares with the live transcript step and the 3D body.
// The live shapes mirror POST /api/live/prompt in docs/CONTRACTS.md (D-010).

export type Level = "kid" | "adult" | "senior";

// Tap colours: red for the problem, yellow for what matters around it (docs/PRODUCT.md 4.1).
export type MarkKind = "damaged" | "important";

export type MarkSource = "doctor" | "live";

// One named group of the F13 drawing; id is its data-part, label is F13's own label text when it drew one (R1).
export type Part = { id: string; label: string };

export type Mark = { partId: string; kind: MarkKind; note: string; source: MarkSource };

// Rings and pins live in the F13 SVG's own viewBox units, so they stay on the part when the board resizes.
export type Point = [number, number];
export type Ring = { id: string; points: Point[]; partIds: string[] };
export type Pin = { id: string; x: number; y: number; partId: string | null; text: string };

export type Fact = { head: string; body: string };

// What the live transcript panel hands to the dashboard; every field is optional so partial updates work.
export type LiveUpdate = {
  f13Prompt?: string;
  marks?: { partId: string; kind: string; note?: string }[];
  facts?: Fact[];
  atlasNames?: Record<string, string>;
};

// A part as the 3D body takes it (web/src/body3d/marks.ts): a circled part shows in the info colour.
export type BodyMark = { part: string; kind: MarkKind | "info" };
