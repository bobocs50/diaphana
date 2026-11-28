import { useCallback, useEffect, useRef } from "react";
import { poseMoved, type RecChange, type RecLine, type RecPose, type RecRoute, type Recording } from "./recording";
import type { SketchMark } from "./sketch";
import type { Bubble } from "./visit";

/** What the stage looks like right now, as far as a recording keeps it. `step` is null outside the visit's two steps. */
export interface Recorded {
  step: "mark" | "live" | null;
  bubbles: readonly Bubble[];
  marked: readonly SketchMark[];
  route: RecRoute | null;
  hidden: readonly string[];
  apart: number;
}

interface Store { start: number | null; lines: RecLine[]; changes: RecChange[]; last: Record<string, string>; pose: RecPose | null }
const fresh = (): Store => ({ start: null, lines: [], changes: [], last: {}, pose: null });
/** How often the camera is looked at, and how far it must have moved to be worth a note, in metres. */
const CAMERA_EVERY_MS = 300;
const CAMERA_MOVED = 0.004;

/**
 * Keeps the live visit as it happens: every sentence, mark, switch, pull-apart and camera move with its
 * moment, from the first step of the visit on. It only writes down what the stage did; it changes nothing.
 * `take()` gives the recording so far (null before the visit began), `reset()` forgets it.
 */
export function useRecorder(now: Recorded, pose: () => RecPose | null, sample: boolean): { take: () => Recording | null; reset: () => void } {
  const store = useRef<Store>(fresh());
  const on = now.step !== null;
  const clock = () => +(((performance.now() - (store.current.start ?? performance.now())) / 1000).toFixed(3));
  const note = (key: RecChange["key"], value: unknown) => {
    const s = store.current, text = JSON.stringify(value);
    if (s.last[key] === text) return;
    s.last[key] = text;
    s.changes.push({ at: clock(), key, value } as RecChange);
  };
  // The effects below run in this order, so the clock is started before the first note is taken.
  useEffect(() => {
    if (on && store.current.start === null) store.current.start = performance.now();
  }, [on]);
  const said = now.bubbles.length;
  useEffect(() => {
    const s = store.current;
    if (!on) return;
    // Fewer sentences than were kept: the visit was started over, and so is its recording.
    if (said < s.lines.length) {
      store.current = { ...fresh(), start: performance.now() };
      return;
    }
    for (const b of now.bubbles.slice(s.lines.length)) s.lines.push({ at: clock(), id: b.id, text: b.text, said: b.at });
  });
  // After every render: `note` compares with what it wrote last, so only a real change is written down.
  useEffect(() => {
    if (!on) return;
    note("step", now.step);
    note("marked", now.marked);
    note("route", now.route);
    note("hidden", now.hidden);
    note("apart", +now.apart.toFixed(2));
  });
  const live = now.step === "live";
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => {
      const s = store.current, at = pose();
      if (!at || (s.pose && poseMoved(s.pose, at) < CAMERA_MOVED)) return;
      s.pose = at;
      s.changes.push({ at: clock(), key: "pose", value: { at: at.at.map((v) => +v.toFixed(4)), look: at.look.map((v) => +v.toFixed(4)) } });
    }, CAMERA_EVERY_MS);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pose` reads a ref; a new function each render must not restart the interval
  }, [live]);
  const take = useCallback((): Recording | null => {
    const s = store.current;
    if (s.start === null) return null;
    const last = Math.max(0, ...s.lines.map((l) => l.at), ...s.changes.map((c) => c.at));
    return { sample, duration: +(last + 2).toFixed(3), lines: s.lines.map((l) => ({ ...l })), changes: s.changes.map((c) => ({ ...c })) as RecChange[] };
  }, [sample]);
  const reset = useCallback(() => {
    store.current = fresh();
  }, []);
  return { take, reset };
}
