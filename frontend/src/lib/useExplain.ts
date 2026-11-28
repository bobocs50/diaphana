import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import type { Picture, PictureStatus, Plan } from "../api/types";

export interface Slot {
  // The editable copy the user changes; posted as-is on Redraw.
  picture: Picture;
  status: PictureStatus | null;
  // Only the newest job for a picture may write its status, so a slow old job
  // cannot overwrite a redraw.
  jobId: string | null;
}

export interface Problem {
  message: string;
  retry: () => void;
}

export type Phase = "idle" | "planning" | "ready";

const POLL_MS = 1000;
const TERMINAL = new Set(["done", "error"]);

function friendly(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return "Something went wrong while talking to the server.";
}

// Polling returns fresh objects every second; reusing the old one when nothing
// visible changed keeps the cards and the 3D canvas from re-rendering.
function sameStatus(a: PictureStatus | null, b: PictureStatus): boolean {
  if (!a) return false;
  return (
    a.status === b.status &&
    a.svg_id === b.svg_id &&
    a.svg_url === b.svg_url &&
    a.photo_url === b.photo_url &&
    a.glb_url === b.glb_url &&
    a.error === b.error &&
    a.started_at === b.started_at &&
    a.mock === b.mock &&
    a.timings?.total_s === b.timings?.total_s &&
    (a.manifest?.length ?? -1) === (b.manifest?.length ?? -1) &&
    JSON.stringify(a.check ?? null) === JSON.stringify(b.check ?? null) &&
    JSON.stringify(a.layout ?? null) === JSON.stringify(b.layout ?? null)
  );
}

function placeholder(p: Picture, mock: boolean): PictureStatus {
  return {
    id: p.id, kind: p.kind, request: p.request, purpose: p.purpose, make_3d: p.make_3d,
    status: "queued", svg_id: "", svg_url: null, photo_url: null, glb_url: null,
    manifest: null, error: null, mock, cached: false, started_at: null,
    timings: { draw_s: null, check_s: null, build_s: null, total_s: null }, check: null, layout: null,
  };
}

export function useExplain() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [plan, setPlan] = useState<{ topic: string; mock: boolean; order: string[] } | null>(null);
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const pollers = useRef(new Map<string, AbortController>());

  const stopAll = useCallback(() => {
    pollers.current.forEach((c) => c.abort());
    pollers.current.clear();
  }, []);
  useEffect(() => stopAll, [stopAll]);

  // targets[i] is the slot picture i of this job writes to; a redraw job has one
  // picture and maps it to the redrawn slot even if the server renumbers it.
  const poll = useCallback((jobId: string, targets: string[]) => {
    pollers.current.get(jobId)?.abort();
    const ctrl = new AbortController();
    pollers.current.set(jobId, ctrl);
    let failures = 0;

    const tick = async () => {
      if (ctrl.signal.aborted) return;
      try {
        const job = await api.getJob(jobId, ctrl.signal);
        failures = 0;
        if (ctrl.signal.aborted) return;
        let owned = 0;
        let open = 0;
        setSlots((prev) => {
          let next = prev;
          job.pictures.forEach((ps, i) => {
            const target = targets.length === 1 ? targets[0] : targets.includes(ps.id) ? ps.id : targets[i];
            const slot = target ? prev[target] : undefined;
            if (!slot || slot.jobId !== jobId || sameStatus(slot.status, ps)) return;
            if (next === prev) next = { ...prev };
            next[target] = { ...slot, status: ps };
          });
          return next;
        });
        for (const t of targets) {
          const s = slotsRef.current[t];
          if (s?.jobId === jobId) owned++;
        }
        open = job.pictures.filter((p) => !TERMINAL.has(p.status)).length;
        if (job.status === "done" || open === 0 || owned === 0) {
          pollers.current.delete(jobId);
          return;
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        // A single dropped request is normal on hackathon Wi-Fi; only speak up after a few.
        if (++failures < 3) {
          setTimeout(tick, POLL_MS * failures);
          return;
        }
        pollers.current.delete(jobId);
        setProblem({
          message: `Lost touch with the drawing service. ${friendly(e)}`,
          retry: () => {
            setProblem(null);
            poll(jobId, targets);
          },
        });
        return;
      }
      setTimeout(tick, POLL_MS);
    };
    tick();
  }, []);

  const startJob = useCallback(
    async (p: Plan, targets: string[]) => {
      const { job_id } = await api.createJob(p);
      setSlots((prev) => {
        const next = { ...prev };
        for (const t of targets) if (next[t]) next[t] = { ...next[t], jobId: job_id };
        return next;
      });
      // setSlots above must land before the first poll checks ownership.
      slotsRef.current = Object.fromEntries(
        Object.entries(slotsRef.current).map(([k, v]) => [k, targets.includes(k) ? { ...v, jobId: job_id } : v]),
      );
      poll(job_id, targets);
    },
    [poll],
  );

  const explain = useCallback(
    async (text: string) => {
      stopAll();
      setProblem(null);
      setPhase("planning");
      setPlan(null);
      setSlots({});
      let p: Plan;
      try {
        p = await api.plan(text, "en");
      } catch (e) {
        setPhase("idle");
        setProblem({ message: friendly(e), retry: () => explain(text) });
        return;
      }
      const order = p.pictures.map((x) => x.id);
      const initial: Record<string, Slot> = {};
      for (const pic of p.pictures) initial[pic.id] = { picture: { ...pic }, status: placeholder(pic, p.mock), jobId: null };
      slotsRef.current = initial;
      setSlots(initial);
      setPlan({ topic: p.topic, mock: p.mock, order });
      setPhase("ready");
      try {
        await startJob(p, order);
      } catch (e) {
        setProblem({ message: `The plan is ready, but drawing could not start. ${friendly(e)}`, retry: () => startJob(p, order) });
      }
    },
    [startJob, stopAll],
  );

  const editPicture = useCallback((id: string, patch: Partial<Picture>) => {
    setSlots((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], picture: { ...prev[id].picture, ...patch } } } : prev));
  }, []);

  const redraw = useCallback(
    async (id: string) => {
      const slot = slotsRef.current[id];
      if (!slot || !plan) return;
      const pic = slot.picture;
      setSlots((prev) => ({ ...prev, [id]: { ...prev[id], status: placeholder(pic, plan.mock) } }));
      try {
        await startJob({ topic: plan.topic, mock: plan.mock, pictures: [pic] }, [id]);
      } catch (e) {
        setSlots((prev) => ({
          ...prev,
          [id]: { ...prev[id], status: { ...placeholder(pic, plan.mock), status: "error", error: friendly(e) } },
        }));
      }
    },
    [plan, startJob],
  );

  return { phase, plan, slots, problem, explain, editPicture, redraw, dismissProblem: () => setProblem(null) };
}
