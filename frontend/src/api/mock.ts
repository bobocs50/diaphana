// Dev-only stand-in for the backend (`?mock=1`). Everything it returns is flagged
// `mock: true` so the UI shows the "Sample data" badge. Structure names are copied
// from the labels inside the sample SVGs, not made up.
import type { Api } from "./client";
import type { Job, Part, Picture, PictureStatus, Plan } from "./types";

const KNEE: Omit<Picture, "id"> = {
  kind: "diagram",
  request: "Labelled diagram of the knee joint from the front, showing the bones, the cruciate and collateral ligaments and the menisci",
  labels: true,
  language: "en",
  photo: false,
  make_3d: true,
  structures: ["Femur", "Tibia", "Fibula", "Anterior cruciate ligament", "Medial meniscus"],
  purpose: "Sample picture: a real F13 knee diagram and its 3D model, from the pipeline's fixtures.",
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
};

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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Picture i walks queued -> drawing -> building_3d -> done, staggered so the grid
// shows several states at once.
function statusAt(jobId: string, pic: Picture, index: number, job: MockJob, parts: Part[]): PictureStatus {
  const t = (Date.now() - job.createdAt) / 1000;
  const drawStart = 0.6 + index * 1.2;
  const drawEnd = drawStart + 4 + index * 2;
  const buildEnd = drawEnd + (pic.make_3d ? 2.5 : 0);
  const isKnee = pic.make_3d;
  const done = t >= buildEnd;
  const status: PictureStatus["status"] =
    t < drawStart ? "queued" : t < drawEnd ? "drawing" : !done ? "building_3d" : "done";
  return {
    id: pic.id,
    kind: pic.kind,
    request: pic.request,
    purpose: pic.purpose,
    make_3d: pic.make_3d,
    status,
    svg_id: `${jobId}/${pic.id}`,
    svg_url: t >= drawEnd ? (isKnee ? "/sample/knee.svg" : "/sample/heart.svg") : null,
    photo_url: null,
    glb_url: done && pic.make_3d ? "/sample/knee.glb" : null,
    manifest: done && pic.make_3d ? parts : null,
    error: null,
    mock: true,
    cached: false,
    started_at: t >= drawStart ? job.createdAt / 1000 + drawStart : null,
    timings: {
      draw_s: t >= drawEnd ? drawEnd - drawStart : null,
      build_s: done && pic.make_3d ? buildEnd - drawEnd : null,
      total_s: done ? buildEnd - drawStart : null,
    },
  };
}

export const mockApi: Api = {
  async health() {
    return { ok: true, mock_f13: true, mock_planner: true };
  },
  async plan(text) {
    await wait(500);
    const plan: Plan = {
      topic: text,
      mock: true,
      pictures: [
        { id: "p1", ...KNEE },
        { id: "p2", ...HEART },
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
    const pictures = job.pictures.map((p, i) => statusAt(jobId, p, i, job, parts));
    const done = pictures.every((p) => p.status === "done" || p.status === "error");
    return { job_id: jobId, status: done ? "done" : "running", pictures };
  },
  async model(_svgId, thickness) {
    await wait(400);
    // Same sample file each time; the query only forces a fresh load so a swap is visible.
    return { glb_url: `/sample/knee.glb?thickness=${thickness}`, manifest: await sampleManifest() };
  },
};
