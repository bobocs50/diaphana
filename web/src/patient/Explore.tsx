import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button, Chip, Eyebrow, FadeUp, Glass, Mono } from "../kit";
import { logEvent } from "./api";
import { AgeSlider } from "./AgeSlider";
import { BoardMap } from "./BoardMap";
import { BoardView } from "./BoardView";
import { addBoard, currentBoard, goTo, startTree, type Board, type BoardTree } from "./boards";
import { boardText, homeBoard, partBoard, simplerBoard, whyBoard, type Case } from "./build";
import { PatientBody, type BodyMark } from "./PatientBody";
import { LEVEL_LABEL, partInfo, plainName, SIMPLER, type Level } from "./sample";
import type { Part } from "./svg";
import styles from "./Explore.module.css";

export type ExploreProps = {
  visitId: string;
  greeting: string;
  isSample: boolean;
  initialLevel: Level;
  case: Case;
};

// The patient's home board and everything they open from it (docs/PRODUCT.md 4.2, docs/DESIGN.md 9).
export function Explore({ visitId, greeting, isSample, initialLevel, case: c }: ExploreProps) {
  const [tree, setTree] = useState<BoardTree | null>(null);
  const [level, setLevel] = useState<Level>(initialLevel);
  const [selected, setSelected] = useState<Part | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showNext, setShowNext] = useState(false);
  const opened = useRef(false);

  useEffect(() => {
    let live = true;
    homeBoard(c, initialLevel).then((b) => live && setTree(startTree(b)));
    if (!opened.current) {
      opened.current = true;
      logEvent(visitId, "open");
    }
    return () => {
      live = false;
    };
  }, [c, initialLevel, visitId]);

  const board = tree ? currentBoard(tree) : null;
  const text = board ? boardText(board, c, level) : null;
  const next = c.sample?.text[level].next ?? null;

  const bodyMarks = useMemo<BodyMark[]>(() => {
    const marks: BodyMark[] = c.marked.map((part) => ({ part, kind: "damaged" }));
    if (selected && !c.marked.includes(selected.id)) marks.push({ part: selected.id, kind: "info" });
    return marks;
  }, [c.marked, selected]);

  const open = useCallback(
    async (label: string, build: (b: Board) => Promise<Board> | Board) => {
      if (!tree || busy) return;
      const from = currentBoard(tree);
      setBusy(label);
      try {
        const nb = await build(from);
        setTree((t) => (t ? addBoard(t, nb) : t));
        setLevel(nb.level);
        setSelected(nb.focus ? (nb.parts.find((p) => p.id === nb.focus) ?? selected) : null);
        setShowNext(false);
      } finally {
        setBusy(null);
      }
    },
    [tree, busy, selected],
  );

  const askWhy = () => {
    logEvent(visitId, "why", c.diagnosis);
    void open("Drawing why this happens", (b) => whyBoard(c, b, level));
  };

  const askSimpler = () => {
    const to = SIMPLER[level];
    if (!to) return;
    logEvent(visitId, "simpler", to);
    void open("Making it simpler", (b) => simplerBoard(b, to));
  };

  const askNext = () => {
    logEvent(visitId, "next");
    setShowNext((v) => !v);
  };

  const tapPart = (part: Part) => {
    logEvent(visitId, "tap", part.id);
    setSelected((s) => (s?.id === part.id ? null : part));
  };

  const showPart = (part: Part) => void open(`Drawing the ${plainName(part.id, level, part.label).toLowerCase()}`, (b) => partBoard(c, b, part, level));

  const goBack = (boardId: string) => {
    if (!tree || boardId === tree.current) return;
    const target = tree.boards.find((b) => b.boardId === boardId);
    logEvent(visitId, "back", target?.question ?? boardId);
    setTree(goTo(tree, boardId));
    if (target) setLevel(target.level);
    setSelected(null);
    setShowNext(false);
  };

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <Eyebrow>{greeting}</Eyebrow>
        {isSample && <span className={styles.sampleTag}>Sample visit · sample texts</span>}
      </header>

      <section className={styles.hero}>
        <div className={styles.words}>
          <Eyebrow>{c.diagnosis}</Eyebrow>
          {text ? (
            <FadeUp key={`${board?.boardId}-${level}`}>
              <h1 className={styles.head} data-level={level}>{text.head}</h1>
              {text.body && <p className={styles.body} data-level={level}>{text.body}</p>}
            </FadeUp>
          ) : (
            <h1 className={styles.head}>{tree ? "Your doctor's drawing" : "Opening your board…"}</h1>
          )}
          {showNext && next && (
            <FadeUp>
              <Glass className={styles.answer}>
                <Eyebrow>What happens next</Eyebrow>
                <p>{next}</p>
              </Glass>
            </FadeUp>
          )}
          {c.sample && (
            <a className={styles.source} href={c.sample.source.url} target="_blank" rel="noreferrer noopener">
              {c.sample.source.title} <ExternalLink size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          )}
          <p className={styles.disclaimer}>Not medical advice. Ask your doctor about anything that is unclear.</p>
        </div>

        <div className={styles.body3d}>
          <PatientBody marks={bodyMarks} onTap={(p) => p && tapPart(p)} />
        </div>

        <div className={styles.chips} role="group" aria-label="Ask a question">
          <Chip live={board?.kind === "why"} disabled={!tree || !!busy} onClick={askWhy}>Why did this happen?</Chip>
          <Chip live={board?.kind === "simpler"} disabled={!tree || !!busy || !SIMPLER[level]} onClick={askSimpler}>Simpler please</Chip>
          {next && <Chip live={showNext} disabled={!tree} onClick={askNext}>What happens next?</Chip>}
          {busy && (
            <p className={styles.busy} role="status">
              <span className={styles.orb} aria-hidden="true" />
              {busy}…
            </p>
          )}
        </div>
      </section>

      <section className={styles.work}>
        <Glass className={styles.boardCard}>
          <div className={styles.boardHead}>
            <div>
              <Eyebrow>{board?.question ?? "Board"}</Eyebrow>
              {board && <SourceLine board={board} />}
            </div>
            <AgeSlider value={level} onChange={(l) => { setLevel(l); setShowNext(false); }} />
          </div>
          {board?.svg ? (
            <BoardView
              svg={board.svg}
              parts={board.parts}
              level={level}
              marked={c.marked}
              selected={selected?.id ?? null}
              trimForKid={board.about === "home"}
              onTap={(id) => tapPart(board.parts.find((p) => p.id === id) ?? { id, label: id })}
            />
          ) : (
            <p className={styles.note}>{tree ? "This board has words only." : "Loading the drawing…"}</p>
          )}
          {selected && (
            <FadeUp key={selected.id}>
              <div className={styles.partCard}>
                <div>
                  <b>{plainName(selected.id, level, selected.label)}</b>
                  {partInfo(selected.id, level) && <p>{partInfo(selected.id, level)}</p>}
                  {c.marked.includes(selected.id) && <p className={styles.markedNote}>Your doctor marked this part.</p>}
                </div>
                <Button variant="quiet" disabled={!!busy} onClick={() => showPart(selected)}>Show me this part</Button>
              </div>
            </FadeUp>
          )}
        </Glass>
        {tree && <BoardMap tree={tree} onGo={goBack} />}
      </section>
    </main>
  );
}

function SourceLine({ board }: { board: Board }) {
  const src = board.source.kind === "f13" ? `F13 live · ${board.source.seconds} s` : board.source.kind === "sample" ? "Sample F13 drawing" : "Words only";
  return (
    <p className={styles.sourceLine}>
      <Mono>{src}</Mono>
      <Mono className={board.check.ok ? styles.pass : styles.withheld}>{board.check.ok ? "checked" : board.check.notes.join(" · ")}</Mono>
      <Mono>{LEVEL_LABEL[board.level]}</Mono>
    </p>
  );
}
