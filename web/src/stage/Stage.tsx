import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Glass } from "../kit";
import { ATLAS, kneeGroups, regionFor } from "../body3d/atlas";
import { StageBody, type Anchor, type MarkKind, type Part, type Picked } from "../body3d/StageBody";
import { useSpeech } from "../live/useSpeech";
import { answerFor, routeFindings } from "./api";
import { LivePhase, type MarkTool } from "./LivePhase";
import { INITIAL, reduce, regionOpen } from "./machine";
import { ProfilePhase } from "./ProfilePhase";
import { ReportPhase } from "./ReportPhase";
import { SAMPLE_PATIENT, SAMPLE_SCRIPT } from "./sample";
import { useMicLevel } from "./useMicLevel";
import { VisitMenu } from "./VisitMenu";
import { EMPTY_VISIT, findingsOf, sampleAnswer, transcriptOf, withManual, type ManualMark, type Visit } from "./visit";
import styles from "./Stage.module.css";

/** The sample visit plays a little faster than it was spoken, so a demo does not wait. */
const SAMPLE_PACE = 0.55;
const GROUPS = kneeGroups();
/** What stays on screen around a marked structure: the bones, as the context a finding is read in. */
const CONTEXT_GROUP = "bone";
/** The one system of the whole body shown on the overview, by the body pack's own group name. */
const OVERVIEW_SYSTEM = "skeletal";
/** The whole body's systems, by the pack's own group names, with how many structures each has. */
const SYSTEMS = [...new Set(ATLAS.body.map((p) => p.group))].map((group) => ({ group, parts: ATLAS.body.filter((p) => p.group === group) }));

