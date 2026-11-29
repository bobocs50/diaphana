import { describe, expect, it } from "vitest";
import { BufferGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, Vector3, type Camera, type Scene, type WebGLRenderer } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AtlasShin } from "./AtlasShin";
import { CALIBRATION, INJURY_SECONDS, type Pose } from "./drag";

const { femur, tibia } = CALIBRATION.acl;

// A ligament-shaped cylinder from the calibrated thigh end to the shin end, in the knee's own space.
function ligament(): Mesh {
  const from = new Vector3(...femur), to = new Vector3(...tibia);
  const g: BufferGeometry = new CylinderGeometry(0.02, 0.02, from.distanceTo(to), 10, 12);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), from.clone().sub(to).normalize()));
  g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return new Mesh(g, new MeshStandardMaterial({ color: "#cc8877", emissive: "#112233", emissiveIntensity: 0.2, roughness: 0.7, metalness: 0.1 }));
}

const canvas = { addEventListener() {}, removeEventListener() {}, hasPointerCapture: () => false, releasePointerCapture() {} } as unknown as HTMLCanvasElement;

function shinWith(acl: Mesh) {
  const root = new Group();
  const tibiaMesh = new Mesh(new CylinderGeometry(0.1, 0.1, 0.4));
  tibiaMesh.position.set(0, -0.4, 0);
  tibiaMesh.updateMatrix();
  root.add(acl, tibiaMesh);
  const poses: Pose[] = [];
  const shin = new AtlasShin(canvas, new PerspectiveCamera(), { enabled: true } as unknown as OrbitControls, root, acl, [tibiaMesh], null, (pose) => poses.push(pose));
  return { shin, root, tibiaMesh, poses };
}

// What three calls just before it draws the ligament: where the shin puts its look on, last.
function drawn(acl: Mesh): MeshStandardMaterial {
  const mat = acl.material as MeshStandardMaterial;
  acl.onBeforeRender({} as WebGLRenderer, {} as Scene, {} as Camera, acl.geometry, mat, new Group());
  return mat;
}

describe("AtlasShin's ligament", () => {
  it("is painted and lit while the shin holds it, and given back exactly as it was", () => {
    const acl = ligament();
    const original = acl.geometry;
    const mat = acl.material as MeshStandardMaterial;
    const before = { color: mat.color.clone(), emissive: mat.emissive.clone(), emissiveIntensity: mat.emissiveIntensity, roughness: mat.roughness, metalness: mat.metalness, onBeforeCompile: mat.onBeforeCompile };
    const { shin } = shinWith(acl);
    shin.setMode("healthy");
    expect(mat.vertexColors).toBe(true);
    expect(acl.geometry.getAttribute("color")).toBeTruthy();
    // The stage's tint loop paints over it every frame; the shin's look wins at draw time.
    mat.color.set("#e23d2d");
    drawn(acl);
    expect(mat.color.equals(new Color(1, 1, 1))).toBe(true);
    expect(mat.roughness).not.toBe(before.roughness);
    expect(mat.metalness).not.toBe(before.metalness);
    expect(mat.onBeforeCompile).not.toBe(before.onBeforeCompile);

    shin.dispose();
    expect(acl.geometry).toBe(original);
    expect(original.getAttribute("color")).toBeUndefined();
    expect(mat.vertexColors).toBe(false);
    expect(mat.color.equals(before.color)).toBe(true);
    expect(mat.emissive.equals(before.emissive)).toBe(true);
    expect(mat.emissiveIntensity).toBe(before.emissiveIntensity);
    expect(mat.roughness).toBe(before.roughness);
    expect(mat.metalness).toBe(before.metalness);
    expect(mat.onBeforeCompile).toBe(before.onBeforeCompile);
  });

  it("holds its light still under reduced motion, and lets it run otherwise", () => {
    const acl = ligament();
    const { shin } = shinWith(acl);
    shin.setMode("healthy");
    const paint = () => { drawn(acl); return Float32Array.from(acl.geometry.getAttribute("color").array as Float32Array); };
    const first = paint();
    shin.advance(0.3, false, true);
    expect(paint()).toEqual(first);
    shin.advance(0.3);
    expect(paint()).not.toEqual(first);
    shin.dispose();
  });

  it("burns hotter at its torn ends than it glows when healthy", () => {
    const acl = ligament();
    const { shin } = shinWith(acl);
    shin.setMode("healthy");
    const calm = drawn(acl).emissive.clone();
    shin.setMode("torn");
    const torn = drawn(acl).emissive.clone();
    expect(torn.r).toBeGreaterThanOrEqual(calm.r);
    expect(torn.g).toBeLessThan(calm.g);
    shin.dispose();
  });
});

