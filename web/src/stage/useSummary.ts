import { useEffect, useState } from "react";
import { summaryFor, type VisitInput } from "./api";
import type { Summary } from "./slides";

/** The model may take its time; past this the report stops waiting and shows what it already has. */
const WAIT_MS = 30_000;

/**
 * The visit's summary, asked for once per transcript while the report is open. `loading` is true until
 * the server has answered or given up; `summary` is null when there is none to show.
 */
export function useSummary(active: boolean, visit: VisitInput): { loading: boolean; summary: Summary | null } {
  const key = `${visit.visitId}\n${visit.transcript}`;
  const [done, setDone] = useState<{ key: string; summary: Summary | null } | null>(null);
  const wanted = active && visit.transcript !== "";
  const fresh = done?.key === key;
  const { visitId, transcript, region, segments } = visit;
  useEffect(() => {
    if (!wanted || fresh) return;
    const ctrl = new AbortController();
    const settle = (summary: Summary | null) => setDone({ key: `${visitId}\n${transcript}`, summary });
    const timer = window.setTimeout(() => {
      ctrl.abort();
      settle(null);
    }, WAIT_MS);
    void summaryFor({ visitId, transcript, region, segments }, ctrl.signal).then((summary) => {
      if (ctrl.signal.aborted) return;
      window.clearTimeout(timer);
      settle(summary);
    });
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // `segments` is the transcript again with its times, so the transcript stands for it here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, fresh, visitId, transcript, region]);
  return { loading: wanted && !fresh, summary: fresh ? done.summary : null };
}
