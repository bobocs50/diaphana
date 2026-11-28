import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Glass } from "../kit";
import { ATLAS, KNEE_IDS, SYSTEM_LOOK, partOf, regionFor } from "../body3d/atlas";
import type { KneeMode } from "../body3d/kneeDrag/drag";
import { StageBody, type Anchor, type MarkKind, type Part, type Picked, type StageBodyHandle } from "../body3d/StageBody";
import { useSpeech } from "../live/useSpeech";
import { useMicLevel } from "./useMicLevel";
import { answerFor, howItHappened, routeFindings, sourcesFor, type RouteFindings } from "./api";
import { actionFor, boardOfAnswer, boardOfSample, boardOfTopic, boardOfVisit, stepParts, type Explainer } from "./board";
import type { Deck } from "./ReportPhase";
import { HomeLight } from "./HomeLight";
import { DragKnee } from "./DragKnee";
import { LivePhase, type AnimState, type LivePart, type TreatmentView } from "./LivePhase";
import { loadMriCase, preReadMri, readMri, type MriCase, type MriPreRead, type MriRead } from "./mri";
import { INITIAL, reduce, regionOpen } from "./machine";
import { OpenPhase } from "./OpenPhase";
import { ProfilePhase } from "./ProfilePhase";
import { ReportPhase } from "./ReportPhase";
import { SAMPLES, SAMPLE_QUESTIONS, SAMPLE_SCRIPT, SAMPLE_VISIT, SAMPLE_VISIT_CODE, isSampleVisit, sampleExplanation } from "./sample";
import { StageApiContext, createTapHub, type StageApi } from "./stageApi";
import { digestOf, segmentsOf, wordsOf, type Topic } from "./summary";
import { pictureOf, treatmentFor, treatmentFromText, type Choice, type Played } from "./treatment";
import { ACL, BETWEEN_SECONDS, STEP_ANIMATION_SECONDS, animatedSteps, problemAnimation, treatmentToPlay } from "./liveAnimation";
import { SHOW_SECONDS } from "../body3d/kneeDrag/drag";
import { motionSeconds } from "../body3d/motions";
import { useSummary } from "./useSummary";
import { VisitMenu } from "./VisitMenu";
import { VoiceBand } from "./VoiceBand";
import { EMPTY_VISIT, diagnosisOf, findingsOf, mergeFindings, sampleAnswer, samplePlan, suggestionsFor, transcriptOf, whatIs, type Asked, type BoardStep, type Finding, type Source, type Visit } from "./visit";
import type { Tab } from "./TakeHome";
import home from "./Home.module.css";
import styles from "./Stage.module.css";
// The F13 knee drawing the team drew on 28 Nov, read from samples/ so there is one copy (vite.config.ts allows '..').
import kneeDrawing from "../../../samples/knee-labelled.svg?raw";

/** The sample visit plays a little faster than it was spoken, so a demo does not wait. */
const SAMPLE_PACE = 0.55;
/** A flight to a board takes this long: unhurried, and over before the pen has finished (docs/FRONTEND.md 4, camera 900-1800 ms). */
const GLIDE_SECONDS = 1.2;
/** Below this width the stage is one column and nothing stands beside the body. */
const NARROW = 900;
/**
 * How far the picture moves left in the take-home, as a share of the stage's width: into the middle of what
 * the right column leaves free. The column's width is TakeHome.module.css's: about half the row for the
 * deck, two thirds for the visit's page.
 */
function reportShift(width: number, tab: Tab): number {
  const row = width - 2 * 56 - 28;
  const column = tab === "explore" ? Math.min(0.48 * row, 660) : Math.min(0.64 * row, 900);
  return -(column + 56 + 12) / (2 * width);
}
/** The sample visit's sentences as the transcript holds them. */
const SAMPLE_BUBBLES = SAMPLE_SCRIPT.map((line, id) => ({ id, ...line }));
/** One explanation in the deck: the visit's own, a topic of it, or an answer to a question. */
interface Turn { id: number; kind: "visit" | "topic" | "asked" | "happened"; explainer: Explainer }
/** The slide of how it happened: its key tells the knee to play the injury movement instead of reading the words for one. */
const HAPPENED_KEY = "how-it-happened";

// The whole product is this one stage (docs/FRONTEND.md 2): the field and the body stay, the phase changes
// what stands around them. No routes, no links.
/** Longer than the injury movement with its camera turns: after it the visit goes on without the knee's word. */
const INJURY_WAIT_SECONDS = 10;