// The whole product is this one stage (docs/FRONTEND.md 2): the field and the body stay, the phase changes
// what stands around them. No routes, no links.
export function Stage() {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const [visit, setVisit] = useState<Visit>(EMPTY_VISIT);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoomedOut, setZoomedOut] = useState(false);
  // null: the stage decides what to hide; a list: the user has taken over with the show and hide buttons.
  const [chosenHidden, setChosenHidden] = useState<string[] | null>(null);
  const [manual, setManual] = useState<Record<string, ManualMark>>({});
  const [tool, setTool] = useState<MarkTool>(null);
  const [picked, setPicked] = useState<Part | null>(null);
  const [hover, setHover] = useState<Part | null>(null);
  const [alone, setAlone] = useState(false);
  const [look, setLook] = useState<Picked | null>(null);
  const [asking, setAsking] = useState(false);
  const [date] = useState(() => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  const patient = SAMPLE_PATIENT;
  const speech = useSpeech("en-US");
  const level = useMicLevel(speech.listening);
  const { phase } = state;
  const running = speech.listening || playing;

  // The visit clock runs while someone is talking; every sentence is stamped with it.
  const clockRef = useRef(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      clockRef.current += 0.25;
      setSeconds(clockRef.current);
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);

  const say = useCallback((text: string, at?: number) => {
    setVisit((v) => ({ ...v, bubbles: [...v.bubbles, { id: v.bubbles.length, at: at ?? clockRef.current, text }] }));
  }, []);

  // Finished phrases from the microphone become transcript sentences.
  const heard = useRef(0);
  useEffect(() => {
    for (; heard.current < speech.segments.length; heard.current++) say(speech.segments[heard.current]);
  }, [speech.segments, say]);

  // The sample visit: the script's sentences, one after another (docs/FRONTEND.md "Stage demo" fallback).
  const timers = useRef<number[]>([]);
  const stopSample = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setPlaying(false);
  }, []);
  const playSample = () => {
    stopSample();
    clockRef.current = 0;
    setSeconds(0);
    setVisit(EMPTY_VISIT);
    setNotes({});
    setManual({});
    setPlaying(true);
    const end = SAMPLE_SCRIPT[SAMPLE_SCRIPT.length - 1].at + 3;
    timers.current = [
      ...SAMPLE_SCRIPT.map((line) => window.setTimeout(() => say(line.text, line.at), line.at * 1000 * SAMPLE_PACE)),
      window.setTimeout(() => setPlaying(false), end * 1000 * SAMPLE_PACE),
    ];
  };
  useEffect(() => stopSample, [stopSample]);

  // What the doctor has said so far is read by the plain rules at once; the transcript route, when it is
  // there, adds the doctor's short note per structure and the plain-word facts.
  const transcript = transcriptOf(visit.bubbles);
  const findings = useMemo(() => withManual(findingsOf(transcript, notes), manual), [transcript, notes, manual]);
  useEffect(() => {
    if (!transcript || phase !== "live") return;
    const ctrl = new AbortController();
    const id = window.setTimeout(() => {
      void routeFindings(transcript, ctrl.signal).then((r) => {
        if (!r || ctrl.signal.aborted) return;
        setNotes(r.notes);
        setVisit((v) => ({ ...v, facts: r.facts }));
      });
    }, 600);
    return () => {
      window.clearTimeout(id);
      ctrl.abort();
    };
  }, [transcript, phase]);
  const shownVisit = useMemo<Visit>(() => ({ ...visit, findings }), [visit, findings]);

  // The live visit opens the case's region at once; what the doctor names is then marked inside it.
  const region = regionOpen(phase, zoomedOut) ? regionFor(patient.side, patient.region) : null;
  const marks = useMemo(() => Object.fromEntries(findings.map((f) => [f.id, f.kind] as [string, MarkKind])), [findings]);
  const anchors: Anchor[] = region
    ? findings.map((f) => ({
        key: f.id, pack: "knee", id: f.id,
        content: (
          <div className={styles.markerLabel} data-kind={f.kind}>
            <strong>{f.label}</strong>
            <span>{f.note || (f.kind === "damaged" ? "The problem" : "Named in the visit")}</span>
            <i className={styles.leader} aria-hidden="true" />
          </div>
        ),
      }))
    : [];
  // With something marked, only the marked structures and the bones around them stay: the rest would bury
  // them. With a marking tool in hand everything is back, so there is something to tap.
  // Of the whole body, the overview shows the skeleton inside the particle silhouette and nothing else:
  // calm, and the other systems are one tap away in the report.
  const autoHidden = useMemo(() => [
    ...SYSTEMS.map((g) => g.group).filter((g) => g !== OVERVIEW_SYSTEM),
    ...(region && findings.length > 0 && !tool ? GROUPS.map((g) => g.group).filter((g) => g !== CONTEXT_GROUP) : []),
  ], [region, findings.length, tool]);
  const hiddenGroups = chosenHidden ?? autoHidden;
  const groups = useMemo(() => (region ? GROUPS : SYSTEMS).map((g) => ({ group: g.group, count: g.parts.length, shown: !hiddenGroups.includes(g.group) })), [hiddenGroups, region]);
  const toggleGroup = (group: string) => setChosenHidden(hiddenGroups.includes(group) ? hiddenGroups.filter((g) => g !== group) : [...hiddenGroups, group]);
  // The camera frames what was marked last, unless the user has asked to look at something else.
  const lastMarked = findings.length ? findings[findings.length - 1].id : null;
  const autoLook: Picked | null = region && lastMarked && !tool ? { pack: "knee", id: lastMarked } : null;

  const ask = (question: string) => {
    setAsking(true);
    void answerFor(question, transcript).then((live) => {
      const fallback = sampleAnswer(question, shownVisit);
      const asked = live ? { ...fallback, ...live, sample: false } : fallback;
      setVisit((v) => ({ ...v, asked: [...v.asked, asked] }));
      // The camera goes to what the question is about, when the knee is open and names it.
      if (asked.lookAt[0]) {
        setZoomedOut(false);
        setLook({ pack: "knee", id: asked.lookAt[0] });
      }
      setAsking(false);
    });
  };

  const leave = () => {
    speech.stop();
    stopSample();
    setLook(null);
    setPicked(null);
    setAlone(false);
    setTool(null);
  };
  const close = () => {
    leave();
    setVisit(EMPTY_VISIT);
    setNotes({});
    setZoomedOut(false);
    setChosenHidden(null);
    setManual({});
    clockRef.current = 0;
    setSeconds(0);
    dispatch({ type: "close" });
  };
  const step = (type: "next" | "prev") => {
    leave();
    dispatch({ type });
  };
  const named = picked ?? hover;

  return (
    <main className={styles.stage} data-phase={phase}>
      <div className={styles.field} aria-hidden="true">
        <span className={styles.blobLight} />
        <span className={styles.blobDeep} />
        <span className={styles.blobTop} />
      </div>
      <StageBody
        className={styles.body}
        formed
        region={region}
        marks={marks}
        hiddenGroups={hiddenGroups}
        only={alone && picked?.pack === "knee" ? [picked.id] : null}
        look={look ?? autoLook}
        shift={phase === "menu" ? -0.16 : phase === "report" ? -0.1 : 0}
        anchors={anchors}
        onPick={(p) => {
          // With a marking tool in hand a tap marks; the same tool on a marked structure takes the mark away.
          if (tool && p?.pack === "knee") {
            const now = findings.find((f) => f.id === p.id)?.kind;
            return setManual((m) => ({ ...m, [p.id]: now === tool ? "none" : tool }));
          }
          setPicked(p);
          setAlone(false);
        }}
        onHover={setHover}
      />
      <AnimatePresence mode="wait">
        {phase === "menu" && (
          <VisitMenu
            key="menu"
            patient={patient}
            focused={state.menuRow}
            onFocus={(row) => dispatch({ type: "menu.focus", row })}
            onTake={(row) => dispatch({ type: "menu.take", row })}
          />
        )}
        {phase === "profile" && <ProfilePhase key="profile" patient={patient} onPrev={() => step("prev")} onNext={() => step("next")} />}
        {phase === "live" && (
          <LivePhase
            key="live"
            patient={patient}
            visit={shownVisit}
            groups={groups}
            onGroup={toggleGroup}
            tool={tool}
            onTool={(t) => {
              setTool(t);
              setChosenHidden(null);
              setPicked(null);
            }}
            onClearMarks={() => setManual(Object.fromEntries(findings.map((f) => [f.id, "none" as ManualMark])))}
            seconds={seconds}
            level={playing ? 0.55 : level}
            listening={speech.listening}
            micSupported={speech.supported}
            micError={speech.error}
            playing={playing}
            onListen={speech.start}
            onStop={() => {
              speech.stop();
              stopSample();
            }}
            onSample={playSample}
            onPrev={() => step("prev")}
            onNext={() => step("next")}
          />
        )}
        {phase === "report" && (
          <ReportPhase
            key="report"
            patient={patient}
            visit={shownVisit}
            date={date}
            groups={groups}
            onGroup={toggleGroup}
            zoomedOut={zoomedOut}
            busy={asking}
            onAsk={ask}
            onZoom={(out) => {
              setLook(null);
              setAlone(false);
              setZoomedOut(out);
            }}
            onPrev={() => step("prev")}
            onClose={close}
          />
        )}
      </AnimatePresence>
      {named && phase !== "menu" && (
        <Glass className={styles.picked} role="status">
          <span className={styles.pickedSystem}>{named.group}</span>
          <strong>{named.label}</strong>
          {picked && (
            <span className={styles.cardActions}>
              <button type="button" className={styles.outlined} onClick={() => setLook({ pack: picked.pack, id: picked.id })}>Zoom to</button>
              {picked.pack === "knee" && <button type="button" className={styles.outlined} aria-pressed={alone} onClick={() => setAlone((v) => !v)}>Isolate</button>}
              <button type="button" className={styles.outlined} onClick={() => { setPicked(null); setAlone(false); }}>Clear</button>
            </span>
          )}
        </Glass>
      )}
    </main>
  );
}
