// The board map: every "Why?", "Simpler please" or part tap adds a board under the one it came from,
// so the patient can always go back (docs/PRODUCT.md 4.2, docs/ARCHITECTURE.md 2.1).
import type { Level } from "./sample";
import type { Part } from "./svg";

export type BoardKind = "home" | "why" | "simpler" | "part";
// What the words on a board explain; a simpler board keeps its parent's.
export type BoardAbout = "home" | "why" | "part";

export type BoardSource =
  | { kind: "sample" }
  | { kind: "f13"; seconds: number }
  | { kind: "text" };

export type Check = { ok: boolean; notes: string[] };

export type Board = {
  boardId: string;
  parentId: string | null;
  kind: BoardKind;
  about: BoardAbout;
  question: string;
  level: Level;
  svg: string | null;
  parts: Part[];
  focus: string | null;
  source: BoardSource;
  check: Check;
};

export type BoardTree = { boards: Board[]; current: string };

let counter = 0;
export const newBoardId = () => `b${Date.now().toString(36)}${(counter++).toString(36)}`;

export function startTree(home: Board): BoardTree {
  return { boards: [home], current: home.boardId };
}

export function addBoard(tree: BoardTree, board: Board): BoardTree {
  return { boards: [...tree.boards, board], current: board.boardId };
}

export function goTo(tree: BoardTree, boardId: string): BoardTree {
  return tree.boards.some((b) => b.boardId === boardId) ? { ...tree, current: boardId } : tree;
}

export function currentBoard(tree: BoardTree): Board {
  return tree.boards.find((b) => b.boardId === tree.current) ?? tree.boards[0];
}

export function childrenOf(tree: BoardTree, boardId: string | null): Board[] {
  return tree.boards.filter((b) => b.parentId === boardId);
}

export function pathTo(tree: BoardTree, boardId: string): Board[] {
  const byId = new Map(tree.boards.map((b) => [b.boardId, b]));
  const path: Board[] = [];
  for (let b = byId.get(boardId); b; b = b.parentId ? byId.get(b.parentId) : undefined) path.unshift(b);
  return path;
}

// Code half of the board checker (docs/ARCHITECTURE.md 2.3). The LLM half waits on Q-002.
export function checkBoard(svg: string | null, parts: Part[], focus: string | null): Check {
  const notes: string[] = [];
  if (svg === null) return { ok: true, notes: ["Words only, no drawing"] };
  if (parts.length === 0) notes.push("The drawing has no tappable parts");
  if (focus && !parts.some((p) => p.id === focus)) notes.push(`The drawing does not show ${focus}`);
  return { ok: notes.length === 0, notes };
}