export function Stage() {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const [visit, setVisit] = useState<Visit>(EMPTY_VISIT);
  const [route, setRoute] = useState<RouteFindings | null>(null);
  // One id per stage session, so the server can ground answers in what it was told about this visit.
  const [visitId] = useState(() => `stage-${crypto.randomUUID()}`);
  const [playing, setPlaying] = useState(false);
  // The take-home's page. It opens on Explore, in the knee; the visit's own page stands before the whole body.
  const [tab, setTab] = useState<Tab>("explore");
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
  // The slide the deck shows: which turn it draws (null with `waiting` while an answer is on its way), and
  // which of its boxes is the newest on it.
  const [board, setBoard] = useState<{ turn: number | null; explainer: Explainer | null; waiting: string | null; step: number } | null>(null);
  // The damaged structure shown as a healthy one looks, instead of as it is: only a box of a board asks for it.
  const [healthy, setHealthy] = useState(false);
  // Where the camera was sent for the slide, and the structures the knee shows alone for it.
  const [focus, setFocus] = useState<{ parts: Picked[]; key: number; seconds: number; beside?: number } | null>(null);
  const [spot, setSpot] = useState<string[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [width, setWidth] = useState(() => window.innerWidth);
  // Counts the report's sessions, so an answer that comes back after the patient has left is dropped.
  const session = useRef(0);
  const serial = useRef(0);
  // The home screen plays its opening once; after a visit it is simply there again.
  const [returned, setReturned] = useState(false);
  const [mri, setMri] = useState<MriCase | null>(null);
  const [mriRead, setMriRead] = useState<MriRead | null>(null);
  // What happens next (D-028 chapter 3): the treatment the doctor named (or the one shown when none was),
  // its steps from the server, and the animated step that is up.
  const [choice, setChoice] = useState<Choice | null>(null);
  const [played, setPlayed] = useState<{ of: Choice; steps: Played | null } | null>(null);
  const [stepAt, setStepAt] = useState(0);
  // The live visit's two parts (D-030): the problem, then the treatment. Each plays its animation once on
  // the doctor's word and can be played again; the knee can always be dragged and clicked.
  const [part, setPart] = useState<LivePart>("problem");
  const partRef = useRef<LivePart>("problem");
  const [anim, setAnim] = useState<AnimState>("idle");
  const [problemMode, setProblemMode] = useState<KneeMode>("healthy");
  const [view, setView] = useState<TreatmentView>("steps");
  const [showMove, setShowMove] = useState(0);
  // How it happened (D-032): counts the plays of the injury movement, and what follows one.
  const [injury, setInjury] = useState(0);
  const afterInjury = useRef<"problem" | "told">("told");
  const causePlayed = useRef("");
  // What was told about it, for the trigger's sentence; and, once the injury has been shown in the visit, the
  // sentences it goes home with (null until then: what was not shown is not in the take-home).
  const causeTrigger = useRef<string | null>(null);
  const [happened, setHappened] = useState<BoardStep[] | null>(null);
  const animTimers = useRef<number[]>([]);
  // The part the doctor clicked: every sentence said from then on is pinned to it (D-025).
  const [current, setCurrent] = useState<string | null>(null);
  const currentRef = useRef<string | null>(null);
  const pinTo = (id: string | null) => {
    currentRef.current = id;
    setCurrent(id);
  };
  const [preRead, setPreRead] = useState<MriPreRead | null>(null);
  const [sampleAt, setSampleAt] = useState(0);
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
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);

  // The treatment that is up, also where a sentence that has just been said can read it.
  const choiceRef = useRef<Choice | null>(null);
  const pick = useCallback((next: Choice | null) => {
    choiceRef.current = next;
    setChoice(next);
    setStepAt(0);
    // A treatment named while the treatment plays is played instead, from its start.
    if (next && partRef.current === "treatment") {
      setView("steps");
      setAnim("playing");
    }
  }, []);
  const say = useCallback((text: string, at?: number) => {
    const pinned = currentRef.current;
    setVisit((v) => ({ ...v, bubbles: [...v.bubbles, { id: v.bubbles.length, at: at ?? clockRef.current, text, ...(pinned ? { parts: [pinned] } : {}) }] }));
    // A sentence that names a treatment starts it, as if the doctor had pressed its button: the steps load,
    // begin at the first and move on by themselves. Plain rules, read once per sentence (treatment.ts).
    // Naming the treatment that is already up again does not start its steps over.
    const up = choiceRef.current;
    const heardOf = treatmentFromText(text, up);
    const named = heardOf && treatmentToPlay(heardOf);
    if (named && (named.treatment !== up?.treatment || named.variant !== up?.variant)) pick(named);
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
    setVisit(EMPTY_VISIT);
    setTurns([]);
    setRoute(null);
    pick(null);
    setPlayed(null);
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
      if (!ctrl.signal.aborted) setMri(c && (c.slices.length || c.readerSample) ? c : null); // a scan may have no pictures to show and still be read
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
  // The sample visit is a whole take-home on its own (sample.ts): played to the end, stopped on the way or
  // not played at all, the take-home tells all of it, so a demo never opens on an empty page.
  // Maria's knee visit only: the second sample patient has no ready-made take-home.
  // The ready-made take-home is Maria's alone: it is about her case and nothing else.
  const sampleOn = useMemo(() => patient.id === "knee" && isSampleVisit(visit.bubbles), [patient.id, visit.bubbles]);
  const said = useMemo(() => (phase === "report" && sampleOn ? SAMPLE_BUBBLES : visit.bubbles), [phase, sampleOn, visit.bubbles]);
  const transcript = transcriptOf(said);
  // A whole-body answer of the route comes back as findings of the body pack (D-026).
  const findings = useMemo(() => findingsOf(transcript, route?.marks, route?.pack === "body" || !onKnee ? "body" : "knee"), [transcript, route, onKnee]);
  useEffect(() => {
    if (!transcript || phase !== "live") return;
    const ctrl = new AbortController();
    const id = window.setTimeout(() => {
      void routeFindings(visitId, transcript, patient.regionId, ctrl.signal).then((r) => {
        if (!r || ctrl.signal.aborted) return;
        setRoute(r);
        setVisit((v) => ({ ...v, facts: r.facts }));
        // Someone told how it happened: the knee shows it, once for each telling (D-032).
        if (r.cause && r.cause.text !== causePlayed.current) {
          causePlayed.current = r.cause.text;
          causeTrigger.current = r.cause.trigger;
          toldRef.current();
        }
      });
    }, 600);
    return () => {
      window.clearTimeout(id);
      ctrl.abort();
    };
  }, [transcript, phase, visitId, patient.regionId]);
  // The report's first message is the server's summary of the visit, asked for when the report opens.
  const segments = useMemo(() => segmentsOf(said), [said]);
  const { loading: summaryLoading, summary } = useSummary(phase === "report", { visitId, transcript, region: patient.regionId, segments });
  useEffect(() => {
    const on = () => setWidth(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const shownVisit = useMemo<Visit>(() => ({ ...visit, bubbles: said, findings: mergeFindings(mriRead?.findings ?? [], findings) }), [visit, said, mriRead, findings]);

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
  // What the scan gave before anyone spoke: what its report names, and under that the AI pre-read's places to
  // look. A word of the report, and later of the doctor, on the same structure replaces the pre-read (D-027).
  const fromScan = useMemo(() => mergeFindings((preRead?.items ?? []).filter((p) => p.rank === 1 || p.flagged), mriRead?.findings ?? []), [preRead, mriRead]);
  const elsewhere = useMemo<Finding[]>(() => {
    if (phase === "menu") return [];
    const said = phase === "live" || phase === "open" || phase === "report" ? findings.filter((f) => f.pack === "body") : [];
    return mergeFindings(fromScan.filter((f) => f.pack === "body"), said);
  }, [findings, fromScan, phase]);
  const onBody = elsewhere.length > 0;
  // Only the menu shows the whole solid person. From the profile on the region is what matters: the body is
  // a see-through x-ray round it and the detailed pack stands solid in its place.
  const region = phase === "menu" || onBody ? null : regionFor(patient.side, patient.region);
  const zoomed = !!region && regionOpen(phase, tab !== "explore");
  // The 3D starts from what the MRI report names; from the live visit on, what the doctor says is added to
  // it and has the last word on a structure both name. Marks elsewhere on the body stand alone.
  const onProfile = phase === "profile";
  const shownFindings = useMemo(() => (phase === "menu" ? [] : onBody ? elsewhere : onProfile ? fromScan : mergeFindings(fromScan, findings)), [phase, onProfile, onBody, elsewhere, fromScan, findings]);
  // Around marks on the whole body: the structures the transcript route asked to keep, else the scan's own region.
  const bodyContext = route?.pack === "body" && route.context.length ? route.context : mriRead?.context.length ? mriRead.context : preRead?.context;
  // The treatment's steps, once they are the ones of the choice that is up, and the picture of the step shown.
  const treating = phase === "live" && part === "treatment" && !!region && !onBody && choice !== null;
  const steps = treating && played?.of === choice ? played.steps : null;
  // Only the steps that draw, take away or move something are animated (liveAnimation.ts).
  const animIdx = useMemo(() => (steps ? animatedSteps(steps.steps) : []), [steps]);
  const picture = useMemo(() => (steps && animIdx.length ? pictureOf(steps.steps, animIdx[Math.min(stepAt, animIdx.length - 1)]) : null), [steps, animIdx, stepAt]);
  // The problem to show, from what the visit calls damaged (the transcript route's marks and the MRI).
  const damagedIds = useMemo(() => shownFindings.filter((f) => f.pack === "knee" && f.kind === "damaged").map((f) => f.id), [shownFindings]);
  const problem = useMemo(() => problemAnimation(damagedIds), [damagedIds]);
  // What a treatment step is about is lit in the colour of a part worth pointing at; the doctor's own mark on it stays.
  // The part the doctor clicked is red, like a damaged one: it is what the talk is about.
  const marks = useMemo(() => ({ ...Object.fromEntries((picture?.lit ?? []).map((id) => [id, "important"] as [string, MarkKind])), ...Object.fromEntries(shownFindings.filter((f) => f.pack === "knee").map((f) => [f.id, f.kind] as [string, MarkKind])), ...(phase === "live" && current ? { [current]: "damaged" as MarkKind } : {}) }), [shownFindings, picture, phase, current]);
  const bodyMarks = useMemo(() => Object.fromEntries(elsewhere.map((f) => [f.id, f.kind] as [string, MarkKind])), [elsewhere]);
  // While the menu's "Case" row is focused, the case shows on the body: a ring on the knee it is about
  // (D-017), and nothing else. Of the bones the region names, the kneecap is the one that sits on the joint.
  const caseBone = phase === "menu" && state.menuRow === "case" ? regionFor(patient.side, patient.region)?.bodyParts.find((id) => id.endsWith("_patella")) : undefined;
  const caseAnchor: Anchor[] = caseBone
    ? [{ key: "case", pack: "body", id: caseBone, content: <i className={home.kneeRing} aria-hidden="true" /> }]
    : [];
  // A label stands beside each mark, except beside the deck: the slide names what it is about.
  const anchors: Anchor[] = phase === "report" && tab === "explore"
    ? []
    : zoomed || onBody
    ? shownFindings.map((f) => ({
        key: f.id, pack: f.pack, id: f.id,
        content: (
          <div className={styles.markerLabel} data-kind={f.kind}>
            <strong>{f.label}</strong>
            {/* Without a model the route's note is only the name the doctor used, which the label already says. */}
            <span>{f.preRead ? "AI pre-read · for the doctor to confirm" : onProfile ? (f.kind === "damaged" ? "From your MRI report" : "Named in your MRI report") : (f.note.toLowerCase() !== f.label.toLowerCase() && f.note) || (f.kind === "damaged" ? "The problem" : "Named in the visit")}</span>
            <i className={styles.leader} aria-hidden="true" />
          </div>
        ),
      }))
    : caseAnchor;
  // The route says which structures to keep around the marks; they stay even when their group is hidden.
  const keep = onProfile ? mriRead?.context : route?.pack === "body" ? undefined : route?.context;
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
  // The new ligament can be dragged once a reconstruction is up.
  const canDrag = choice?.treatment === "acl-reconstruction";
  // The draggable knee stands in the problem part when the problem is the ACL, and in the treatment part
  // when the new ligament is shown holding.
  const dragOn = phase === "live" && !!region && !onBody && (part === "problem" ? problem.kind === "drag" : view === "drag" && canDrag);
  const kneeMode: KneeMode = part === "problem" ? problemMode : "graft";
  const clearTimers = () => {
    animTimers.current.forEach((t) => window.clearTimeout(t));
    animTimers.current = [];
  };
  // The problem: the knee drag healthy, then torn with the ACL lit (the shin slides forward and twists); or
  // the stage's movement of the damaged structure when the visit is about something else.
  const playProblem = () => {
    clearTimers();
    setAnim("playing");
    if (problem.kind === "motion") {
      pinTo(problem.part);
      bodyRef.current?.playMotion(problem.motion);
      animTimers.current = [window.setTimeout(() => setAnim("done"), (motionSeconds(problem.motion) + BETWEEN_SECONDS) * 1000)];
      return;
    }
    // The healthy knee holds; then how it happened, which tears the ACL; then the same pull on the torn knee.
    setProblemMode("healthy");
    setShowMove((n) => n + 1);
    afterInjury.current = "problem";
    animTimers.current = [window.setTimeout(startInjury, (SHOW_SECONDS + BETWEEN_SECONDS) * 1000)];
  };
  // A knee that never reports the end (it did not load) must not leave the visit waiting on it.
  const startInjury = () => {
    setInjury((n) => n + 1);
    const mine = session.current;
    setHappened((had) => had ?? []);
    void howItHappened(causeTrigger.current).then((steps) => { if (session.current === mine && steps.length) setHappened(steps); });
    animTimers.current = [window.setTimeout(() => injuryDoneRef.current(), INJURY_WAIT_SECONDS * 1000)];
  };
  // The injury movement has ended with the ligament torn. Inside "Show the problem" the torn knee is pulled
  // next; told on its own, the knee simply stays torn and the button is as it was.
  const injuryDone = () => {
    clearTimers();
    setProblemMode("torn");
    if (!currentRef.current) pinTo(ACL);
    if (afterInjury.current === "problem") {
      setShowMove((n) => n + 1);
      animTimers.current = [window.setTimeout(() => setAnim("done"), (SHOW_SECONDS + BETWEEN_SECONDS) * 1000)];
    } else setAnim((a) => (a === "playing" ? "idle" : a));
  };
  // Told out loud before or after the problem was shown: the injury alone, unless an animation is running.
  const toldRef = useRef(() => {});
  const injuryDoneRef = useRef(injuryDone);
  useEffect(() => {
    injuryDoneRef.current = injuryDone;
    toldRef.current = () => {
      if (partRef.current !== "problem" || !dragOn || anim === "playing") return;
      clearTimers();
      afterInjury.current = "told";
      if (anim === "idle") setAnim("playing");
      setProblemMode("healthy");
      startInjury();
    };
  });
  // The treatment: what the doctor named, or the reconstruction, step by step in the stage's knee.
  const playTreatment = () => {
    clearTimers();
    setPart("treatment");
    partRef.current = "treatment";
    setPicked(null);
    setView("steps");
    setStepAt(0);
    setAnim("playing");
    if (!choiceRef.current) pick(treatmentToPlay(null));
  };
  const backToProblem = () => {
    clearTimers();
    setPart("problem");
    partRef.current = "problem";
    setView("steps");
    setAnim("done");
    bodyRef.current?.setCameraView([]);
  };
  // Each animated step stays long enough for its shape to grow in; after the last, a reconstruction is shown
  // holding in the same drag, then the treatment is done. Steps that did not load end it at once.
  const treatmentPlaying = anim === "playing" && part === "treatment" && phase === "live";
  const stepsMissing = treatmentPlaying && !!choice && played?.of === choice && !played.steps;
  useEffect(() => {
    if (!treatmentPlaying || view !== "steps" || (!steps && !stepsMissing)) return;
    const id = window.setTimeout(() => {
      if (steps && stepAt < animIdx.length - 1) setStepAt((n) => n + 1);
      else if (steps && canDrag) {
        setView("drag");
        setShowMove((n) => n + 1);
      } else setAnim("done");
    }, stepsMissing ? 0 : STEP_ANIMATION_SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [treatmentPlaying, view, steps, stepsMissing, stepAt, animIdx.length, canDrag]);
  useEffect(() => {
    if (!treatmentPlaying || view !== "drag") return;
    const id = window.setTimeout(() => setAnim("done"), (SHOW_SECONDS + BETWEEN_SECONDS) * 1000);
    return () => window.clearTimeout(id);
  }, [treatmentPlaying, view]);

  // The take-home's deck: the visit's own explanation first, then every topic tapped and question asked.
  // What the model did not write, the sample visit brings itself, labelled as a sample.
  const demo = phase === "report" && sampleOn;
  const digest = useMemo(() => digestOf(summary, shownVisit, demo ? SAMPLE_VISIT : null), [summary, shownVisit, demo]);
  // Whether a model has answered for this visit yet: without one the sample's ready explanations are drawn at once.
  const modelOn = route?.source === "gemini" || summary !== null;
  const deck = useMemo<Turn[]>(() => {
    const own = boardOfVisit(digest, `visit-${digest.source}`);
    // How it happened comes first, as in the visit; with no sentence from the library the slide is the movement alone.
    const first: Turn[] = happened
      ? [{ id: -1, kind: "happened", explainer: { key: HAPPENED_KEY, title: "How it happened", headline: "How it happened", steps: happened.length ? happened.slice(0, 2) : [{ text: "", partIds: [ACL] }], partIds: [ACL], source: "doctor", askDoctor: false } }]
      : [];
    return [...first, ...(own ? [{ id: 0, kind: "visit" as const, explainer: own }] : []), ...turns];
  }, [digest, turns, happened]);
  // The camera goes to the structures a slide is about and the knee shows them alone; with none named it
  // shows the whole knee.
  const frame = (ids: readonly string[]) => {
    setTab("explore");
    setSpot([...ids]);
    setFocus({ parts: ids.map((id) => ({ pack: "knee" as const, id })), key: ++serial.current, seconds: GLIDE_SECONDS });
  };
  const moving = useRef(0);
  const damagedId = shownFindings.find((f) => f.kind === "damaged" && f.pack === "knee")?.id;
  // One box of an explanation is told: its slide draws it, the camera goes to what it is about and the knee
  // shows that alone, and what its own words call for is shown: a movement of the knee, the damaged
  // structure healthy or as it is (board.ts, actionFor).
  const tell = (turn: number, explainer: Explainer, at: number) => {
    const step = explainer.steps[at];
    if (!step) return;
    const act = actionFor(step);
    setBoard({ turn, explainer, waiting: null, step: at });
    frame(stepParts(explainer, at));
    setHealthy(act.compare === "healthy");
    window.clearTimeout(moving.current);
    if (explainer.key === HAPPENED_KEY) {
      // The slide's first box replays the injury; its words are not read for a movement of their own.
      if (at === 0) moving.current = window.setTimeout(() => bodyRef.current?.playInjury(), GLIDE_SECONDS * 1000 + 200);
      return;
    }
    bodyRef.current?.endInjury();
    // The movement starts when the camera has arrived, so it is seen from where the slide sent it.
    if (act.motion) moving.current = window.setTimeout(() => api.playMotion(act.motion!), GLIDE_SECONDS * 1000 + 200);
  };
  // The patient goes through the deck a slide at a time: nothing moves on by itself.
  const toStep = (at: number) => {
    if (board?.explainer && board.turn !== null) tell(board.turn, board.explainer, Math.min(Math.max(0, at), board.explainer.steps.length - 1));
  };
  // One slide back or on, through every explanation of the deck.
  const go = (by: number) => {
    const here = deck.findIndex((t) => t.id === board?.turn);
    if (!board?.explainer || here < 0) return;
    const at = board.step + by;
    if (at >= 0 && at < board.explainer.steps.length) return tell(deck[here].id, board.explainer, at);
    const other = deck[here + by];
    if (other) tell(other.id, other.explainer, by > 0 ? 0 : other.explainer.steps.length - 1);
  };
  // What the deck shows, for the slide and its controls.
  const before = deck.slice(0, Math.max(0, deck.findIndex((t) => t.id === board?.turn))).reduce((n, t) => n + t.explainer.steps.length, 0);
  const shown: Deck = {
    explainer: board?.explainer ?? null,
    step: board?.step ?? 0,
    waitingFor: board?.waiting ?? null,
    at: board?.explainer && board.turn !== null
      ? { at: before + board.step + 1, total: deck.reduce((n, t) => n + t.explainer.steps.length, 0), illustration: actionFor(board.explainer.steps[board.step] ?? { text: "", partIds: [] }).motion !== null }
      : null,
  };

  const ask = (question: string, title = question) => {
    if (pending !== null) return;
    const mine = session.current;
    // The sample visit has explanations ready (sample.ts). With no model about, one is drawn at once; with
    // one, the model answers first and the ready one stands in if it does not.
    const ready = demo ? sampleExplanation(question) : null;
    const drawReady = (from: NonNullable<typeof ready>) => {
      const id = ++serial.current;
      const turn: Turn = { id, kind: "asked", explainer: boardOfSample({ ...from, question: title }, `turn-${id}`) };
      setVisit((v) => ({ ...v, asked: [...v.asked, { question: title, head: from.headline, body: from.steps.map((x) => x.text).join(" "), askDoctor: false, sample: true, lookAt: turn.explainer.partIds, board: null, sources: [] }] }));
      setTurns((all) => [...all, turn]);
      setPending(null);
      tell(turn.id, turn.explainer, 0);
    };
    if (ready && !modelOn) return drawReady(ready);
    // Until the route exists or answers: only the doctor's own sentences, labelled as a sample.
    const fallback = sampleAnswer(question, shownVisit);
    const lookingAt = spot[0] ?? null;
    window.clearTimeout(moving.current);
    setPending(title);
    setBoard({ turn: null, explainer: null, waiting: title, step: 0 });
    setHealthy(false);
    frame(fallback.lookAt);
    void answerFor(visitId, question, lookingAt).then((live) => {
      if (session.current !== mine) return;
      if (!live && ready) return drawReady(ready);
      // The route names the structure its answer is about; only a knee structure of the manifest is shown for it.
      const lookAt = [...new Set([...(live && KNEE_IDS.has(live.partId) ? [live.partId] : []), ...fallback.lookAt])];
      const asked: Asked = { ...(live ? { head: live.head, body: live.body, askDoctor: live.askDoctor, sample: false, board: live.board, sources: live.sources } : fallback), question: title, lookAt };
      const id = ++serial.current;
      const turn: Turn = { id, kind: "asked", explainer: boardOfAnswer(asked, `turn-${id}`) };
      setVisit((v) => ({ ...v, asked: [...v.asked, asked] }));
      setTurns((all) => [...all, turn]);
      setPending(null);
      // The newest explanation opens: its first slide is drawn at once.
      tell(turn.id, turn.explainer, 0);
    });
  };
  // A topic of the visit, tapped on its page: Explore opens and the deck draws it.
  const openTopic = (topic: Topic) => {
    const had = turns.find((t) => t.kind === "topic" && t.explainer.key === `topic-${topic.key}`);
    const turn: Turn = had ?? { id: ++serial.current, kind: "topic", explainer: boardOfTopic(topic, wordsOf(topic, said), digest.source === "summary" ? "summary" : digest.source === "demo" ? "demo" : "doctor", `topic-${topic.key}`) };
    if (!had) setTurns((all) => [...all, turn]);
    tell(turn.id, turn.explainer, 0);
  };
  // The other page of the take-home. Explore opens on the deck where it was left, or on the visit's own
  // explanation; away from it the knee closes and the body stands whole again.
  const toTab = (to: Tab) => {
    if (to === "explore") {
      const left = deck.find((t) => t.id === board?.turn) ?? deck[0];
      if (left && pending === null) return tell(left.id, left.explainer, left.id === board?.turn ? board.step : 0);
    } else {
      window.clearTimeout(moving.current);
      setFocus(null);
      setSpot([]);
      setHealthy(false);
    }
    setTab(to);
  };
  // What the ask box offers: about the slide that is up when there is one, else the questions the visit suggests.
  const offers = useMemo(() => {
    const sentence = board?.explainer?.steps[board.step]?.text;
    const part = partOf("knee", spot[0] ?? "")?.label;
    const about = [
      ...(sentence ? [{ label: "Explain this step more simply", question: `Explain this more simply: ${sentence}`.slice(0, 500) }] : []),
      ...(part ? [{ label: "What is this part?", question: whatIs(part) }] : []),
    ];
    const rest = suggestionsFor(shownVisit).filter((q) => !about.some((o) => o.question === q)).map((q) => ({ label: q, question: q }));
    // Without a model only the sample's own questions are sure of an answer: those are what is offered.
    if (demo && !modelOn) return SAMPLE_QUESTIONS.filter((q) => !shownVisit.asked.some((a) => a.question === q)).slice(0, 3).map((q) => ({ label: q, question: q }));
    return [...about, ...rest].slice(0, 3);
  }, [board, spot, shownVisit, demo, modelOn]);

  const leave = () => {
    speech.stop();
    stopSample();
    setApart(0);
    setPicked(null);
    session.current++;
    window.clearTimeout(moving.current);
    setPending(null);
    setBoard(null);
    setSpot([]);
    setHealthy(false);
    setFocus(null);
    setDraft("");
    clearTimers();
    setAnim("idle");
    setTab("explore");
  };
  const close = () => {
    leave();
    setVisit(EMPTY_VISIT);
    setTurns([]);
    setHappened(null);
    causePlayed.current = "";
    causeTrigger.current = null;
    setProblemMode("healthy");
    setSources([]);
    setRoute(null);
    pick(null);
    setPlayed(null);
    setHiddenGroups(SYSTEM_LOOK.hidden);
    clockRef.current = 0;
    setReturned(true);
    dispatch({ type: "close" });
  };
  const step = (type: "next" | "prev") => {
    leave();
    setReturned(true);
    dispatch({ type });
    // The live visit starts by itself: the microphone runs at once, and the problem part comes first when it
    // is opened from the profile. Started here, in the press, so the browser lets the microphone open.
    if (reduce(state, { type }).phase !== "live") return;
    if (state.phase === "profile") {
      setPart("problem");
      partRef.current = "problem";
      setProblemMode("healthy");
      setView("steps");
      pinTo(null);
    }
    if (speech.supported) speech.start();
    else playSample();
  };
  // Without a microphone that answers, the visit's own recording plays instead, so the stage is never silent.
  const noMic = phase === "live" && !!speech.error && !running && visit.bubbles.length === 0;
  const playRef = useRef(playSample);
  useEffect(() => {
    playRef.current = playSample;
  });
  useEffect(() => {
    if (!noMic) return;
    const id = window.setTimeout(() => playRef.current(), 0);
    return () => window.clearTimeout(id);
  }, [noMic]);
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

  // The take-home opens on Explore with the deck on the visit's own explanation: its first slide is drawn
  // as soon as the phase is there.
  const openDeck = useRef<() => void>(() => undefined);
  useEffect(() => {
    openDeck.current = () => {
      if (phase === "report" && tab === "explore" && !board && pending === null && deck[0]) tell(deck[0].id, deck[0].explainer, 0);
    };
  });
  useEffect(() => {
    if (phase !== "report") return;
    const id = window.setTimeout(() => openDeck.current(), 450);
    return () => window.clearTimeout(id);
  }, [phase]);
  // The arrow keys go through the deck, unless someone is typing or on a control that uses them.
  const turnPage = useRef(go);
  useEffect(() => {
    turnPage.current = go;
  });
  const onDeck = phase === "report" && tab === "explore";
  // A hand on the knee means "let me look": the whole knee comes back, so any part of it can be tapped. The
  // next slide shows its own structures alone again.
  const reveal = (e: { target: EventTarget }) => {
    if (e.target instanceof HTMLCanvasElement && spot.length) setSpot([]);
  };
  const letLook = onDeck ? { onPointerDownCapture: reveal } : {};
  useEffect(() => {
    if (!onDeck) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !(e.target as HTMLElement).closest("input, textarea, [role='tablist']")) turnPage.current(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDeck]);
  // The damaged structure as a healthy one looks, for as long as a slide asks for it and the knee is open.
  useEffect(() => {
    if (!damagedId || phase !== "report") return;
    const body = bodyRef.current;
    body?.setCompare(damagedId, healthy ? "healthy" : null);
    return () => body?.setCompare(damagedId, null);
  }, [damagedId, healthy, phase]);

  return (
    <main className={styles.stage} data-phase={phase} data-part={phase === "live" ? part : undefined} {...holdFrame} {...letLook}>
      <div className={styles.field} aria-hidden="true">
        <span className={styles.blobLight} />
        <span className={styles.blobDeep} />
        <span className={styles.blobTop} />
        <HomeLight on={phase === "menu"} />
      </div>
      <StageBody
        ref={bodyRef}
        className={dragOn ? `${styles.body} ${styles.bodyAway}` : styles.body}
        formed
        region={region}
        zoomed={zoomed}
        marks={marks}
        bodyMarks={onBody ? bodyMarks : undefined}
        bodyContext={onBody ? bodyContext : undefined}
        hiddenGroups={hiddenGroups}
        keep={keep}
        look={autoLook}
        focus={phase === "report" ? focus : null}
        only={phase === "report" && zoomed && spot.length ? spot : null}
        atHome={phase === "menu"}
        shift={phase === "report" && width > NARROW ? reportShift(width, tab) : 0}
        // Pulled apart only while the doctor is there to say what it shows: never in the take-home (captain, 2026-11-28).
        apart={phase === "live" && zoomed ? apart : 0}
        treatment={picture ? { implants: picture.implants, gone: picture.gone } : null}
        nudge={phase === "profile" && nudge}
        anchors={anchors}
        onPick={(p) => {
          setPicked(p);
          // In the live visit a click on a knee structure makes it what the talk is about (D-025).
          if (phase === "live" && p?.pack === "knee") pinTo(p.id);
          if (p) taps.emit(p.id, p.label);
          // In the take-home a tap on a structure writes the question about it into the ask box; the patient sends it.
          if (p && phase === "report" && tab === "explore") setDraft(whatIs(p.label));
        }}
        onHover={setHover}
      />
      {phase === "live" && region && (
        <DragKnee
          side={patient.side}
          modelUrl={ATLAS.kneeUrl}
          mode={kneeMode}
          // The new ligament is shown as itself, not in the red of the torn one it replaces.
          current={kneeMode === "graft" && current === ACL ? null : current}
          show={showMove}
          injury={injury}
          onInjuryDone={() => injuryDoneRef.current()}
          shown={dragOn}
          onPick={(id) => {
            pinTo(id);
            setPicked(id ? partOf("knee", id) ?? null : null);
          }}
        />
      )}
      {/* The voice band is not part of the live phase's panels, so it stays put while they change. */}
      <AnimatePresence>
        {phase === "live" && (
          <motion.div key="voice" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
            <VoiceBand bubbles={shownVisit.bubbles} error={speech.error} level={playing ? 0.5 : level} />
          </motion.div>
        )}
      </AnimatePresence>
      <StageApiContext value={api}>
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
            onProblem={setNudge}
            onPrev={() => step("prev")}
            onNext={() => step("next")}
          />
        )}
        {phase === "live" && (
          <LivePhase
            key="live"
            patient={patient}
            visit={onBody ? { ...shownVisit, findings: elsewhere.filter((f) => !f.preRead) } : shownVisit}
            part={part}
            anim={anim}
            onShowProblem={playProblem}
            onInjury={dragOn ? () => toldRef.current() : undefined}
            onTreatment={playTreatment}
            onReplay={part === "problem" ? playProblem : playTreatment}
            onProblem={backToProblem}
            onFinish={() => step("next")}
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
            digest={digest}
            summaryLoading={summaryLoading}
            sources={sources}
            tab={tab}
            deck={shown}
            busy={pending !== null}
            offers={offers}
            draft={draft}
            drawing={kneeDrawing}
            onTab={toTab}
            onDraft={setDraft}
            onAsk={ask}
            onTopic={openTopic}
            onGo={go}
            onStep={toStep}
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
