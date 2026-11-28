import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Glass } from "../kit";
import { ATLAS, KNEE_IDS, SYSTEM_LOOK, kneeGroups, partOf, regionFor } from "../body3d/atlas";
import { StageBody, type Anchor, type MarkKind, type Part, type Picked, type StageBodyHandle } from "../body3d/StageBody";
import { useSpeech } from "../live/useSpeech";
import { useMicLevel } from "./useMicLevel";
import { answerFor, routeFindings, sourcesFor, type RouteFindings } from "./api";
import { BOARD, boardOfAnswer, boardOfTopic, type Explainer } from "./board";
import { ExplainerBoard } from "./ExplainerBoard";
import { HomeLight } from "./HomeLight";
import { LivePhase } from "./LivePhase";
import { loadMriCase, readMri, type MriCase, type MriRead } from "./mri";
import { INITIAL, reduce, regionOpen } from "./machine";
import { MarkPhase } from "./MarkPhase";
import { OpenPhase } from "./OpenPhase";
import { ProfilePhase } from "./ProfilePhase";
import { ReportPhase } from "./ReportPhase";
import { SAMPLE_PATIENT, SAMPLE_SCRIPT, SAMPLE_VISIT_CODE } from "./sample";
import { StageApiContext, createTapHub, type StageApi } from "./stageApi";
import { segmentsOf, wordsOf, type Topic } from "./summary";
import { STEP_SECONDS, pictureOf, treatmentFor, treatmentFromText, type Choice, type GraftId, type Played, type TreatmentId } from "./treatment";
import { useSummary } from "./useSummary";
import { EMPTY_SKETCH, linkMarks, sketchReduce, withSketch, type Sketch, type SketchAction } from "./sketch";
import { VisitMenu } from "./VisitMenu";
import { VoiceBand } from "./VoiceBand";
import { EMPTY_VISIT, diagnosisOf, findingsOf, mergeFindings, sampleAnswer, samplePlan, transcriptOf, whatIs, type Asked, type Finding, type Source, type Visit } from "./visit";
import type { Turn } from "./VisitChat";
import home from "./Home.module.css";
import styles from "./Stage.module.css";
// The F13 knee drawing the team drew on 28 Nov, read from samples/ so there is one copy (vite.config.ts allows '..').
import kneeDrawing from "../../../samples/knee-labelled.svg?raw";

/** The sample visit plays a little faster than it was spoken, so a demo does not wait. */
const SAMPLE_PACE = 0.55;
const GROUPS = kneeGroups();
/** A flight to a board takes this long: unhurried, and over before the pen has finished (docs/FRONTEND.md 4, camera 900-1800 ms). */
const GLIDE_SECONDS = 1.2;
/** The report stands its chat in the right third; the picture moves left by half of that, into the middle of what is free. */
const REPORT_SHIFT = -0.17;
const NARROW = "(max-width: 900px)";
const BESIDE = BOARD.width / BOARD.height;
const NONE: string[] = [];
/**
 * The structures to light for a board. A bone lit solid hides the joint it holds, so the bones a board names
 * are lit only when it names nothing else.
 */
