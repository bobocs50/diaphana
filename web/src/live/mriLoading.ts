// A scan on its way in from the home screen (MriSubmit.tsx): how far the body has built up again while the
// scan loads, and what the upload route says on the way. Nothing here reads a scan or says what is on it:
// the stage only loads the pictures and shows them (captain, 2026-11-29). Pure, so it can be tested.

/**
 * The cloud the body loosens to when a scan starts to load, and the most it tightens to before the scan is there.
 * The body falls well apart into its points and glides as a cloud while the read runs; what is left of it builds
 * up once the read is back (buildUpAt), so the build-up is seen (captain, 2026-11-29: "the particles building up
 * is gone, bring it back").
 */
export const CLOUD = 0.12, ALMOST = 0.35;
/** The body takes about this long to fall back to its cloud; the build-up starts after it. */
export const DISSOLVE_SECONDS = 1.6;
/** A scan that is there at once is still shown loading for this long, so the cloud never flashes. */
export const MIN_MS = 2600;
/** Past this the request is given up: the reader's own limit is two minutes (server/routes/mri_read.mjs). */
export const GIVE_UP_MS = 125_000;

/**
 * How far the body has built up `seconds` into a load nobody reports on: it rises towards ALMOST and never
 * reaches it, so there is no full bar that then waits.
 */
export function rebuildAt(seconds: number): number {
  const t = Math.max(0, seconds - DISSOLVE_SECONDS);
  return CLOUD + (ALMOST - CLOUD) * (1 - Math.exp(-t / 9));
}

/** What is known of a load on its way. */
export interface Loading {
  /** How far the body is built up, CLOUD to ALMOST, when the route says where it is; null while only time passes. */
  built: number | null;
  /** The pictures of the scan, as soon as the route has them. */
  images: string[];
  /** "3 of 8", only when the route counts. */
  count: { done: number; of: number } | null;
  /** How many seconds into the load the answer came back; left out while it is still on its way. */
  back?: number;
}
export const NOTHING_YET: Loading = { built: null, images: [], count: null };

/** How far each step of the route's own telling stands (docs/LANES.md section 5: the stream is asked for, not built). */
const share = (x: number) => CLOUD + (ALMOST - CLOUD) * x;
const AT: Record<string, number> = { received: share(0.1), region: share(0.23), images: share(0.36), loading: share(0.49), reading: share(0.49), marking: ALMOST };

const pictures = (v: unknown) => (Array.isArray(v) ? v : []).filter((u): u is string => typeof u === "string" && u.startsWith("data:image/png;base64,"));

/**
 * One step the route told, taken into what is known. A step it does not know changes nothing, and the body
 * never goes back: a late or repeated step cannot take built parts away.
 */
export function withStep(now: Loading, step: unknown): Loading {
  const s = (step ?? {}) as Record<string, unknown>;
  const name = typeof s.step === "string" ? s.step : "";
  if (!(name in AT)) return now;
  let built = AT[name], count = now.count;
  if (name === "reading") {
    const done = Number(s.done), of = Number(s.of);
    if (Number.isFinite(done) && Number.isFinite(of) && of > 0 && done >= 0) {
      count = { done: Math.min(done, of), of };
      built = AT.reading + (share(0.94) - AT.reading) * (count.done / of);
    }
  }
  const images = name === "images" ? pictures(s.images) : [];
  return { built: Math.max(now.built ?? CLOUD, built), images: images.length ? images : now.images, count };
}

/** What a scan is of, as far as its file tells: the knee reader takes .npy and .pck, the lumbar one the rest (MriSubmit.tsx FORMATS). */
export type ScanKind = "knee" | "spine";
export const scanKind = (name: string): ScanKind => (/\.(npy|pck)$/i.test(name) ? "knee" : "spine");

/** A new line of the feed comes every STEP_SECONDS while the read runs and every AFTER_SECONDS once the answer is back. */
export const STEP_SECONDS = 2.2, AFTER_SECONDS = 1.3;
/**
 * Once the answer is back: the cloud stops turning and comes round to the front for SETTLE_MS (the scene's turn
 * fades out in about that long), builds up slowly into the body over BUILD_MS, and the solid body is given
 * SOLID_MS to come up before the visit opens, so nothing is cut (captain, 2026-11-29: "and then slowly to main").
 */
export const SETTLE_MS = 1300, BUILD_MS = 2800, SOLID_MS = 900;

