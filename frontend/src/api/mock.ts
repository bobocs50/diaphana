// Dev-only stand-in for the backend (`?mock=1`). Everything it returns is flagged
// `mock: true` so the UI shows the "Sample data" badge. Structure names are copied
// from the labels inside the sample SVGs, not made up.
import type { Api } from "./client";
import type { Job, Layout, Part, Picture, PictureStatus, Plan, Verdict } from "./types";

const KNEE: Omit<Picture, "id"> = {
  kind: "diagram",
  request: "Labelled diagram of the knee joint from the front, showing the bones, the cruciate and collateral ligaments and the menisci",
  labels: true,
  language: "en",
  photo: false,
  make_3d: true,
  structures: ["Femur", "Tibia", "Fibula", "Anterior cruciate ligament", "Medial meniscus"],
  purpose: "Sample picture: a real F13 knee diagram and its 3D model, from the pipeline's fixtures.",
  view: "front",
  side_of: null,
};

const KNEE_SIDE: Omit<Picture, "id"> = {
  kind: "diagram",
  request: "Labelled section through the straight knee from the side, front on the right",
  labels: true,
  language: "en",
  photo: false,
  make_3d: false,
  structures: ["Femur", "Tibia", "Patella", "Articular cartilage", "Meniscus"],
  purpose: "Sample picture: a real F13 side view of the knee, standing in for the depth measurement.",
  view: "side",
  side_of: "p1",
};

const HEART: Omit<Picture, "id"> = {
  kind: "diagram",
  request: "Section through the human heart showing the four chambers, valves and the main vessels",
  labels: true,
  language: "en",
  photo: false,
  make_3d: false,
  structures: ["Right atrium", "Left atrium", "Right ventricle", "Left ventricle", "Septum"],
  purpose: "Sample picture: a real F13 diagram from the test fixtures, without 3D.",
  view: "front",
  side_of: null,
};

// Verdicts are made up per picture so each card state can be seen; the notes say so
// instead of making a claim about the drawing. Missing names come from the plan.
function sampleVerdict(pic: Picture): Verdict {
  if (pic.side_of) {
    const missing = pic.structures.slice(-1);
    return {
      ok: false, usable: true, present: pic.structures.slice(0, -1), missing,
      note: "Sample verdict, made up to show how a gap looks; not a real check.", mock: true,
    };
  }
  if (!pic.make_3d) {
    return {
      ok: false, usable: false, present: [], missing: [],
      note: "Sample verdict, made up to show the warning; not a real check of this picture.", mock: true,
    };
  }
  return { ok: true, usable: true, present: [...pic.structures], missing: [], note: "", mock: true };
}

// Synthetic depth: z is spread evenly by manifest order, which says nothing about the
// anatomy; it only gives the depth UI something to show.
function sampleLayout(parts: Part[]): Layout {
  const n = Math.max(1, parts.length - 1);
  return {
    source: "gemini+side_view",
    estimated: true,
    side_anterior: "right",
    parts: parts.map((p, i) => ({
      name: p.name,
      z: Number((0.9 - (1.8 * i) / n).toFixed(2)),
      depth: 1,
      form: "solid",
      attached_to: [],
      source: i % 3 === 0 ? "side_view" : "gemini",
    })),
  };
}

interface MockJob {
  createdAt: number;
  pictures: Picture[];
}
const jobs = new Map<string, MockJob>();
let counter = 0;
let manifest: Part[] | null = null;

async function sampleManifest(): Promise<Part[]> {
  manifest ??= await fetch("/sample/knee.manifest.json").then((r) => r.json());
  return manifest!;
}

// A model the real builder made with a layout, when one has been copied into
// public/sample; without it the flat knee stands in for both variants.
interface LayoutSample {
  glb: string;
  manifest: Part[];
  layout: Layout;
}
let layoutSample: LayoutSample | null = null;
let layoutTried = false;

