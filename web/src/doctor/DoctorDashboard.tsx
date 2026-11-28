// Live mode, the doctor's dashboard during the visit (docs/PRODUCT.md 4.1, D-009): the F13 board on
// the left, the particle heart mirroring every mark, and a side panel that ends in "Send to patient".
import { useCallback, useMemo, useReducer, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Circle, Eraser, MapPin, Send } from "lucide-react";
import { Button, Chip, DarkPanel, Eyebrow, Glass, Mono, Segmented } from "../kit";
import { ParticleBody, type PartTap } from "../body3d/ParticleBody";
import { drawDiagram, loadSample } from "./api";
import { Board, type Tool } from "./Board";
import { boardReducer, bodyMarks, initialBoard, partLabel, type BoardState } from "./boardState";
import { SAMPLE_CASES, type SampleCase } from "./samples";
import { SendToPatient } from "./SendToPatient";
import type { Level, LiveUpdate, MarkKind, Part, Point } from "./types";
import styles from "./DoctorDashboard.module.css";

// The live transcript task (D-010) mounts its panel here and pushes what it heard through applyLive.
export type TranscriptSlotApi = {
  applyLive: (update: LiveUpdate) => void;
  draw: (request: string) => void;
  diagnosis: string;
  level: Level;
  drawing: boolean;
};

export type DoctorDashboardProps = { transcriptSlot?: (api: TranscriptSlotApi) => ReactNode };

const TOOLS: { id: Tool; label: string; icon?: ReactNode; swatch?: string }[] = [
  { id: "damaged", label: "Red", swatch: "var(--mark-damaged)" },
  { id: "important", label: "Yellow", swatch: "var(--mark-important)" },
  { id: "circle", label: "Circle", icon: <Circle size={14} strokeWidth={1.8} /> },
  { id: "pin", label: "Pin", icon: <MapPin size={14} strokeWidth={1.8} /> },
];

const LEVELS: { id: Level; label: string }[] = [
  { id: "kid", label: "Kid" },
  { id: "adult", label: "Adult" },
  { id: "senior", label: "Senior" },
];

const KIND_LABEL: Record<MarkKind, string> = { damaged: "Problem", important: "Watch" };

