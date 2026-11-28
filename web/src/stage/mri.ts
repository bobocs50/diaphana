// The patient's own scan on the Profile phase: the sample case's slices and report, and what POST /api/mri
// makes of them (docs/CONTRACTS.md "MRI intake", D-022). Findings come only from the report's words, never
// from the pixels (Q-014); every id is checked against the knee pack before it reaches the 3D.
import { KNEE_IDS, partOf, type PackId } from "../body3d/atlas";
import { findingsFromText } from "../body3d/findings.js";
import type { Finding } from "./visit";

/** The sample scan the stage ships with: a real, published left-knee MRI (README "Third-party work"). */
export const SAMPLE_MRI_BASE = "/samples/mri/knee-acl-left/";

export interface MriSlice { src: string; plane: string }

export interface MriCase {
  title: string;
  slices: MriSlice[];
  /** The written findings that came with the scan; for the sample case, text we shortened from the source. */
  report: string;
  reportNote: string;
  credit: string;
  licence: string;
  licenceUrl: string;
  sample: boolean;
  /** The id POST /api/mri/read knows this scan's whole volume by, or "" when only the pictures exist. */
  readerSample: string;
}

/** What the intake made of the scan. */
export interface MriRead {
  region: string | null;
  findings: Finding[];
  /** The structures kept visible, faded, around the findings. */
  context: string[];
  /** "gemini" when the model placed the scan, "sample" when the report's own words did (no key, no server). */
  source: "gemini" | "sample";
}