async function loadLayoutSample(): Promise<LayoutSample | null> {
  if (layoutTried) return layoutSample;
  layoutTried = true;
  try {
    const [manifest, layout] = await Promise.all(
      ["/sample/knee_layout.manifest.json", "/sample/knee_layout.layout.json"].map((u) =>
        fetch(u).then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : Promise.reject())),
      ),
    );
    layoutSample = { glb: "/sample/knee_layout.glb", manifest, layout };
  } catch {
    layoutSample = null;
  }
  return layoutSample;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Picture i walks queued -> drawing -> checking -> building_3d -> done, staggered so
// the grid shows several states at once.
function statusAt(jobId: string, pic: Picture, index: number, job: MockJob, parts: Part[]): PictureStatus {
  const t = (Date.now() - job.createdAt) / 1000;
  const drawStart = 0.6 + index * 1.2;
  const drawEnd = drawStart + 4 + index * 2;
  const checkEnd = drawEnd + 2.5;
  const buildEnd = checkEnd + (pic.make_3d ? 2.5 : 0);
  const done = t >= buildEnd;
  const checked = t >= checkEnd;
  const status: PictureStatus["status"] =
    t < drawStart ? "queued" : t < drawEnd ? "drawing" : !checked ? "checking" : !done ? "building_3d" : "done";
  const svg = pic.side_of ? "/sample/knee_side.svg" : pic.make_3d ? "/sample/knee.svg" : "/sample/heart.svg";
  return {
    id: pic.id,
    kind: pic.kind,
    request: pic.request,
    purpose: pic.purpose,
    make_3d: pic.make_3d,
    status,
    svg_id: `${jobId}/${pic.id}`,
    svg_url: t >= drawEnd ? svg : null,
    photo_url: null,
    glb_url: done && pic.make_3d ? (layoutSample ? layoutSample.glb : "/sample/knee.glb") : null,
    manifest: done && pic.make_3d ? (layoutSample ? layoutSample.manifest : parts) : null,
    check: checked ? sampleVerdict(pic) : null,
    layout: checked && pic.make_3d ? (layoutSample ? layoutSample.layout : sampleLayout(parts)) : null,
    error: null,
    mock: true,
    cached: false,
    started_at: t >= drawStart ? job.createdAt / 1000 + drawStart : null,
    timings: {
      draw_s: t >= drawEnd ? drawEnd - drawStart : null,
      check_s: checked ? checkEnd - drawEnd : null,
      build_s: done && pic.make_3d ? buildEnd - checkEnd : null,
      total_s: done ? buildEnd - drawStart : null,
    },
  };
}

export const mockApi: Api = {
  async health() {
    return { ok: true, mock_f13: true, mock_planner: true, mock_layout: true };
  },
  async plan(text) {
    await wait(500);
    const plan: Plan = {
      topic: text,
      mock: true,
      pictures: [
        { id: "p1", ...KNEE },
        { id: "p2", ...KNEE_SIDE },
        { id: "p3", ...HEART },
      ],
    };
    return plan;
  },
  async createJob(plan) {
    await wait(150);
    const job_id = `mock${++counter}`;
    jobs.set(job_id, { createdAt: Date.now(), pictures: plan.pictures });
    return { job_id };
  },
  async getJob(jobId): Promise<Job> {
    const job = jobs.get(jobId);
    if (!job) throw new Error("Unknown mock job");
    const parts = await sampleManifest();
    await loadLayoutSample();
    const pictures = job.pictures.map((p, i) => statusAt(jobId, p, i, job, parts));
    const done = pictures.every((p) => p.status === "done" || p.status === "error");
    return { job_id: jobId, status: done ? "done" : "running", pictures };
  },
  async model(_svgId, thickness, useLayout) {
    await wait(400);
    // Same sample files each time; the query only forces a fresh load so a swap is visible.
    const layout = useLayout !== false ? await loadLayoutSample() : null;
    if (layout) return { glb_url: `${layout.glb}?thickness=${thickness}`, manifest: layout.manifest };
    return { glb_url: `/sample/knee.glb?thickness=${thickness}`, manifest: await sampleManifest() };
  },
};