export function DoctorDashboard({ transcriptSlot }: DoctorDashboardProps) {
  const [state, dispatch] = useReducer(boardReducer, initialBoard);
  const [tool, setTool] = useState<Tool>("damaged");
  const [sample, setSample] = useState<SampleCase | null>(null);
  const [unmatched, setUnmatched] = useState<string[]>([]);

  const showSample = useCallback(async (c: SampleCase, error: string | null = null) => {
    const text = await loadSample(c.drawing);
    if (text) dispatch({ type: "drawDone", svgText: text, source: "sample", seconds: null, suggested: c.suggested, error });
    else dispatch({ type: "drawFail", error: error ?? "The sample drawing did not load." });
  }, []);

  const pickSample = (c: SampleCase) => {
    setSample(c);
    dispatch({ type: "field", diagnosis: c.diagnosis, request: c.request });
    void showSample(c);
  };

  const draw = useCallback(
    async (request: string) => {
      const ask = request.trim();
      if (!ask) return;
      dispatch({ type: "field", request: ask });
      dispatch({ type: "drawStart" });
      const r = await drawDiagram(ask);
      if (r.ok && r.body.svg) {
        dispatch({ type: "drawDone", svgText: r.body.svg, source: "f13", seconds: r.body.seconds });
        return;
      }
      const why = r.ok ? "F13 sent an empty drawing." : r.message;
      // On stage a failed live call falls back to the bundled sample rather than an empty board (AGENTS.md "demo beats polish").
      if (sample) void showSample(sample, `${why} Showing the sample drawing instead.`);
      else dispatch({ type: "drawFail", error: why });
    },
    [sample, showSample],
  );

  const applyLive = useCallback((update: LiveUpdate) => dispatch({ type: "live", update }), []);
  const onParts = useCallback((parts: Part[]) => dispatch({ type: "parts", parts }), []);

  const marks = useMemo(() => bodyMarks(state), [state]);
  const markList = Object.values(state.marks);

  function onBodyTap(tap: PartTap | null) {
    if (!tap) return;
    if (state.sent || (tool !== "damaged" && tool !== "important")) dispatch({ type: "select", partId: tap.part });
    else dispatch({ type: "tap", partId: tap.part, kind: tool });
  }

  const submitDraw = (e: FormEvent) => {
    e.preventDefault();
    void draw(state.request);
  };

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <div className={styles.titleBlock}>
          <Eyebrow>Live visit · doctor</Eyebrow>
          <input
            className={styles.diagnosis}
            value={state.diagnosis}
            onChange={(e) => dispatch({ type: "field", diagnosis: e.target.value })}
            placeholder="Diagnosis in your words"
            aria-label="Diagnosis"
          />
        </div>
        <div className={styles.samples} aria-label="Sample cases">
          <Eyebrow>Sample cases</Eyebrow>
          <div className={styles.chipRow}>
            {SAMPLE_CASES.map((c) => (
              <Chip key={c.id} live={sample?.id === c.id} onClick={() => pickSample(c)}>
                {c.diagnosis}
              </Chip>
            ))}
          </div>
        </div>
      </header>

      <section className={styles.boardCol}>
        <Glass className={styles.boardCard}>
          <div className={styles.toolbar} role="toolbar" aria-label="Marking tools">
            {TOOLS.map((t) => (
              <Chip key={t.id} live={tool === t.id} onClick={() => setTool(t.id)} disabled={state.sent}>
                {t.swatch ? <span className={styles.swatch} style={{ background: t.swatch }} /> : t.icon}
                {t.label}
              </Chip>
            ))}
            <Chip onClick={() => dispatch({ type: "clear" })} disabled={state.sent} aria-label="Clear all marks">
              <Eraser size={14} strokeWidth={1.8} />
              Clear
            </Chip>
          </div>
          <div className={styles.boardArea}>
            <Board
              svgText={state.svgText}
              tool={tool}
              marks={state.marks}
              rings={state.rings}
              pins={state.pins}
              selected={state.selected}
              suggested={state.suggested}
              locked={state.sent}
              onParts={onParts}
              onTap={(partId, kind) => dispatch({ type: "tap", partId, kind })}
              onSelect={(partId) => dispatch({ type: "select", partId })}
              onRing={(points: Point[], partIds: string[]) => dispatch({ type: "ring", points, partIds })}
              onPin={(x, y, partId) => dispatch({ type: "pin", x, y, partId })}
            />
            {state.drawing && <div className={styles.drawing}>F13 is drawing…</div>}
          </div>
          <form className={styles.drawRow} onSubmit={submitDraw}>
            <input
              value={state.request}
              onChange={(e) => dispatch({ type: "field", request: e.target.value })}
              placeholder="What F13 should draw, e.g. the human heart, labelled"
              aria-label="F13 request"
            />
            <Button type="submit" variant="quiet" disabled={state.drawing || !state.request.trim()}>
              {state.drawing ? "Drawing" : "Draw with F13"}
            </Button>
          </form>
          <SourceLine state={state} />
        </Glass>
      </section>

      <section className={styles.stage} aria-label="3D heart">
        <ParticleBody marked={marks} onPartTap={onBodyTap} onUnmatched={setUnmatched} />
        {unmatched.length > 0 && (
          <p className={styles.unmatched}>
            Not in the 3D heart: {unmatched.map((n) => partLabel(state, n)).join(", ")}
          </p>
        )}
      </section>

      <aside className={styles.side}>
        <DarkPanel className={styles.sideBlock}>
          {transcriptSlot ? (
            transcriptSlot({ applyLive, draw, diagnosis: state.diagnosis, level: state.level, drawing: state.drawing })
          ) : (
            <LiveFallback onApply={applyLive} />
          )}
        </DarkPanel>

        <DarkPanel className={styles.sideBlock}>
          <Eyebrow className={styles.darkEyebrow}>Marked</Eyebrow>
          {markList.length === 0 && state.rings.length === 0 && (
            <p className={styles.dim}>Tap a part red or yellow, circle an area or drop a pin.</p>
          )}
          <ul className={styles.markList}>
            {markList.map((m) => (
              <li key={m.partId} className={state.selected === m.partId ? styles.markSelected : undefined}>
                <div className={styles.markHead}>
                  <span className={styles.dot} data-kind={m.kind} />
                  <button type="button" className={styles.markName} onClick={() => dispatch({ type: "select", partId: m.partId })}>
                    {partLabel(state, m.partId)}
                  </button>
                  {m.source === "live" && <Mono className={styles.tag}>heard</Mono>}
                  <button
                    type="button"
                    className={styles.kindToggle}
                    disabled={state.sent}
                    onClick={() => dispatch({ type: "setKind", partId: m.partId, kind: m.kind === "damaged" ? "important" : "damaged" })}
                  >
                    {KIND_LABEL[m.kind]}
                  </button>
                  <button type="button" className={styles.remove} disabled={state.sent} aria-label="Remove mark" onClick={() => dispatch({ type: "unmark", partId: m.partId })}>
                    ×
                  </button>
                </div>
                <input
                  className={styles.note}
                  value={m.note}
                  disabled={state.sent}
                  placeholder="Pin a word, e.g. partly torn"
                  onChange={(e) => dispatch({ type: "note", partId: m.partId, note: e.target.value })}
                />
              </li>
            ))}
            {state.rings.map((r, i) => (
              <li key={r.id}>
                <div className={styles.markHead}>
                  <span className={styles.dot} data-kind="info" />
                  <span className={styles.markName}>
                    Circle {i + 1}
                    {r.partIds.length > 0 ? `: ${r.partIds.map((id) => partLabel(state, id)).join(", ")}` : ""}
                  </span>
                  <button type="button" className={styles.remove} disabled={state.sent} aria-label="Remove circle" onClick={() => dispatch({ type: "removeRing", id: r.id })}>
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {state.pins.length > 0 && (
            <>
              <Eyebrow className={styles.darkEyebrow}>Pins</Eyebrow>
              <ul className={styles.markList}>
                {state.pins.map((p, i) => (
                  <li key={p.id}>
                    <div className={styles.markHead}>
                      <Mono className={styles.pinNo}>{i + 1}</Mono>
                      <input
                        className={styles.note}
                        value={p.text}
                        autoFocus={!p.text && i === state.pins.length - 1}
                        disabled={state.sent}
                        placeholder={p.partId ? `Word for ${partLabel(state, p.partId)}` : "Word for this spot"}
                        onChange={(e) => dispatch({ type: "pinText", id: p.id, text: e.target.value })}
                      />
                      <button type="button" className={styles.remove} disabled={state.sent} aria-label="Remove pin" onClick={() => dispatch({ type: "removePin", id: p.id })}>
                        ×
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </DarkPanel>

        {state.facts.length > 0 && (
          <DarkPanel className={styles.sideBlock}>
            <Eyebrow className={styles.darkEyebrow}>In plain words</Eyebrow>
            {state.facts.map((f, i) => (
              <div key={i} className={styles.fact}>
                <p className={styles.factHead}>{f.head}</p>
                <p className={styles.dim}>{f.body}</p>
              </div>
            ))}
            {/* R3: whatever the transcript step writes is shown as explanation, never as advice. */}
            <p className={styles.disclaimer}>Explanation only, not medical advice. Your doctor's diagnosis stands.</p>
          </DarkPanel>
        )}

        <DarkPanel className={styles.sideBlock}>
          <Eyebrow className={styles.darkEyebrow}>
            <Send size={11} strokeWidth={2} /> Send to patient
          </Eyebrow>
          <Segmented label="Reading level" options={LEVELS} value={state.level} onChange={(level) => dispatch({ type: "field", level })} />
          <SendToPatient
            diagnosis={state.diagnosis}
            level={state.level}
            marked={[...new Set([...markList.map((m) => m.partId), ...state.rings.flatMap((r) => r.partIds)])]}
            svgText={state.svgText}
            sent={state.sent}
            onSent={() => dispatch({ type: "sent" })}
          />
        </DarkPanel>
      </aside>
    </main>
  );
}

function SourceLine({ state }: { state: BoardState }) {
  return (
    <div className={styles.source}>
      {state.source === "f13" && <Mono>Drawn live by F13{state.seconds != null ? ` · ${state.seconds} s` : ""}</Mono>}
      {state.source === "sample" && <Mono>Sample drawing · bundled F13 output</Mono>}
      {state.parts.length > 0 && <Mono>{state.parts.length} named parts</Mono>}
      {state.error && <span className={styles.error}>{state.error}</span>}
    </div>
  );
}

// Until the transcript panel lands, a /api/live/prompt answer can be pasted to drive the same path.
function LiveFallback({ onApply }: { onApply: (u: LiveUpdate) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const apply = (e: FormEvent) => {
    e.preventDefault();
    try {
      const u = JSON.parse(text) as LiveUpdate;
      if (!u || typeof u !== "object") throw new Error("not an object");
      onApply(u);
      setError(null);
      setText("");
    } catch {
      setError("That is not a live/prompt answer in JSON.");
    }
  };
  return (
    <>
      <Eyebrow className={styles.darkEyebrow}>Live transcript</Eyebrow>
      <p className={styles.dim}>The transcript panel plugs in here. Until then, paste a /api/live/prompt answer.</p>
      <form onSubmit={apply} className={styles.liveForm}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder='{"marks":[{"partId":"left-atrium","kind":"damaged"}]}' aria-label="Live prompt answer" />
        {error && <p className={styles.error}>{error}</p>}
        <Button type="submit" variant="quiet" disabled={!text.trim()}>
          Apply
        </Button>
      </form>
    </>
  );
}
