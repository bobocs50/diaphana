import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { AnimatePresence } from "motion/react";
import { Glass } from "../kit";
import { ATLAS, KNEE_IDS, SYSTEM_LOOK, kneeGroups, regionFor } from "../body3d/atlas";
import { StageBody, type Anchor, type MarkKind, type Part, type Picked } from "../body3d/StageBody";
import { useSpeech } from "../live/useSpeech";
import { useMicLevel } from "./useMicLevel";
import { answerFor, routeFindings, type RouteFindings } from "./api";
import { HomeLight } from "./HomeLight";
import { LivePhase } from "./LivePhase";
import { loadMriCase, preReadMri, readMri, type MriCase, type MriPreRead, type MriRead } from "./mri";
import { INITIAL, reduce, regionOpen } from "./machine";
import { MarkPhase } from "./MarkPhase";
import { ProfilePhase } from "./ProfilePhase";
import { ReportPhase } from "./ReportPhase";
import { SAMPLES } from "./sample";
import { SlidePointer } from "./SlidePointer";
import { segmentsOf } from "./slides";
import { useSummary } from "./useSummary";
import { EMPTY_SKETCH, linkMarks, sketchReduce, withSketch, type Sketch, type SketchAction } from "./sketch";
import { VisitMenu } from "./VisitMenu";
import { EMPTY_VISIT, findingsOf, mergeFindings, sampleAnswer, samplePlan, transcriptOf, type Finding, type Visit } from "./visit";
import home from "./Home.module.css";
import styles from "./Stage.module.css";
// The F13 knee drawing the team drew on 28 Nov, read from samples/ so there is one copy (vite.config.ts allows '..').
import kneeDrawing from "../../../samples/knee-labelled.svg?raw";

/** The sample visit plays a little faster than it was spoken, so a demo does not wait. */
const SAMPLE_PACE = 0.55;
const GROUPS = kneeGroups();
/** The whole body's systems, by the pack's own group names, with how many structures each has. */
const SYSTEMS = [...new Set(ATLAS.body.map((p) => p.group))].map((group) => ({ group, parts: ATLAS.body.filter((p) => p.group === group) }));

