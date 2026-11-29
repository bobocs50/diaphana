// The patient's address of a visit (Artem's bug, 2026-11-29): the take-home lived only in the doctor's tab, so
// the same address opened on a phone landed on the menu. The stage now saves what the take-home is drawn from
// when the visit is finished, and `?visit=<visitId>` brings it back on any device once the code is entered
// (server/routes/takehome.mjs). The code goes in a request body, never in the address.
import type { RouteFindings } from "./api";
import type { MriRead } from "./mri";
import type { Choice } from "./treatment";
import type { Trigger } from "./liveAnimation";
import type { Visit } from "./visit";

/** What the take-home is drawn from: the doctor's side of the visit, as it stood when the visit was finished. */
export interface TakeHome<Turn = unknown> {
  visit: Visit;
  route: RouteFindings | null;
  choice: Choice | null;
  /** Every option named in the visit, in the order discussed, `choice` being the last; absent in older saves (spine/useSpineVisit.ts). */
  choices?: Choice[];
  turns: Turn[];
  mriRead: MriRead | null;
  trigger: Trigger | null;
}

const VISIT_ID = /^stage-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The visit the address asks for, or null when it asks for none (or for something that is not a visit). */
export function visitInAddress(search: string): string | null {
  const id = new URLSearchParams(search).get("visit");
  return id && VISIT_ID.test(id) ? id : null;
}

/** The same address with the visit put in, or taken out with null; every other parameter (?demo) stays. */
export function addressWith(href: string, visitId: string | null): string {
  const url = new URL(href);
  if (visitId) url.searchParams.set("visit", visitId);
  else url.searchParams.delete("visit");
  return url.pathname + url.search + url.hash;
}

/**
 * Saves the take-home under the visit and its code. The first save hands back the visit's write token, which
 * only this browser holds: a later save of the same visit needs it, the patient's code never writes. Answers
 * the token to keep (the one given, or the new one), or null when the server did not keep the take-home.
 */
export async function saveTakeHome<Turn>(visitId: string, code: string, takeHome: TakeHome<Turn>, writeToken: string | null): Promise<string | null> {
  try {
    const r = await fetch("/api/takehome", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitId, code, takeHome, ...(writeToken ? { writeToken } : {}) }) });
    if (!r.ok) return null;
    const answer = (await r.json()) as { writeToken?: string };
    return answer.writeToken ?? writeToken;
  } catch {
    return null;
  }
}

/** The visit's take-home for this code, or why it did not open. */
export async function openTakeHome<Turn>(visitId: string, code: string): Promise<{ takeHome: TakeHome<Turn> } | { error: "wrong" | "missing" | "shut" | "offline" }> {
  try {
    const r = await fetch("/api/takehome/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitId, code }) });
    if (r.ok) return { takeHome: ((await r.json()) as { takeHome: TakeHome<Turn> }).takeHome };
    return { error: r.status === 403 ? "wrong" : r.status === 404 ? "missing" : r.status === 429 ? "shut" : "offline" };
  } catch {
    return { error: "offline" };
  }
}