/** "Shahare P, Dwidmuthe S, … " -> "Shahare et al.": the full line is in the README and the tooltip. */
export function shortCredit(credit: string): string {
  const authors = credit.split(".")[0].split(",").map((a) => a.trim().split(" ")[0]).filter(Boolean);
  return authors.length > 1 ? `${authors[0]} et al.` : authors[0] ?? "";
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** Reads case.json defensively: a slice without a file name is dropped, the report is never filled in. */
export function parseMriCase(json: unknown, base: string): MriCase {
  const j = (json ?? {}) as Record<string, unknown>;
  const planes = Array.isArray(j.planes) ? j.planes : [];
  const slices = (Array.isArray(j.images) ? j.images : [])
    .map((name, i) => ({ name: str(name), plane: str(planes[i]) }))
    .filter((s) => /^[\w.-]+\.(png|jpe?g)$/i.test(s.name))
    .map((s) => ({ src: base + s.name, plane: s.plane }));
  return {
    title: str(j.title),
    slices,
    report: str(j.report),
    reportNote: str(j.reportNote),
    credit: str(j.credit),
    licence: str(j.licence),
    licenceUrl: str(j.licenceUrl),
    sample: j.sample !== false,
    readerSample: /^[\w-]+$/.test(str(j.readerSample)) ? str(j.readerSample) : "",
  };
}

/**
 * The route's answer for a knee or for the lumbar spine: an id outside that pack's manifest is dropped, and
 * every label is the manifest's own. Any other region is not ours to draw.
 */
export function parseMriRead(json: unknown): MriRead | null {
  const j = (json ?? {}) as Record<string, unknown>;
  const region = str(j.region);
  const pack: PackId | null = j.pack === "knee" && /^(left|right)-knee$/.test(region) ? "knee" : j.pack === "body" && region === "lumbar-spine" ? "body" : null;
  if (!pack) return null;
  const findings = list(j.findings)
    .map((f) => ({ id: str(f?.id), kind: f?.kind === "damaged" ? ("damaged" as const) : ("important" as const), note: str(f?.note) }))
    .flatMap((f) => {
      const part = partOf(pack, f.id);
      return part ? [{ ...f, pack, label: part.label }] : [];
    });
  const context = (Array.isArray(j.context) ? j.context : []).filter((id): id is string => typeof id === "string" && !!partOf(pack, id));
  return { region, findings, context, source: j.source === "gemini" ? "gemini" : "sample" };
}

/** What a reader built for the job made of the whole scan (docs/CONTRACTS.md "AI pre-read of a scan", D-027). */
export interface MriPreRead {
  /** Where to look, first place first. Each is a Finding marked preRead: a suggestion, never the report's word. */
  items: (Finding & { rank: number; flagged: boolean })[];
  context: string[];
  reader: string;
  /** The line that must stand beside it: it is for the doctor to confirm. */
  notice: string;
}

/** Reads the pre-read defensively: unknown ids are dropped, labels are the manifest's, and nothing is kept without the notice. */
export function parsePreRead(json: unknown): MriPreRead | null {
  const j = (json ?? {}) as Record<string, unknown>;
  const pack: PackId | null = j.pack === "knee" ? "knee" : j.pack === "body" ? "body" : null;
  const notice = str(j.notice);
  if (!pack || j.source !== "model" || !notice) return null;
  const items = list(j.preRead).flatMap((p, i) => {
    const part = partOf(pack, str(p?.id));
    // The route's own name for a disc ("L3-L4 disc") reads better than the pack's; the id is still checked against the pack.
    return part ? [{ id: part.id, pack, label: str(p.label) || part.label, kind: "important" as const, note: str(p.note), preRead: true, rank: typeof p.rank === "number" ? p.rank : i + 1, flagged: p.flagged === true }] : [];
  });
  const context = (Array.isArray(j.context) ? j.context : []).filter((id): id is string => typeof id === "string" && !!partOf(pack, id));
  return { items, context, reader: str(j.reader), notice };
}

/** A scan sent in from the home screen, as POST /api/mri/upload answered for it. */
export interface SentScan { name: string; region: string; pre: MriPreRead; images: string[] }

/** Sends the file as it is; the server picks the reader from the file's ending. An error comes back as its sentence. */
export async function submitMri(file: File, signal?: AbortSignal): Promise<SentScan | { error: string }> {
  try {
    const res = await fetch(`/api/mri/upload?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file, signal });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) return { error: str((json.error as Record<string, unknown> | undefined)?.message) || "The scan could not be read." };
    const pre = parsePreRead(json);
    if (!pre) return { error: "The scan could not be read." };
    const images = (Array.isArray(json.images) ? json.images : []).filter((u): u is string => typeof u === "string" && u.startsWith("data:image/png;base64,"));
    return { name: str(json.name) || file.name, region: str(json.region), pre, images };
  } catch {
    return { error: "The server could not be reached." };
  }
}

/** null when the scan has no volume on the server, the reader is not installed, or it fails: the stage then shows no pre-read. */
export async function preReadMri(sample: string, signal?: AbortSignal): Promise<MriPreRead | null> {
  if (!sample) return null;
  try {
    const res = await fetch("/api/mri/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sample }), signal });
    return res.ok ? parsePreRead(await res.json()) : null;
  } catch {
    return null;
  }
}

/**
 * The same plain word rules the server uses without a key (server/routes/mri.mjs), run here when the server
 * cannot be reached, so the demo never stalls on the scan. Labelled sample.
 */
export function sampleRead(report: string, side: "left" | "right"): MriRead {
  const findings = findingsFromText(report, KNEE_IDS).map((f) => ({
    id: f.id,
    label: partOf("knee", f.id)?.label ?? f.id,
    kind: f.kind === "damaged" ? ("damaged" as const) : ("important" as const),
    note: "",
    pack: "knee" as const,
  }));
  return { region: `${side}-knee`, findings, context: ["femur", "tibia", "fibula", "patella"].filter((id) => KNEE_IDS.has(id)), source: "sample" };
}

export async function loadMriCase(base = SAMPLE_MRI_BASE, signal?: AbortSignal): Promise<MriCase | null> {
  try {
    const res = await fetch(base + "case.json", { signal });
    return res.ok ? parseMriCase(await res.json(), base) : null;
  } catch {
    return null;
  }
}

async function dataUrl(src: string, signal?: AbortSignal): Promise<string> {
  const blob = await (await fetch(src, { signal })).blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * The slices and the report go to POST /api/mri. When the route is not there, fails, or cannot place the
 * scan, the report's own words are read here instead (knee only) and the answer says "sample".
 */
export async function readMri(mri: MriCase, side: "left" | "right", knee: boolean, signal?: AbortSignal): Promise<MriRead> {
  try {
    const images = await Promise.all(mri.slices.slice(0, 6).map((s) => dataUrl(s.src, signal)));
    const res = await fetch("/api/mri", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ images, report: mri.report }),
      signal,
    });
    const read = res.ok ? parseMriRead(await res.json()) : null;
    if (read) return read;
  } catch (e) {
    if (signal?.aborted) throw e;
  }
  // The word rules here only know the knee: for any other region there is nothing to fall back on.
  return knee ? sampleRead(mri.report, side) : { region: null, findings: [], context: [], source: "sample" };
}
