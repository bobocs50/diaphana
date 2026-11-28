import type { BodyMark, Fact, Level, LiveUpdate, Mark, MarkKind, Part, Pin, Point, Ring } from "./types";

export type DrawSource = "f13" | "sample";

export type BoardState = {
  diagnosis: string;
  request: string;
  level: Level;
  svgText: string | null;
  source: DrawSource | null;
  seconds: number | null;
  drawing: boolean;
  error: string | null;
  parts: Part[];
  suggested: string[];
  marks: Record<string, Mark>;
  rings: Ring[];
  pins: Pin[];
  selected: string | null;
  facts: Fact[];
  atlasNames: Record<string, string>;
  sent: boolean;
};

export type BoardAction =
  | { type: "field"; diagnosis?: string; request?: string; level?: Level }
  | { type: "drawStart" }
  | { type: "drawDone"; svgText: string; source: DrawSource; seconds: number | null; error?: string | null; suggested?: string[] }
  | { type: "drawFail"; error: string }
  | { type: "parts"; parts: Part[] }
  | { type: "tap"; partId: string; kind: MarkKind }
  | { type: "select"; partId: string | null }
  | { type: "setKind"; partId: string; kind: MarkKind }
  | { type: "note"; partId: string; note: string }
  | { type: "unmark"; partId: string }
  | { type: "ring"; points: Point[]; partIds: string[] }
  | { type: "removeRing"; id: string }
  | { type: "pin"; x: number; y: number; partId: string | null }
  | { type: "pinText"; id: string; text: string }
  | { type: "removePin"; id: string }
  | { type: "clear" }
  | { type: "live"; update: LiveUpdate }
  | { type: "sent" };

export const initialBoard: BoardState = {
  diagnosis: "",
  request: "",
  level: "adult",
  svgText: null,
  source: null,
  seconds: null,
  drawing: false,
  error: null,
  parts: [],
  suggested: [],
  marks: {},
  rings: [],
  pins: [],
  selected: null,
  facts: [],
  atlasNames: {},
  sent: false,
};

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

// Anything the contract does not call damaged shows as yellow: a live mark is never dropped silently.
const liveKind = (kind: string): MarkKind => (kind === "damaged" ? "damaged" : "important");

const unmarked = { marks: {}, rings: [], pins: [], selected: null, suggested: [] };

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  // After "Send to patient" the board is what the patient got; only drawing a new one reopens it.
  if (state.sent && !["field", "select", "drawStart", "drawDone", "drawFail", "parts"].includes(action.type)) return state;
  switch (action.type) {
    case "field":
      return {
        ...state,
        diagnosis: action.diagnosis ?? state.diagnosis,
        request: action.request ?? state.request,
        level: action.level ?? state.level,
      };
    case "drawStart":
      return { ...state, drawing: true, error: null };
    case "drawDone":
      return {
        ...state,
        ...unmarked,
        svgText: action.svgText,
        source: action.source,
        seconds: action.seconds,
        drawing: false,
        error: action.error ?? null,
        suggested: action.suggested ?? [],
        sent: false,
        // Marks heard in the transcript before the drawing arrived stay; they are about the patient, not the picture.
        marks: Object.fromEntries(Object.entries(state.marks).filter(([, m]) => m.source === "live")),
      };
    case "drawFail":
      return { ...state, drawing: false, error: action.error };
    case "parts":
      return { ...state, parts: action.parts };
    case "tap": {
      const cur = state.marks[action.partId];
      const marks = { ...state.marks };
      if (cur && cur.kind === action.kind) delete marks[action.partId];
      else marks[action.partId] = { partId: action.partId, kind: action.kind, note: cur?.note ?? "", source: "doctor" };
      return { ...state, marks, selected: action.partId };
    }
    case "select":
      return { ...state, selected: action.partId };
    case "setKind": {
      const cur = state.marks[action.partId];
      if (!cur) return state;
      return { ...state, marks: { ...state.marks, [action.partId]: { ...cur, kind: action.kind, source: "doctor" } } };
    }
    case "note": {
      const cur = state.marks[action.partId];
      if (!cur) return state;
      return { ...state, marks: { ...state.marks, [action.partId]: { ...cur, note: action.note } } };
    }
    case "unmark": {
      const marks = { ...state.marks };
      delete marks[action.partId];
      return { ...state, marks };
    }
    case "ring":
      return { ...state, rings: [...state.rings, { id: nextId("ring"), points: action.points, partIds: action.partIds }] };
    case "removeRing":
      return { ...state, rings: state.rings.filter((r) => r.id !== action.id) };
    case "pin":
      return { ...state, pins: [...state.pins, { id: nextId("pin"), x: action.x, y: action.y, partId: action.partId, text: "" }] };
    case "pinText":
      return { ...state, pins: state.pins.map((p) => (p.id === action.id ? { ...p, text: action.text } : p)) };
    case "removePin":
      return { ...state, pins: state.pins.filter((p) => p.id !== action.id) };
    case "clear":
      return { ...state, ...unmarked, suggested: state.suggested };
    case "live": {
      const u = action.update;
      const marks = { ...state.marks };
      for (const m of u.marks ?? []) {
        if (!m.partId) continue;
        // The doctor's own tap wins over what the transcript step heard (docs/ARCHITECTURE.md 2.5 step 5).
        if (marks[m.partId]?.source === "doctor") continue;
        marks[m.partId] = { partId: m.partId, kind: liveKind(m.kind), note: m.note ?? "", source: "live" };
      }
      return {
        ...state,
        marks,
        request: u.f13Prompt ?? state.request,
        facts: u.facts ?? state.facts,
        atlasNames: { ...state.atlasNames, ...(u.atlasNames ?? {}) },
      };
    }
    case "sent":
      return { ...state, sent: true, selected: null };
  }
}

export function partLabel(state: BoardState, partId: string): string {
  return state.parts.find((p) => p.id === partId)?.label ?? partId.replace(/-/g, " ");
}

// The 3D body gets the transcript step's atlas name when it gave one, else the F13 part id, which
// body3d/parts.ts already matches to the heart (docs/ARCHITECTURE.md 2.4).
export function bodyMarks(state: BoardState): BodyMark[] {
  const out = new Map<string, BodyMark>();
  const name = (id: string) => state.atlasNames[id] ?? id;
  for (const r of state.rings) for (const id of r.partIds) out.set(id, { part: name(id), kind: "info" });
  for (const m of Object.values(state.marks)) out.set(m.partId, { part: name(m.partId), kind: m.kind });
  return [...out.values()];
}
