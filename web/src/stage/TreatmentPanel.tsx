import { DataCard, SegmentBar } from "../kit";
import { GRAFTS, TREATMENTS, sourceLabel, type Choice, type Claim, type GraftId, type Played, type TreatmentId } from "./treatment";
import stage from "./Stage.module.css";
import styles from "./Treatment.module.css";

export type TreatmentPanelProps = {
  choice: Choice | null;
  /** The chosen treatment's steps; null while they load or when the server has none. */
  played: Played | null;
  loading: boolean;
  /** The step that is up. One past the last step is the page of what to weigh. */
  index: number;
  /** The steps are moving on by themselves. */
  playing: boolean;
  onChoose: (treatment: TreatmentId) => void;
  onGraft: (graft: GraftId) => void;
  onStep: (index: number) => void;
  onPlay: (playing: boolean) => void;
  onClose: () => void;
};

function Sources({ claims }: { claims: readonly Claim[] }) {
  // One link per page: two quotes from the same page are one source to the reader.
  const pages = claims.filter((c, i) => claims.findIndex((x) => x.url === c.url) === i);
  return (
    <p className={styles.sources}>
      <span>Source</span>
      {pages.map((c) => (
        <a key={c.url} href={c.url} target="_blank" rel="noreferrer noopener" title={`${c.title}: "${c.quote}"`}>{sourceLabel(c)}</a>
      ))}
    </p>
  );
}

// "What happens next" in the live visit (D-028 chapter 3): the doctor picks a treatment here or names it
// while talking, and the knee shows it step by step. Every sentence is one of the hand-written, sourced
// steps of docs/CONTRACTS.md "Treatment scripts"; this panel adds none of its own.
export function TreatmentPanel(p: TreatmentPanelProps) {
  if (!p.choice) {
    return (
      <DataCard>
        <p className={stage.cardLabel}>What happens next</p>
        <p className={stage.cardNote}>Pick a treatment to show it in the knee, or name it while you talk.</p>
        <div className={stage.cardActions}>
          {TREATMENTS.map((t) => (
            <button key={t.id} type="button" className={stage.outlined} onClick={() => p.onChoose(t.id)}>{t.label}</button>
          ))}
        </div>
      </DataCard>
    );
  }
  const steps = p.played?.steps ?? [], tradeoffs = p.played?.tradeoffs ?? [];
  const pages = steps.length + (tradeoffs.length ? 1 : 0);
  const step = steps[p.index], weighing = !!p.played && !step && tradeoffs.length > 0;
  const surgical = p.choice.treatment === "acl-reconstruction";
  return (
    <DataCard className={styles.panel} aria-live="polite">
      <p className={stage.cardLabel}>
        What happens next
        <button type="button" className={styles.close} onClick={p.onClose} aria-label="Close the treatment">Close</button>
      </p>
      <div className={stage.chips} role="group" aria-label="Treatment">
        {TREATMENTS.map((t) => (
          <button key={t.id} type="button" className={stage.chip} aria-pressed={p.choice?.treatment === t.id} onClick={() => p.onChoose(t.id)}>{t.label}</button>
        ))}
      </div>
      {surgical && (
        <div className={stage.chips} role="group" aria-label="Graft">
          {GRAFTS.map((g) => (
            <button key={g.id} type="button" className={stage.chip} aria-pressed={p.choice?.variant === g.id} onClick={() => p.onGraft(g.id)}>{g.label}</button>
          ))}
        </div>
      )}
      {surgical && !p.choice.variant && <p className={styles.hint}>No graft named yet. Pick one to show where it is taken from.</p>}
      {p.choice.heard && <p className={styles.heard}>Heard: “{p.choice.heard}”</p>}

      {p.loading && <p className={stage.cardNote}>Loading the steps…</p>}
      {!p.loading && !p.played && <p className={stage.cardNote}>The steps did not load. The treatment scripts come from the server.</p>}

      {p.played && (
        <>
          <div className={styles.progress}>
            <SegmentBar total={pages} filled={Math.min(pages, p.index + 1)} label="steps shown" />
            <span>{Math.min(pages, p.index + 1)} / {pages}</span>
          </div>
          {step && (
            <div key={step.id} className={styles.step}>
              <p className={styles.text}>{step.text}</p>
              <Sources claims={step.claims} />
              {step.varies && (
                <div className={styles.varies}>
                  <p>{step.varies.text}</p>
                  <Sources claims={step.varies.claims} />
                </div>
              )}
            </div>
          )}
          {weighing && (
            <div className={styles.step}>
              <p className={styles.weighTitle}>What to weigh</p>
              <ul className={styles.weigh}>
                {tradeoffs.map((t) => (
                  <li key={t.id}>
                    <p>{t.text}</p>
                    <Sources claims={t.claims} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className={styles.controls}>
            <button type="button" className={stage.outlined} disabled={p.index === 0} onClick={() => p.onStep(p.index - 1)}>Back</button>
            <button type="button" className={stage.outlined} aria-pressed={p.playing} onClick={() => p.onPlay(!p.playing)}>{p.playing ? "Pause" : p.index >= pages - 1 ? "Play again" : "Play"}</button>
            <button type="button" className={stage.outlined} disabled={p.index >= pages - 1} onClick={() => p.onStep(p.index + 1)}>Next</button>
          </div>
          <p className={stage.tagLine}>Illustration, movement exaggerated</p>
          {!p.played.reviewed && <p className={styles.unreviewed}>Not yet reviewed by a clinician</p>}
        </>
      )}
    </DataCard>
  );
}