// The whole product is this one stage (docs/FRONTEND.md 2): the field and the body stay, the phase changes
// what stands around them. No routes, no links.
export function Stage() {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const [visit, setVisit] = useState<Visit>(EMPTY_VISIT);
  const [route, setRoute] = useState<RouteFindings | null>(null);
  // One id per stage session, so the server can ground answers in what it was told about this visit.
  const [visitId] = useState(() => `stage-${crypto.randomUUID()}`);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoomedOut, setZoomedOut] = useState(false);
  // The groups the user has switched off. Only the switches change this: a finding never does.
  const [hiddenGroups, setHiddenGroups] = useState<string[]>(SYSTEM_LOOK.hidden);
  const [picked, setPicked] = useState<Part | null>(null);
  const [hover, setHover] = useState<Part | null>(null);
  const [look, setLook] = useState<Picked | null>(null);
  const [asking, setAsking] = useState(false);
  // Where the report's board is: the structures its slide is about, or its last step, Explore.
  const [board, setBoard] = useState<{ parts: string[]; explore: boolean }>({ parts: [], explore: false });
  // The home screen plays its opening once; after a visit it is simply there again.
  const [returned, setReturned] = useState(false);
  const [mri, setMri] = useState<MriCase | null>(null);
  const [mriRead, setMriRead] = useState<MriRead | null>(null);
  const [preRead, setPreRead] = useState<MriPreRead | null>(null);
  const [sampleAt, setSampleAt] = useState(0);
  // The doctor's marks on the knee drawing, every state kept so Undo can step back.
  const [sketches, setSketches] = useState<Sketch[]>([]);
  const sketch = sketches[sketches.length - 1] ?? EMPTY_SKETCH;
  const draw = (action: SketchAction) => setSketches((h) => sketchReduce(h, action));
  const [date] = useState(() => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  const { patient, script } = SAMPLES[sampleAt];
  // The knee has a detailed pack, a drawing to mark and word rules of its own; any other region is shown on the whole body.
  const onKnee = patient.region === "knee";
  const switchPatient = () => {
    setMri(null);
    setMriRead(null);
    setPreRead(null);
    setSampleAt((i) => (i + 1) % SAMPLES.length);
  };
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

  // A pinch on a trackpad arrives as ctrl + wheel. Over the body it zooms the camera; anywhere else it
  // would zoom the whole page and push the stage off its edges, so the page itself never zooms.
  useEffect(() => {
    const keep = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    window.addEventListener("wheel", keep, { passive: false });
    return () => window.removeEventListener("wheel", keep);
  }, []);

  // The sample visit: the script's sentences, one after another, once (docs/FRONTEND.md "Stage demo" fallback).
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
    setRoute(null);
    setPlaying(true);
    const plan = samplePlan(script, SAMPLE_PACE);
    timers.current = [
      ...plan.lines.map((line) => window.setTimeout(() => say(line.text, line.at), line.afterMs)),
      window.setTimeout(() => setPlaying(false), plan.endMs),
    ];
  };
  useEffect(() => stopSample, [stopSample]);

  // The patient's scan is a static sample file: loaded once, shown on the profile as soon as it is there.
  useEffect(() => {
    const ctrl = new AbortController();
    void loadMriCase(patient.mriBase, ctrl.signal).then((c) => {
      if (!ctrl.signal.aborted) setMri(c && c.slices.length ? c : null);
    });
    return () => ctrl.abort();
  }, [patient.mriBase]);
  // The scan is read in the background as soon as it is there: no button. By the time the visit starts the
  // 3D already knows what the report names.
  useEffect(() => {
    if (!mri) return;
    const ctrl = new AbortController();
    void readMri(mri, patient.side, onKnee, ctrl.signal)
      .then((r) => {
        if (!ctrl.signal.aborted) setMriRead(r);
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [mri, patient.side, onKnee]);
  // Where the whole volume is on the server, a reader built for that region looks at it too (D-027). Its
  // answer is a place to look first, for the doctor to confirm: it never counts as a finding of the visit.
  useEffect(() => {
    if (!mri?.readerSample) return;
    const ctrl = new AbortController();
    void preReadMri(mri.readerSample, ctrl.signal).then((r) => {
      if (!ctrl.signal.aborted) setPreRead(r);
    });
    return () => ctrl.abort();
  }, [mri]);

  // What the doctor has said so far is read by the plain rules at once; the transcript route, when it
  // answers (a few seconds later), has the last word on the marks and adds the plain-word facts.
  const transcript = transcriptOf(visit.bubbles);
  // What the doctor drew on the knee is marked in 3D too, in red, whatever the transcript called it. A
  // whole-body answer of the route comes back as findings of the body pack (D-026).
  const findings = useMemo(() => withSketch(findingsOf(transcript, route?.marks, route?.pack === "body" || !onKnee ? "body" : "knee"), sketch.marks), [transcript, route, sketch.marks, onKnee]);
  const tags = useMemo(() => linkMarks(visit.bubbles, sketch.marks), [visit.bubbles, sketch.marks]);
  useEffect(() => {
    if (!transcript || (phase !== "live" && phase !== "mark")) return;
    const ctrl = new AbortController();
    const id = window.setTimeout(() => {
      void routeFindings(visitId, transcript, patient.regionId, ctrl.signal).then((r) => {
        if (!r || ctrl.signal.aborted) return;
        setRoute(r);
        setVisit((v) => ({ ...v, facts: r.facts }));
      });
    }, 600);
    return () => {
      window.clearTimeout(id);
      ctrl.abort();
    };
  }, [transcript, phase, visitId, patient.regionId]);
  // The report's slides are the server's summary of the visit, asked for when the report opens.
  const segments = useMemo(() => segmentsOf(visit.bubbles), [visit.bubbles]);
  const { loading: summaryLoading, summary } = useSummary(phase === "report", { visitId, transcript, region: patient.regionId, segments });
  const shownVisit = useMemo<Visit>(() => ({ ...visit, findings: mergeFindings(mriRead?.findings ?? [], findings) }), [visit, mriRead, findings]);

  // From the profile on, the case's region matters: the body turns into an x-ray around the knee. The live
  // visit also flies the camera in at once; what the doctor names is then marked inside the knee.
  // The transcript route may answer for the whole body instead of the case's region, when the doctor's words
  // point somewhere else (D-026): its marks are then on the body pack and there is no region to open.
  // What the scan gave before anyone spoke: what its report names, and under that the AI pre-read's places to
  // look. A word of the report, and later of the doctor, on the same structure replaces the pre-read (D-027).
  const fromScan = useMemo(() => mergeFindings((preRead?.items ?? []).filter((p) => p.rank === 1 || p.flagged), mriRead?.findings ?? []), [preRead, mriRead]);
  const elsewhere = useMemo<Finding[]>(() => {
    if (phase === "menu") return [];
    const said = phase === "live" || phase === "report" ? findings.filter((f) => f.pack === "body") : [];
    return mergeFindings(fromScan.filter((f) => f.pack === "body"), said);
  }, [findings, fromScan, phase]);
  const onBody = elsewhere.length > 0;
  // Only the menu shows the whole solid person. From the profile on the region is what matters: the body is
  // a see-through x-ray round it and the detailed pack stands solid in its place.
  const region = phase === "menu" || onBody ? null : regionFor(patient.side, patient.region);
  const zoomed = !!region && regionOpen(phase, zoomedOut);
  // The 3D starts from what the MRI report names; from the live visit on, what the doctor says is added to
  // it and has the last word on a structure both name. Marks elsewhere on the body stand alone.
  const onProfile = phase === "profile";
  const shownFindings = useMemo(() => (phase === "menu" ? [] : onBody ? elsewhere : onProfile ? fromScan : mergeFindings(fromScan, findings)), [phase, onProfile, onBody, elsewhere, fromScan, findings]);
  // Around marks on the whole body: the structures the transcript route asked to keep, else the scan's own region.
  const bodyContext = route?.pack === "body" && route.context.length ? route.context : mriRead?.context.length ? mriRead.context : preRead?.context;
  const marks = useMemo(() => Object.fromEntries(shownFindings.filter((f) => f.pack === "knee").map((f) => [f.id, f.kind] as [string, MarkKind])), [shownFindings]);
  const bodyMarks = useMemo(() => Object.fromEntries(elsewhere.map((f) => [f.id, f.kind] as [string, MarkKind])), [elsewhere]);
  // While the menu's "Case" row is focused, the case shows on the body: a ring on the knee it is about
  // (D-017), and nothing else. Of the bones the region names, the kneecap is the one that sits on the joint.
  const caseBone = phase === "menu" && state.menuRow === "case" ? regionFor(patient.side, patient.region)?.bodyParts.find((id) => id.endsWith("_patella")) : undefined;
  const caseAnchor: Anchor[] = caseBone
    ? [{ key: "case", pack: "body", id: caseBone, content: <i className={home.kneeRing} aria-hidden="true" /> }]
    : [];
  // On a slide of the report the structure it is about is joined to the board by one line, and the board
  // names it; everywhere else a label stands beside each mark. A marked structure comes first, since
  // that one is the problem the slides are about.
  const onSlide = phase === "report" && !board.explore;
  const slidePart = onSlide && zoomed ? board.parts.find((id) => marks[id]) ?? board.parts[0] : undefined;
  const anchors: Anchor[] = slidePart
    ? [{ key: slidePart, pack: "knee", id: slidePart, content: <SlidePointer kind={marks[slidePart] === "damaged" || marks[slidePart] === "important" ? marks[slidePart] : "noted"} /> }]
    : onSlide && zoomed
      ? []
      : zoomed || onBody
    ? shownFindings.map((f) => ({
        key: f.id, pack: f.pack, id: f.id,
        content: (
          <div className={styles.markerLabel} data-kind={f.kind}>
            <strong>{f.label}</strong>
            <span>{f.preRead ? "AI pre-read · for the doctor to confirm" : onProfile ? (f.kind === "damaged" ? "From your MRI report" : "Named in your MRI report") : f.note || (f.kind === "damaged" ? "The problem" : "Named in the visit")}</span>
            <i className={styles.leader} aria-hidden="true" />
          </div>
        ),
      }))
    : caseAnchor;
  // The route says which structures to keep around the marks; they stay even when their group is hidden.
  const keep = onProfile ? mriRead?.context : route?.pack === "body" ? undefined : route?.context;
  const groups = useMemo(() => (zoomed ? GROUPS : SYSTEMS).map((g) => ({ group: g.group, count: g.parts.length, shown: !hiddenGroups.includes(g.group) })), [hiddenGroups, zoomed]);
  const toggleGroup = (group: string) => setHiddenGroups((h) => (h.includes(group) ? h.filter((g) => g !== group) : [...h, group]));
  // The camera frames what was marked last, unless the user has asked to look at something else.
  const lastMarked = shownFindings.length ? shownFindings[shownFindings.length - 1].id : null;
  const autoLook: Picked | null = zoomed && lastMarked && !onBody ? { pack: "knee", id: lastMarked } : null;
  // A slide points the camera at the structure its line runs to.
  const slideLook: Picked | null = slidePart ? { pack: "knee", id: slidePart } : null;
  const toBoardStep = useCallback((parts: string[], explore: boolean) => {
    setBoard({ parts, explore });
    setLook(null);
    setPicked(null);
    // The slides stay in on the case's region; Explore starts out on the whole body.
    setZoomedOut(explore);
  }, []);

  const ask = (question: string) => {
    setAsking(true);
    void answerFor(visitId, question).then((live) => {
      const fallback = sampleAnswer(question, shownVisit);
      // The route names the structure its answer is about; only a knee structure of the manifest is flown to.
      const asked = live ? { ...fallback, head: live.head, body: live.body, askDoctor: live.askDoctor, sample: false, lookAt: KNEE_IDS.has(live.partId) ? [live.partId] : fallback.lookAt } : fallback;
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
  };
  const close = () => {
    leave();
    setVisit(EMPTY_VISIT);
    setRoute(null);
    setSketches([]);
    setZoomedOut(false);
    setHiddenGroups(SYSTEM_LOOK.hidden);
    clockRef.current = 0;
    setSeconds(0);
    setReturned(true);
    dispatch({ type: "close" });
  };
  const step = (type: "next" | "prev") => {
    leave();
    setReturned(true);
    dispatch({ type });
  };
  // Between the drawing and the 3D knee the doctor is still talking: the microphone and the sample play on.
  const turn = useCallback((type: "next" | "prev") => {
    setLook(null);
    setPicked(null);
    dispatch({ type });
  }, []);
  const toLive = useCallback(() => turn("next"), [turn]);
  const named = picked ?? hover;
  // On the home screen the body keeps its place between the words and the menu: it turns, it does not
  // zoom. A scroll or a second finger over the canvas is held back here, before the scene hears of it.
  const finger = useRef<number | null>(null);
  const holdFrame = phase !== "menu" ? {} : {
    onWheelCapture: (e: ReactWheelEvent<HTMLElement>) => {
      if (e.target instanceof HTMLCanvasElement) e.stopPropagation();
    },
    onPointerDownCapture: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "touch" || !(e.target instanceof HTMLCanvasElement)) return;
      if (finger.current === null) finger.current = e.pointerId;
      else if (finger.current !== e.pointerId) e.stopPropagation();
    },
    onPointerMoveCapture: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch" && finger.current !== null && finger.current !== e.pointerId) e.stopPropagation();
    },
    onPointerUpCapture: (e: ReactPointerEvent<HTMLElement>) => {
      if (finger.current === e.pointerId) finger.current = null;
    },
    onPointerCancelCapture: (e: ReactPointerEvent<HTMLElement>) => {
      if (finger.current === e.pointerId) finger.current = null;
    },
  };

  return (
    <main className={styles.stage} data-phase={phase} {...holdFrame}>
      <div className={styles.field} aria-hidden="true">
        <span className={styles.blobLight} />
        <span className={styles.blobDeep} />
        <span className={styles.blobTop} />
        <HomeLight on={phase === "menu"} />
      </div>
      <StageBody
        className={styles.body}
        formed
        region={region}
        zoomed={zoomed}
        marks={marks}
        bodyMarks={onBody ? bodyMarks : undefined}
        bodyContext={onBody ? bodyContext : undefined}
        hiddenGroups={hiddenGroups}
        keep={keep}
        look={look ?? slideLook ?? autoLook}
        atHome={phase === "menu"}
        shift={phase === "report" ? -0.1 : 0}
        anchors={anchors}
        onPick={(p) => {
          setPicked(p);
        }}
        onHover={setHover}
      />
      <AnimatePresence mode="wait">
        {phase === "menu" && (
          <VisitMenu
            key="menu"
            patient={patient}
            other={SAMPLES[(sampleAt + 1) % SAMPLES.length].patient}
            focused={state.menuRow}
            quick={returned}
            onFocus={(row) => dispatch({ type: "menu.focus", row })}
            onTake={(row) => {
              if (row === "other") switchPatient();
              dispatch({ type: "menu.take", row });
            }}
          />
        )}
        {phase === "profile" && (
          <ProfilePhase
            key="profile"
            patient={patient}
            mri={mri}
            preRead={preRead}
            onPrev={() => step("prev")}
            onNext={() => {
              step("next");
              // No drawing of this region to mark: the visit opens on the 3D body at once.
              if (!patient.drawing) dispatch({ type: "next" });
            }}
          />
        )}
        {phase === "mark" && (
          <MarkPhase
            key="mark"
            patient={patient}
            visit={shownVisit}
            drawing={kneeDrawing}
            sketch={sketch}
            version={sketches.length}
            tags={tags}
            seconds={seconds}
            listening={speech.listening}
            micSupported={speech.supported}
            micError={speech.error}
            playing={playing}
            onStroke={(points, parts) => draw({ type: "stroke", points, parts, at: clockRef.current })}
            onUndo={() => draw({ type: "undo" })}
            onClear={() => draw({ type: "clear" })}
            onListen={speech.start}
            onStop={() => {
              speech.stop();
              stopSample();
            }}
            onSample={playSample}
            onPrev={() => step("prev")}
            onNext={toLive}
          />
        )}
        {phase === "live" && (
          <LivePhase
            key="live"
            patient={patient}
            visit={onBody ? { ...shownVisit, findings: elsewhere.filter((f) => !f.preRead) } : shownVisit}
            shownIn={zoomed ? "knee" : "body"}
            tags={tags}
            groups={groups}
            onGroup={toggleGroup}
            seconds={seconds}
            level={playing ? 0.5 : level}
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
            onPrev={() => {
              if (patient.drawing) return turn("prev");
              step("prev");
              dispatch({ type: "prev" });
            }}
            onNext={() => step("next")}
          />
        )}
        {phase === "report" && (
          <ReportPhase
            key="report"
            patient={patient}
            visit={shownVisit}
            date={date}
            summary={summary}
            summaryLoading={summaryLoading}
            groups={groups}
            onGroup={toggleGroup}
            zoomedOut={zoomedOut}
            busy={asking}
            onAsk={ask}
            onZoom={(out) => {
              setLook(null);
              setZoomedOut(out);
            }}
            onStep={toBoardStep}
            onPrev={() => step("prev")}
            onClose={close}
          />
        )}
      </AnimatePresence>
      {named && phase !== "menu" && (
        <Glass className={styles.picked} role="status">
          <span className={styles.pickedSystem}>{named.group}</span>
          <strong>{named.label}</strong>
        </Glass>
      )}
    </main>
  );
}
