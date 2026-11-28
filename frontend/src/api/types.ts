// Mirrors docs/CONTRACTS.md "Pictures and 3D pipeline" (D-010); change both together.

export type PictureKind = "diagram" | "drawing" | "chart" | "map";
export const PICTURE_KINDS: PictureKind[] = ["diagram", "drawing", "chart", "map"];

export interface Picture {
  id: string;
  kind: PictureKind;
  request: string;
  labels: boolean;
  language: string;
  photo: boolean;
  make_3d: boolean;
  structures: string[];
  purpose: string;
}

export interface Plan {
  topic: string;
  mock: boolean;
  pictures: Picture[];
}

export type PictureState = "queued" | "drawing" | "building_3d" | "done" | "error";

export type Vec3 = [number, number, number];

export interface Part {
  id: string;
  name: string;
  label: string;
  color: string;
  kind: "region" | "tube";
  centroid: Vec3;
  bbox: [Vec3, Vec3];
}

export interface PictureStatus {
  id: string;
  kind: string;
  request: string;
  purpose: string;
  make_3d: boolean;
  status: PictureState;
  svg_id: string;
  svg_url: string | null;
  photo_url: string | null;
  glb_url: string | null;
  manifest: Part[] | null;
  error: string | null;
  mock: boolean;
  cached: boolean;
  started_at: number | null;
  timings: { draw_s: number | null; build_s: number | null; total_s: number | null };
}

export interface Job {
  job_id: string;
  status: "running" | "done";
  pictures: PictureStatus[];
}

export interface ModelResult {
  glb_url: string;
  manifest: Part[];
}

export interface Health {
  ok: boolean;
  mock_f13: boolean;
  mock_planner: boolean;
}

export const MAX_REQUEST_CHARS = 400;
export const MAX_TEXT_CHARS = 500;
export const THICKNESS_MIN = 0.2;
export const THICKNESS_MAX = 3.0;
