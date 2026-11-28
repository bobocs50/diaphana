import { HelpCircle, Home, Minimize2, MousePointerClick } from "lucide-react";
import { Eyebrow, Glass, Mono } from "../kit";
import { childrenOf, type Board, type BoardKind, type BoardTree } from "./boards";
import { LEVEL_LABEL } from "./sample";
import styles from "./BoardMap.module.css";

const ICON: Record<BoardKind, typeof Home> = { home: Home, why: HelpCircle, simpler: Minimize2, part: MousePointerClick };

// A tree of every board the patient opened; tapping one goes back to it (docs/ARCHITECTURE.md 2.1).
export function BoardMap({ tree, onGo }: { tree: BoardTree; onGo: (boardId: string) => void }) {
  const roots = childrenOf(tree, null);
  return (
    <Glass as="nav" className={styles.map} aria-label="Board map">
      <Eyebrow>Board map · {tree.boards.length}</Eyebrow>
      <ul className={styles.tree}>{roots.map((b) => <Node key={b.boardId} board={b} tree={tree} onGo={onGo} />)}</ul>
    </Glass>
  );
}

function Node({ board, tree, onGo }: { board: Board; tree: BoardTree; onGo: (id: string) => void }) {
  const Icon = ICON[board.kind];
  const kids = childrenOf(tree, board.boardId);
  const here = board.boardId === tree.current;
  return (
    <li>
      <button type="button" className={styles.row} aria-current={here ? "true" : undefined} onClick={() => onGo(board.boardId)}>
        <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
        <span className={styles.question}>{board.question}</span>
        <Mono className={styles.level}>{LEVEL_LABEL[board.level]}</Mono>
      </button>
      {kids.length > 0 && <ul className={styles.tree}>{kids.map((k) => <Node key={k.boardId} board={k} tree={tree} onGo={onGo} />)}</ul>}
    </li>
  );
}
