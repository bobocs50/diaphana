// Builds the boards behind "Why?", "Simpler please" and a part tap (docs/PRODUCT.md 4.2).
// Planner, builder and checker (docs/ARCHITECTURE.md 2.3): the request below is the plan, F13 builds,
// checkBoard checks; a failed check retries once and then falls back to the sample drawing or to words.
import { drawDiagram } from "./api";
import { checkBoard, newBoardId, type Board, type BoardAbout, type BoardKind } from "./boards";
import { LEVEL_LABEL, partInfo, plainName, type Level, type SampleDiagnosis } from "./sample";
import { partsOf, sanitiseSvg, type Part } from "./svg";

export type Case = {
  diagnosis: string;
  sample: SampleDiagnosis | null;
  marked: string[];
};

const MAX_TRIES = 2;

type Drawn = Pick<Board, "svg" | "parts" | "source" | "check">;

async function drawChecked(request: string, focus: string | null): Promise<Drawn | null> {
  let last: Drawn | null = null;
  for (let i = 0; i < MAX_TRIES; i++) {
    const r = await drawDiagram(request);
    if (!r.ok) return last; // no key or no answer: retrying the same call will not help
    const parts = partsOf(r.value.svg);
    const check = checkBoard(r.value.svg, parts, focus);
    last = { svg: r.value.svg, parts, source: { kind: "f13", seconds: r.value.seconds }, check };
    if (check.ok) return last;
  }
  return last;
}

function fromSample(svg: string, focus: string | null): Drawn {
  const parts = partsOf(svg);
  return { svg, parts, source: { kind: "sample" }, check: checkBoard(svg, parts, focus) };
}

const WORDS_ONLY: Drawn = { svg: null, parts: [], source: { kind: "text" }, check: checkBoard(null, [], null) };

function board(kind: BoardKind, parentId: string | null, question: string, level: Level, focus: string | null, drawn: Drawn, about?: BoardAbout): Board {
  return { boardId: newBoardId(), parentId, kind, about: about ?? (kind === "simpler" ? "home" : kind), question, level, focus, ...drawn };
}

// The home board is the doctor's drawing, so it is never redrawn: the sample, or F13 once for a live visit.
export async function homeBoard(c: Case, level: Level): Promise<Board> {
  const question = "Your doctor's drawing";
  if (c.sample) return board("home", null, question, level, null, fromSample(c.sample.svg, null));
  const drawn = await drawChecked(`${c.diagnosis}: the affected structures, labelled`, null);
  return board("home", null, question, level, null, drawn ?? WORDS_ONLY);
}

export async function whyBoard(c: Case, parent: Board, level: Level): Promise<Board> {
  const question = "Why did this happen?";
  const ask = c.sample?.why?.ask ?? "the cause, labelled";
  const drawn = await drawChecked(`Why ${c.diagnosis.toLowerCase()} happens: ${ask}`, null);
  if (drawn?.check.ok) return board("why", parent.boardId, question, level, null, drawn);
  if (c.sample?.why) return board("why", parent.boardId, question, level, null, fromSample(c.sample.why.svg, null));
  return board("why", parent.boardId, question, level, null, drawn ?? WORDS_ONLY);
}

// Simpler keeps the same drawing and part ids and restyles it one level down (docs/ARCHITECTURE.md 2.1).
export function simplerBoard(parent: Board, level: Level): Board {
  const { svg, parts, source, check } = parent;
  return board("simpler", parent.boardId, `Simpler please (${LEVEL_LABEL[level].toLowerCase()})`, level, parent.focus, { svg, parts, source, check }, parent.about);
}

export async function partBoard(c: Case, parent: Board, part: Part, level: Level): Promise<Board> {
  const name = plainName(part.id, level, part.label);
  const question = `Show me the ${name.toLowerCase()}`;
  const context = c.sample?.ask ?? c.diagnosis;
  const drawn = await drawChecked(`Close-up of the ${part.label.toLowerCase()} (id ${part.id}), from ${context}`, part.id);
  if (drawn?.check.ok) return board("part", parent.boardId, question, level, part.id, drawn);
  // No better drawing: show the parent's drawing again, focused on the part the patient tapped.
  const { svg, parts, source } = parent;
  return board("part", parent.boardId, question, level, part.id, { svg, parts, source, check: checkBoard(svg, parts, part.id) });
}

export type BoardText = { head: string; body: string };

// Words for a board. Sample visits read the sample texts; a live visit has only F13's own title and
// description until the explanation endpoint exists (docs/CONTRACTS.md, POST /api/explain).
export function boardText(b: Board, c: Case, level: Level): BoardText | null {
  const t = c.sample?.text[level];
  if (b.about === "part" && b.focus) {
    const part = b.parts.find((p) => p.id === b.focus);
    const info = partInfo(b.focus, level);
    if (part || info) return { head: plainName(b.focus, level, part?.label ?? b.focus), body: info ?? "" };
  }
  if (t && b.about === "why") return { head: "Why this happens", body: t.why };
  if (t) return { head: t.head, body: t.body };
  return svgText(b.svg);
}

function svgText(svg: string | null): BoardText | null {
  const node = svg ? sanitiseSvg(svg) : null;
  const head = node?.querySelector("title")?.textContent?.trim();
  if (!head) return null;
  return { head, body: node?.querySelector("desc")?.textContent?.trim() ?? "" };
}