/** How far the body is built up `ms` into its build-up from `from`: unhurried, eased at both ends, whole at BUILD_MS. */
export function buildUpAt(from: number, ms: number): number {
  const t = Math.min(1, Math.max(0, ms / BUILD_MS));
  return from + (1 - from) * t * t * (3 - 2 * t);
}
/** The message the load opens on, before the big line goes over to the feed's steps. */
export const READING = "Reading your scan";
/** How long READING stands before the first step takes its place. */
export const READING_SECONDS = 1.8;

/**
 * What the upload route does with a scan, in its own order (server/routes/mri_read.mjs uploadOne): it takes the
 * file, renders a few of its slices, has them checked for the part of the body they show, and runs the reader:
 * the knee's scores the anterior cruciate ligament, the spine's measures the lumbar discs and ranks them.
 */
const STEPS: Record<ScanKind, readonly string[]> = {
  knee: ["Sending the scan", "Rendering the slices", "Checking it shows a knee", "Checking the anterior cruciate ligament"],
  spine: ["Sending the scan", "Rendering the slices", "Checking it shows the lower back", "Measuring the lumbar discs", "Ranking the discs"],
};
/** What the page does once the answer is back (MriSubmit.tsx pick). */
const AFTER: readonly string[] = ["Matching to the 3D body", "Opening the visit"];

/**
 * The feed under a load, `seconds` in, oldest line first. The route does not tell its steps, so they come by
 * time, in the route's order, and the last of them stands until the answer is back; the lines of what follows
 * the answer never come before it.
 */
export function feedLines(loading: Loading, seconds: number, kind: ScanKind): string[] {
  const steps = STEPS[kind];
  if (loading.back === undefined) return steps.slice(0, Math.min(steps.length, 1 + Math.floor(Math.max(0, seconds) / STEP_SECONDS)));
  const shown = steps.slice(0, Math.min(steps.length, 1 + Math.floor(loading.back / STEP_SECONDS)));
  return [...shown, ...AFTER.slice(0, Math.min(AFTER.length, 1 + Math.floor(Math.max(0, seconds - loading.back) / AFTER_SECONDS)))];
}

/**
 * How far along its own feed a load stands, 0 to 1, for the hairline under the message: the share of the feed's
 * lines that have come, the two after the answer included. It is the feed counted, not a measure of the read,
 * so it stands still on the read's last step for as long as the answer is on its way.
 */
export function feedShare(loading: Loading, seconds: number, kind: ScanKind): number {
  return feedLines(loading, seconds, kind).length / (STEPS[kind].length + AFTER.length);
}

/** How the route answered in the end: its answer as JSON, or its own sentence of what went wrong. */
export type Answer = { ok: true; json: unknown } | { ok: false; message: string; images: string[] };

const message = (json: unknown) => {
  const e = (json as { error?: { message?: unknown } } | null)?.error;
  return typeof e?.message === "string" ? e.message : "";
};

/**
 * Reads the route's answer. A plain JSON answer is the whole of it. A newline-delimited one tells its steps
 * on the way (`onStep`) and ends in a line `{"step":"done", ...the answer}` or `{"step":"error","error":{"message"}}`.
 */
export async function readAnswer(res: Response, onStep: (step: unknown) => void): Promise<Answer> {
  const failed = (json: unknown): Answer => ({ ok: false, message: message(json) || "The scan could not be loaded.", images: pictures((json as { images?: unknown } | null)?.images) });
  if (!/ndjson/i.test(res.headers.get("Content-Type") ?? "") || !res.body) {
    const json = (await res.json().catch(() => null)) as unknown;
    return res.ok && json ? { ok: true, json } : failed(json);
  }
  const reader = res.body.getReader(), text = new TextDecoder();
  let kept = "", last: Answer | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    let step: Record<string, unknown>;
    try { step = JSON.parse(line) as Record<string, unknown>; } catch { return; }
    if (step.step === "done") last = { ok: true, json: step.answer ?? step };
    else if (step.step === "error") last = failed(step);
    else onStep(step);
  };
  for (;;) {
    const { done, value } = await reader.read();
    kept += text.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = kept.split("\n");
    kept = done ? "" : lines.pop() ?? "";
    lines.forEach(take);
    if (done) break;
  }
  return last ?? failed(null);
}

/**
 * What the big line of a load says `seconds` in, and the line before it (oldest first, at most two): READING, then
 * each step of the feed in its place, where people look (captain, 2026-11-29). The older one fades out as the newer
 * fades in.
 */
export function headlines(loading: Loading, seconds: number, kind: ScanKind): string[] {
  if (seconds < READING_SECONDS && loading.back === undefined) return [READING];
  return [READING, ...feedLines(loading, seconds, kind)].slice(-2);
}
