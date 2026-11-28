import { useLayoutEffect, useRef, useState } from "react";
import { DataCard, GlassList } from "../kit";
import { Enter } from "./Enter";
import type { Patient } from "./profile";
import { Ribbon } from "./Ribbon";
import { TopBar } from "./TopBar";
import { Transcript } from "./Transcript";
import type { Visit } from "./visit";
import styles from "./Stage.module.css";

export type LivePhaseProps = {
  patient: Patient;
  visit: Visit;
  /** Transcript line id -> the knee ids marked on the drawing while it was spoken. */
  tags: ReadonlyMap<number, string[]>;
  /** What the switches act on: the knee pack's groups while the knee is open, the body's systems otherwise. */
  shownIn: "knee" | "body";
  groups: { group: string; count: number; shown: boolean }[];
  onGroup: (group: string) => void;
  /** How far the open region is pulled apart, 0 to 1; undefined while there is no region to pull apart. */
  apart?: number;
  onApart: (amount: number) => void;
  seconds: number;
  /** 0-1 loudness of the doctor's voice, for the ribbon. */
  level: number;
  listening: boolean;
  micSupported: boolean;
  micError: string;
  playing: boolean;
  onListen: () => void;
  onStop: () => void;
  onSample: () => void;
  onPrev: () => void;
  onNext: () => void;
};

// The Live phase: the body in the middle; on the left what the doctor named and the switches for what is
// shown in the knee; on the right, quietly, the transcript and the controls to listen.
export function LivePhase(p: LivePhaseProps) {
  // The transcript column stands exactly as tall as the box on the left: same top edge, same bottom edge.
  const left = useRef<HTMLElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = left.current;
    if (!el) return;
    const measure = () => setHeight(el.getBoundingClientRect().height);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div className={styles.phase}>
      <TopBar patient={p.patient} label="live visit" back={{ label: "Back to drawing", onClick: p.onPrev }} primary={{ label: "Finish visit", onClick: p.onNext }} />
      <section ref={left} className={styles.left} data-keeps-clear aria-label="Findings and what is shown">
        <Enter from="left"><h2 className={styles.columnTitle}>Named in the visit</h2></Enter>
        {p.visit.findings.length === 0 && (
          <Enter from="left" order={1}><DataCard dashed><p className={styles.cardNote}>Nothing yet. It fills in as the doctor talks.</p></DataCard></Enter>
        )}
        {p.visit.findings.map((f) => (
          <Enter key={f.id} calm>
            <DataCard>
              <p className={styles.cardTitle}><span className={styles.dot} style={{ background: `var(--mark-${f.kind})` }} />{f.label}</p>
              <p className={styles.cardNote}>{f.note || (f.kind === "damaged" ? "The problem" : "Named in the visit")}</p>
            </DataCard>
          </Enter>
        ))}
        <Enter from="left" order={2}>
          <DataCard>
            <p className={styles.cardLabel}>Shown in the {p.shownIn}</p>
            <div className={styles.switches}>
              {p.groups.map((g) => (
                <button key={g.group} type="button" role="switch" aria-checked={g.shown} className={styles.switchRow} onClick={() => p.onGroup(g.group)}>
                  <span className={styles.switchName}>{g.group}</span>
                  <span className={styles.switchCount}>{g.count}</span>
                  <span className={styles.switch} aria-hidden="true" />
                </button>
              ))}
            </div>
          </DataCard>
        </Enter>
        {p.apart !== undefined && (
          <Enter from="left" order={3}>
            <GlassList title="Pull apart" counter={`${Math.round(p.apart * 100)} %`}>
              <label className={styles.range}>
                <input type="range" min={0} max={100} value={Math.round(p.apart * 100)} aria-label="Pull the knee apart" onChange={(e) => p.onApart(Number(e.target.value) / 100)} />
                <span aria-hidden="true"><i>Assembled</i><i>Every piece</i></span>
              </label>
            </GlassList>
          </Enter>
        )}
      </section>
      <section className={styles.liveRight} data-keeps-clear style={height ? { height } : undefined} aria-label="Transcript">
        <Transcript
          bubbles={p.visit.bubbles}
          tags={p.tags}
          hint={p.micError || (p.micSupported ? "Press Listen and talk, or play the sample visit." : "This browser has no speech-to-text. Play the sample visit.")}
          seconds={p.seconds}
          listening={p.listening}
          playing={p.playing}
          micSupported={p.micSupported}
          onListen={p.onListen}
          onStop={p.onStop}
          onSample={p.onSample}
        />
      </section>
      <div className={styles.liveBand}><Ribbon doctor={p.level} /></div>
    </div>
  );
}