const spotOf = (ids: readonly string[]) => {
  const soft = ids.filter((id) => partOf("knee", id)?.group !== "bone");
  return soft.length ? soft : [...ids];
};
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
  const [apart, setApart] = useState(0);
  const [nudge, setNudge] = useState(false);
  // What a phase can ask of the body directly (stageApi.ts): movements, pulling apart, taps on a structure.
  const bodyRef = useRef<StageBodyHandle>(null);
  const [taps] = useState(createTapHub);
  const api = useMemo<StageApi>(() => ({ playMotion: (name) => bodyRef.current?.playMotion(name), setExplode: setApart, setCompare: (id, look) => bodyRef.current?.setCompare(id, look), isolate: (ids, options) => bodyRef.current?.isolate(ids, options?.fadeOthers ?? true), setCameraView: (ids, angle) => bodyRef.current?.setCameraView(ids, angle), onPartTap: taps.listen }), [taps]);
  // The take-home chat: what was asked and tapped, the question on its way, and what stands in the ask box.
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // The explainer board in the scene: which turn it draws (null with `waiting` while an answer is on its way).
  const [board, setBoard] = useState<{ turn: number | null; explainer: Explainer | null; waiting: string | null } | null>(null);
  // Where the camera was sent for the board, and the structures lit for it.
  const [focus, setFocus] = useState<{ parts: Picked[]; key: number; seconds: number; beside?: number } | null>(null);
  const [spot, setSpot] = useState<string[]>([]);
  // The patient has turned or zoomed the knee by hand since the camera last framed it.
  const [moved, setMoved] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  // Counts the report's sessions, so an answer that comes back after the patient has left is dropped.
  const session = useRef(0);
  const serial = useRef(0);
  // The home screen plays its opening once; after a visit it is simply there again.
  const [returned, setReturned] = useState(false);
  const [mri, setMri] = useState<MriCase | null>(null);
  const [mriRead, setMriRead] = useState<MriRead | null>(null);
  // The doctor's marks on the knee drawing, every state kept so Undo can step back.
  const [sketches, setSketches] = useState<Sketch[]>([]);
  const sketch = sketches[sketches.length - 1] ?? EMPTY_SKETCH;
  const draw = (action: SketchAction) => setSketches((h) => sketchReduce(h, action));
  // What happens next (D-028 chapter 3): the treatment the doctor picked or named, its steps from the server,
  // the step that is up, and whether the steps move on by themselves.
  const [choice, setChoice] = useState<Choice | null>(null);
  const [played, setPlayed] = useState<{ of: Choice; steps: Played | null } | null>(null);
  const [stepAt, setStepAt] = useState(0);
  const [auto, setAuto] = useState(false);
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

  // The treatment that is up, also where a sentence that has just been said can read it.
  const choiceRef = useRef<Choice | null>(null);
  const pick = useCallback((next: Choice | null) => {
    choiceRef.current = next;
    setChoice(next);
    setStepAt(0);
    setAuto(next !== null);
  }, []);
  const say = useCallback((text: string, at?: number) => {
    setVisit((v) => ({ ...v, bubbles: [...v.bubbles, { id: v.bubbles.length, at: at ?? clockRef.current, text }] }));
    // A sentence that names a treatment starts it, as if the doctor had pressed its button: the steps load,
    // begin at the first and move on by themselves. Plain rules, read once per sentence (treatment.ts).
    const named = treatmentFromText(text, choiceRef.current);
    if (named) pick(named);
  }, [pick]);

  // Finished phrases from the microphone become transcript sentences.
  const heard = useRef(0);
  useEffect(() => {
    for (; heard.current < speech.segments.length; heard.current++) say(speech.segments[heard.current]);
  }, [speech.segments, say]);

  useEffect(() => {
    if (!choice) return;
    const ctrl = new AbortController();
    void treatmentFor(choice, ctrl.signal).then((steps) => {
      if (!ctrl.signal.aborted) setPlayed({ of: choice, steps });
    });
    return () => ctrl.abort();
  }, [choice]);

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
    setTurns([]);
    setRoute(null);
    pick(null);
    setPlayed(null);
    setPlaying(true);
    const plan = samplePlan(SAMPLE_SCRIPT, SAMPLE_PACE);
    timers.current = [
      ...plan.lines.map((line) => window.setTimeout(() => say(line.text, line.at), line.afterMs)),
      window.setTimeout(() => setPlaying(false), plan.endMs),
    ];
  };
  useEffect(() => stopSample, [stopSample]);

  // The patient's scan is a static sample file: loaded once, shown on the profile as soon as it is there.
  useEffect(() => {
    const ctrl = new AbortController();
    void loadMriCase(undefined, ctrl.signal).then((c) => {
      if (!ctrl.signal.aborted) setMri(c && c.slices.length ? c : null);
    });
    return () => ctrl.abort();
  }, []);
  // The scan is read in the background as soon as it is there: no button. By the time the visit starts the
  // 3D already knows what the report names.
  useEffect(() => {
    if (!mri) return;
    const ctrl = new AbortController();
    void readMri(mri, patient.side, ctrl.signal)
      .then((r) => {
        if (!ctrl.signal.aborted) setMriRead(r);
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [mri, patient.side]);

  // What the doctor has said so far is read by the plain rules at once; the transcript route, when it
  // answers (a few seconds later), has the last word on the marks and adds the plain-word facts.
  const transcript = transcriptOf(visit.bubbles);
  // What the doctor drew on the knee is marked in 3D too, in red, whatever the transcript called it. A
  // whole-body answer of the route comes back as findings of the body pack (D-026).
  const findings = useMemo(() => withSketch(findingsOf(transcript, route?.marks, route?.pack === "body" ? "body" : "knee"), sketch.marks), [transcript, route, sketch.marks]);
  const tags = useMemo(() => linkMarks(visit.bubbles, sketch.marks), [visit.bubbles, sketch.marks]);
  useEffect(() => {
    if (!transcript || (phase !== "live" && phase !== "mark")) return;
    const ctrl = new AbortController();
    const id = window.setTimeout(() => {
      void routeFindings(visitId, transcript, `${patient.side}-${patient.region}`, ctrl.signal).then((r) => {
        if (!r || ctrl.signal.aborted) return;
        setRoute(r);
        setVisit((v) => ({ ...v, facts: r.facts }));
      });
    }, 600);
    return () => {
      window.clearTimeout(id);
      ctrl.abort();
    };
  }, [transcript, phase, visitId, patient.side, patient.region]);
  // The report's first message is the server's summary of the visit, asked for when the report opens.
  const segments = useMemo(() => segmentsOf(visit.bubbles), [visit.bubbles]);
  const { loading: summaryLoading, summary } = useSummary(phase === "report", { visitId, transcript, region: `${patient.side}-${patient.region}`, segments });
  useEffect(() => {
    const media = window.matchMedia(NARROW);
    const on = () => setNarrow(media.matches);
    media.addEventListener("change", on);
    return () => media.removeEventListener("change", on);
  }, []);
  const shownVisit = useMemo<Visit>(() => ({ ...visit, findings: mergeFindings(mriRead?.findings ?? [], findings) }), [visit, mriRead, findings]);

  // Pages to read on, looked up once for what the visit calls the problem; each answer links to a few of them.
  const diagnosis = phase === "report" ? diagnosisOf(shownVisit) : "";
  useEffect(() => {
    if (!diagnosis) return;
    const ctrl = new AbortController();
    void sourcesFor(diagnosis, ctrl.signal).then((found) => {
      if (!ctrl.signal.aborted) setSources(found);
    });
    return () => ctrl.abort();
  }, [diagnosis]);

  // From the profile on, the case's region matters: the body turns into an x-ray around the knee. The live
  // visit also flies the camera in at once; what the doctor names is then marked inside the knee.
  // The transcript route may answer for the whole body instead of the case's region, when the doctor's words
  // point somewhere else (D-026): its marks are then on the body pack and there is no region to open.
  const elsewhere = useMemo<Finding[]>(() => (phase === "live" || phase === "open" || phase === "report" ? findings.filter((f) => f.pack === "body") : []), [findings, phase]);
  const onBody = elsewhere.length > 0;
  // Only the menu shows the whole solid person. From the profile on the region is what matters: the body is
  // a see-through x-ray round it and the detailed pack stands solid in its place.
  const region = phase === "menu" || onBody ? null : regionFor(patient.side, patient.region);
  const zoomed = !!region && regionOpen(phase, zoomedOut);
  // The 3D starts from what the MRI report names; from the live visit on, what the doctor says is added to
  // it and has the last word on a structure both name. Marks elsewhere on the body stand alone.
  const onProfile = phase === "profile";
  const shownFindings = useMemo(() => (phase === "menu" ? [] : onProfile ? (mriRead?.findings ?? []) : onBody ? elsewhere : mergeFindings(mriRead?.findings ?? [], findings)), [phase, onProfile, onBody, elsewhere, mriRead, findings]);
  // What a board is about is lit too, in the colour of a part worth pointing at; the doctor's own mark on it stays.
  // The treatment's steps, once they are the ones of the choice that is up, and the picture of the step shown.
  const treating = phase === "live" && !!region && !onBody && choice !== null;
  const steps = treating && played?.of === choice ? played.steps : null;
  const pages = steps ? steps.steps.length + (steps.tradeoffs.length ? 1 : 0) : 0;
  const picture = useMemo(() => (steps ? pictureOf(steps.steps, Math.min(stepAt, steps.steps.length - 1)) : null), [steps, stepAt]);
  const lit = phase === "report" ? spot : picture ? picture.lit : NONE;
  const marks = useMemo(() => ({ ...Object.fromEntries(lit.map((id) => [id, "important"] as [string, MarkKind])), ...Object.fromEntries(shownFindings.filter((f) => f.pack === "knee").map((f) => [f.id, f.kind] as [string, MarkKind])) }), [shownFindings, lit]);
  const bodyMarks = useMemo(() => Object.fromEntries(elsewhere.map((f) => [f.id, f.kind] as [string, MarkKind])), [elsewhere]);
  // While the menu's "Case" row is focused, the case shows on the body: a ring on the knee it is about
  // (D-017), and nothing else. Of the bones the region names, the kneecap is the one that sits on the joint.
  const caseBone = phase === "menu" && state.menuRow === "case" ? regionFor(patient.side, patient.region)?.bodyParts.find((id) => id.endsWith("_patella")) : undefined;
  const caseAnchor: Anchor[] = caseBone
    ? [{ key: "case", pack: "body", id: caseBone, content: <i className={home.kneeRing} aria-hidden="true" /> }]
    : [];
  // A label stands beside each mark, except while a board is up: the board names what it is about.
  const anchors: Anchor[] = phase === "report" && board
    ? []
    : zoomed || onBody
    ? shownFindings.map((f) => ({
        key: f.id, pack: f.pack, id: f.id,
        content: (
          <div className={styles.markerLabel} data-kind={f.kind}>
            <strong>{f.label}</strong>
            {/* Without a model the route's note is only the name the doctor used, which the label already says. */}
            <span>{onProfile ? (f.kind === "damaged" ? "From your MRI report" : "Named in your MRI report") : (f.note.toLowerCase() !== f.label.toLowerCase() && f.note) || (f.kind === "damaged" ? "The problem" : "Named in the visit")}</span>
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
  // While a treatment plays the camera follows its steps, not the last mark.
  const autoLook: Picked | null = zoomed && lastMarked && !onBody && !picture ? { pack: "knee", id: lastMarked } : null;

  // Each step turns the camera to what it is about, or plays its movement, which frames the knee itself.
  const lookKey = picture ? picture.look.join(" ") : null, stepMotion = picture?.motion ?? null;
  useEffect(() => {
    if (lookKey === null) return;
    if (stepMotion) bodyRef.current?.playMotion(stepMotion);
    else bodyRef.current?.setCameraView(lookKey ? lookKey.split(" ") : []);
  }, [lookKey, stepMotion, stepAt]);
  // Playing: the next step comes by itself, and the last page stays.
  useEffect(() => {
    if (!auto || !steps || stepAt >= pages - 1) return;
    const id = window.setTimeout(() => setStepAt((n) => n + 1), STEP_SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [auto, steps, stepAt, pages]);
  const choose = (treatment: TreatmentId) => {
    // Pressing the treatment that is up starts it over; a graft named earlier stays with the reconstruction.
    const was = choiceRef.current;
    pick({ treatment, variant: treatment === "acl-reconstruction" && was?.treatment === treatment ? was.variant : null, heard: null });
    setApart(0);
  };
  const chooseGraft = (variant: GraftId) => {
    if (choiceRef.current) pick({ ...choiceRef.current, variant });
  };
  const endTreatment = () => {
    pick(null);
    setPlayed(null);
    bodyRef.current?.setCameraView([]);
  };

  // The camera steps aside so the knee keeps the left of the picture and a board has the right; with no
  // board it goes back to the knee alone. The pulled-apart knee closes first: the scene does not fly while it is open.
  const frame = (ids: readonly string[], beside: boolean) => {
    const next = { parts: ids.map((id) => ({ pack: "knee" as const, id })), key: ++serial.current, seconds: GLIDE_SECONDS, ...(beside ? { beside: BESIDE } : {}) };
    setZoomedOut(false);
    setMoved(false);
    setSpot(spotOf(ids));
    if (apart > 0) {
      setApart(0);
      window.setTimeout(() => setFocus(next), 600);
    } else setFocus(next);
  };
  // Whether a board is wanted right now: an answer that arrives after the patient sent the board away stays in the chat.
  const showing = useRef(false);
  const drawTurn = (t: Turn) => {
    showing.current = true;
    const explainer = t.kind === "asked" ? boardOfAnswer(t.asked, `turn-${t.id}`) : boardOfTopic(t.topic, t.words, summary !== null, `turn-${t.id}`);
    setBoard({ turn: t.id, explainer, waiting: null });
    frame(explainer.partIds, true);
  };
  const dismiss = () => {
    showing.current = false;
    setBoard(null);
    setSpot([]);
  };
  const backToKnee = () => {
    dismiss();
    frame([], false);
  };

  const ask = (question: string) => {
    if (pending !== null) return;
    const mine = session.current;
    // Until the route exists or answers: only the doctor's own sentences, labelled as a sample.
    const fallback = sampleAnswer(question, shownVisit);
    const lookingAt = spot[0] ?? null;
    showing.current = true;
    setPending(question);
    setBoard({ turn: null, explainer: null, waiting: question });
    frame(fallback.lookAt, true);
    void answerFor(visitId, question, lookingAt).then((live) => {
      if (session.current !== mine) return;
      // The route names the structure its answer is about; only a knee structure of the manifest is lit.
      const lookAt = [...new Set([...(live && KNEE_IDS.has(live.partId) ? [live.partId] : []), ...fallback.lookAt])];
      const linked = [...(live?.sources ?? []), ...sources].filter((x, i, all) => all.findIndex((y) => y.url === x.url) === i).slice(0, 3);
      const asked: Asked = live ? { question, head: live.head, body: live.body, askDoctor: live.askDoctor, sample: false, lookAt, board: live.board, sources: linked } : { ...fallback, sources: linked };
      const turn: Turn = { kind: "asked", id: ++serial.current, asked };
      setVisit((v) => ({ ...v, asked: [...v.asked, asked] }));
      setTurns((all) => [...all, turn]);
      setPending(null);
      if (!showing.current) return;
      const explainer = boardOfAnswer(asked, `turn-${turn.id}`);
      setBoard({ turn: turn.id, explainer, waiting: null });
      setSpot(spotOf(explainer.partIds));
    });
  };
  // A topic of the visit: the doctor's own words from that part go into the chat, and the board draws it.
  const openTopic = (topic: Topic) => {
    const had = turns.find((t) => t.kind === "topic" && t.topic.key === topic.key);
    const turn: Turn = had ?? { kind: "topic", id: ++serial.current, topic, words: wordsOf(topic, visit.bubbles) };
    if (!had) setTurns((all) => [...all, turn]);
    drawTurn(turn);
  };
  // The knee opened up is a picture of its own: the board goes, the camera returns to the knee, then it opens.
  const openKnee = (open: boolean) => {
    if (!open) return setApart(0);
    const wasAway = board !== null || moved;
    if (wasAway) backToKnee();
    window.setTimeout(() => setApart(1), wasAway ? GLIDE_SECONDS * 1000 + 80 : 0);
  };

  const leave = () => {
    speech.stop();
    stopSample();
    setApart(0);
    setPicked(null);
    session.current++;
    showing.current = false;
    setPending(null);
    setBoard(null);
    setSpot([]);
    setFocus(null);
    setMoved(false);
    setDraft("");
    setAuto(false);
  };
  const close = () => {
    leave();
    setVisit(EMPTY_VISIT);
    setTurns([]);
    setSources([]);
    setRoute(null);
    setSketches([]);
    pick(null);
    setPlayed(null);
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
    setApart(0);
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

  // In the take-home a hand on the knee means "let me look": the board steps away, and Escape goes back to the knee.
  const away = phase === "report" && (board !== null || moved);
  const grabbed = (e: { target: EventTarget }) => {
    if (!(e.target instanceof HTMLCanvasElement)) return;
    if (board) dismiss();
    if (!moved) setMoved(true);
  };
  const letGo = phase === "report" ? { onPointerDownCapture: grabbed, onWheelCapture: grabbed } : {};
  const back = useRef(backToKnee);
  useEffect(() => {
    back.current = backToKnee;
  });
  useEffect(() => {
    if (!away) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") back.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [away]);

  return (
    <main className={styles.stage} data-phase={phase} {...holdFrame} {...letGo}>
      <div className={styles.field} aria-hidden="true">
        <span className={styles.blobLight} />
        <span className={styles.blobDeep} />
        <span className={styles.blobTop} />
        <HomeLight on={phase === "menu"} />
      </div>
      <StageBody
        ref={bodyRef}
        className={styles.body}
        formed
        region={region}
        zoomed={zoomed}
        marks={marks}
        bodyMarks={onBody ? bodyMarks : undefined}
        bodyContext={onBody && route?.pack === "body" ? route.context : undefined}
        hiddenGroups={hiddenGroups}
        keep={keep}
        look={autoLook}
        focus={phase === "report" ? focus : null}
        stand={phase === "report" ? {
          width: BOARD.width,
          content: (
            <AnimatePresence>
              {board && <ExplainerBoard key="board" explainer={board.explainer} waitingFor={board.waiting} drawing={kneeDrawing} mirrored={patient.side === "left"} onMotion={api.playMotion} />}
            </AnimatePresence>
          ),
        } : null}
        atHome={phase === "menu"}
        shift={phase === "report" && !narrow ? REPORT_SHIFT : 0}
        apart={(phase === "live" || phase === "report") && zoomed ? apart : 0}
        treatment={picture ? { implants: picture.implants, gone: picture.gone } : null}
        nudge={phase === "profile" && nudge}
        anchors={anchors}
        onPick={(p) => {
          setPicked(p);
          if (p) taps.emit(p.id, p.label);
          // In the take-home a tap on a structure writes the question about it into the ask box; the patient sends it.
          if (p && phase === "report") setDraft(whatIs(p.label));
        }}
        onHover={setHover}
      />
      {/* One voice band for the drawing and the 3D knee: it is not part of either phase, so it stays put
          while one hands over to the other. */}
      <AnimatePresence>
        {(phase === "mark" || phase === "live") && (
          <motion.div key="voice" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
            <VoiceBand
              bubbles={shownVisit.bubbles}
              tags={tags}
              hint={speech.error || (speech.supported ? "Press Listen and talk, or play the sample visit." : "This browser has no speech-to-text. Play the sample visit.")}
              seconds={seconds}
              level={playing ? 0.5 : level}
              listening={speech.listening}
              playing={playing}
              micSupported={speech.supported}
              onListen={speech.start}
              onStop={() => {
                speech.stop();
                stopSample();
              }}
              onSample={playSample}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <StageApiContext value={api}>
      <AnimatePresence mode="wait">
        {phase === "menu" && (
          <VisitMenu
            key="menu"
            patient={patient}
            focused={state.menuRow}
            quick={returned}
            onFocus={(row) => dispatch({ type: "menu.focus", row })}
            onTake={(row) => dispatch({ type: "menu.take", row })}
          />
        )}
        {phase === "profile" && (
          <ProfilePhase
            key="profile"
            patient={patient}
            mri={mri}
            onProblem={setNudge}
            onPrev={() => step("prev")}
            onNext={() => step("next")}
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
            onStroke={(points, parts) => draw({ type: "stroke", points, parts, at: clockRef.current })}
            onUndo={() => draw({ type: "undo" })}
            onClear={() => draw({ type: "clear" })}
            onPrev={() => step("prev")}
            onNext={toLive}
          />
        )}
        {phase === "live" && (
          <LivePhase
            key="live"
            patient={patient}
            visit={onBody ? { ...shownVisit, findings: elsewhere } : shownVisit}
            shownIn={zoomed ? "knee" : "body"}
            groups={groups}
            onGroup={toggleGroup}
            apart={zoomed ? apart : undefined}
            onApart={setApart}
            treatment={zoomed && !onBody ? {
              choice,
              played: steps,
              loading: choice !== null && played?.of !== choice,
              index: stepAt,
              playing: auto && stepAt < pages - 1,
              onChoose: choose,
              onGraft: chooseGraft,
              onStep: (n) => {
                setAuto(false);
                setStepAt(Math.max(0, Math.min(pages - 1, n)));
              },
              // Play from the last page starts over.
              onPlay: (on) => {
                if (on && stepAt >= pages - 1) setStepAt(0);
                setAuto(on);
              },
              onClose: endTreatment,
            } : undefined}
            onPrev={() => turn("prev")}
            onNext={() => step("next")}
          />
        )}
        {phase === "open" && (
          <OpenPhase
            key="open"
            patient={patient}
            code={SAMPLE_VISIT_CODE}
            sample
            onPrev={() => step("prev")}
            onOpen={() => step("next")}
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
            sources={sources}
            turns={turns}
            pending={pending}
            draft={draft}
            onBoard={board?.turn ?? null}
            away={away}
            open={apart > 0}
            onDraft={setDraft}
            onAsk={ask}
            onTopic={openTopic}
            onSketch={drawTurn}
            onBack={backToKnee}
            onOpen={openKnee}
            onPrev={() => step("prev")}
            onClose={close}
          />
        )}
      </AnimatePresence>
      </StageApiContext>
      {named && phase !== "menu" && (
        <Glass className={styles.picked} role="status">
          <span className={styles.pickedSystem}>{named.group}</span>
          <strong>{named.label}</strong>
        </Glass>
      )}
    </main>
  );
}