describe("AtlasShin's last frame (the knee problem's one source)", () => {
  it("says what a scrubbed injury put on screen, and a held pose takes all of it off", () => {
    const acl = ligament();
    const { shin } = shinWith(acl);
    shin.setScrubInjury(0.3);
    expect(shin.shown.motion).toBe("injury");
    expect(shin.shown.played).toBe(false);
    expect(shin.shown.injury?.torn).toBe(false);
    expect(shin.mode).toBe("healthy");
    expect(shin.shown.injuryT).toBeCloseTo(0.3, 6);

    shin.setScrubInjury(0.5, "landing");
    expect(shin.mode).toBe("torn");
    expect(shin.shown.trigger).toBe("landing");
    expect(shin.shown.injury?.bruise).toBeGreaterThan(0);

    const pose = { slide: 0.02, twist: 0, bend: 0.2 };
    shin.hold(pose);
    expect(shin.shown.motion).toBe("pose");
    expect(shin.shown.injury).toBeNull();
    expect(shin.shown.pose).toEqual(pose);
    const at = new Matrix4().copy(shin.shown.lower as Matrix4);
    shin.advance(0.5);
    // Nothing plays on after a hold: the slider's pose stays.
    expect((shin.shown.lower as Matrix4).equals(at)).toBe(true);
    shin.dispose();
  });

  it("stops a played injury when the slider takes over", () => {
    const acl = ligament();
    let done = 0;
    const { shin } = shinWith(acl);
    shin.showInjury(false, () => done++, 0);
    shin.advance(INJURY_SECONDS * 0.3);
    expect(shin.shown.motion).toBe("injury");
    expect(shin.shown.played).toBe(true);
    shin.hold({ slide: 0, twist: 0, bend: 0 });
    shin.advance(INJURY_SECONDS);
    expect(shin.shown.motion).toBe("rest");
    expect(done).toBe(0);
    shin.dispose();
  });

  it("does not start a played pull or injury while the camera flies, and starts a beat after it lands", () => {
    const acl = ligament();
    const { shin } = shinWith(acl);
    shin.setMode("healthy");
    shin.show(false, false, 0.6);
    for (let i = 0; i < 30; i++) shin.advance(0.05, true);
    expect(shin.shown.motion).toBe("rest");
    shin.advance(0.1);
    expect(shin.shown.motion).toBe("rest");
    shin.advance(0.1);
    expect(shin.shown.motion).toBe("show");

    shin.showInjury(false, undefined, 0.7);
    for (let i = 0; i < 30; i++) shin.advance(0.05, true);
    expect(shin.shown.motion).toBe("rest");
    shin.advance(0.1);
    expect(shin.shown.motion).toBe("rest");
    shin.advance(0.1);
    expect(shin.shown.motion).toBe("injury");
    // Once it plays, a flight does not hold it.
    const t = shin.shown.injuryT;
    shin.advance(0.1, true);
    expect(shin.shown.injuryT).toBeGreaterThan(t);
    shin.dispose();
  });

  it("waits for the camera before a played pull starts", () => {
    const acl = ligament();
    const { shin } = shinWith(acl);
    shin.setMode("healthy");
    shin.show(false, false, 0.5);
    shin.advance(0.3);
    expect(shin.shown.motion).toBe("rest");
    shin.advance(0.6);
    expect(shin.shown.motion).toBe("show");
    expect(shin.shown.played).toBe(true);
    shin.dispose();
  });

  it("names the pivot shift's moment, with its clunk", () => {
    const acl = ligament();
    const { shin } = shinWith(acl);
    shin.setMode("torn");
    shin.setScrubPivotShift(0.6);
    expect(shin.shown.motion).toBe("pivot-shift");
    expect(shin.shown.pivotT).toBeCloseTo(0.6, 6);
    expect(shin.shown.pivot?.clunk).toBeGreaterThan(0.5);
    shin.dispose();
  });

  it("leaves its own bruise to the problem's visuals when they draw one", () => {
    const acl = ligament();
    const { shin, root } = shinWith(acl);
    shin.bruiseOverlay = false;
    shin.setScrubInjury(0.5);
    const spheres = root.children.filter((c) => (c as Mesh).geometry?.type === "SphereGeometry");
    expect(spheres.length).toBe(2);
    expect(spheres.every((s) => !s.visible)).toBe(true);
    shin.dispose();
  });
});
