import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DoubleSide, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SCREW_OFFSET_RATIO, centreLine, ligamentAxis, planImplants, type BoneRaycast, type Vec3 } from "./implants";
import { Implants } from "./implantMeshes";
import type { GraftVariant, KneeSurgeryStep } from "./knee/surgeryMotion";

/** A slanted band of vertices from `tibial` up to `femoral`, `radius` thick: a stand-in for a ligament mesh. */
function band(tibial: Vec3, femoral: Vec3, radius: number, rings = 30, sides = 12): number[] {
  const out: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const c = [0, 1, 2].map((k) => tibial[k] + (femoral[k] - tibial[k]) * t);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * 2 * Math.PI;
      out.push(c[0] + radius * Math.cos(a), c[1], c[2] + radius * Math.sin(a));
    }
  }
  return out;
}
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const TIBIAL: Vec3 = [-0.02, -0.2, 0.12], FEMORAL: Vec3 = [0.08, 0.16, -0.15];

describe("ligamentAxis", () => {
  const axis = ligamentAxis(band(TIBIAL, FEMORAL, 0.03))!;

  it("finds the two ends, the upper one as the thigh bone's", () => {
    expect(axis.femoral[1]).toBeGreaterThan(axis.tibial[1]);
    expect(dist(axis.femoral, FEMORAL)).toBeLessThan(0.06);
    expect(dist(axis.tibial, TIBIAL)).toBeLessThan(0.06);
  });

  it("gives the same line whichever way the vertices are listed", () => {
    const flipped = ligamentAxis(band(FEMORAL, TIBIAL, 0.03))!;
    expect(dist(flipped.femoral, axis.femoral)).toBeLessThan(1e-4);
    expect(dist(flipped.tibial, axis.tibial)).toBeLessThan(1e-4);
  });

  it("measures the length along the ligament and keeps the thickness in proportion", () => {
    expect(axis.length).toBeGreaterThan(0.4);
    expect(axis.length).toBeLessThan(0.55);
    expect(axis.radius).toBeGreaterThanOrEqual(axis.length * 0.06);
    expect(axis.radius).toBeLessThanOrEqual(axis.length * 0.095);
  });

  it("has no line for a mesh with next to no vertices", () => {
    expect(ligamentAxis([0, 0, 0, 1, 1, 1])).toBeNull();
    expect(ligamentAxis(new Array(60).fill(0.5))).toBeNull();
  });
});

describe("planImplants", () => {
  const axis = ligamentAxis(band(TIBIAL, FEMORAL, 0.03))!;
  const plan = planImplants(axis);

  it("starts each tunnel at the ligament's end and runs it on, away from the joint", () => {
    expect(plan.tunnel.femur.from).toEqual(axis.femoral);
    expect(plan.tunnel.tibia.from).toEqual(axis.tibial);
    expect(plan.tunnel.femur.to[1]).toBeGreaterThan(axis.femoral[1]);
    expect(plan.tunnel.tibia.to[1]).toBeLessThan(axis.tibial[1]);
  });

  it("makes a tunnel wider than the graft that goes through it", () => {
    expect(plan.tunnel.femur.radius).toBeGreaterThan(plan.graft.radius);
    expect(plan.tunnel.tibia.radius).toBeGreaterThan(plan.graft.radius);
  });

  it("runs the graft from inside the shin bone's tunnel, through the joint, into the thigh bone's", () => {
    const line = plan.graft.line, first = line[0], last = line[line.length - 1];
    expect(first[1]).toBeLessThan(axis.tibial[1]);
    expect(first[1]).toBeGreaterThan(plan.tunnel.tibia.to[1]);
    expect(last[1]).toBeGreaterThan(axis.femoral[1]);
    expect(last[1]).toBeLessThan(plan.tunnel.femur.to[1]);
    for (let i = 1; i < line.length; i++) expect(line[i][1]).toBeGreaterThan(line[i - 1][1]);
  });

  it("rests each screw inside its tunnel and lays the button on the far end of the thigh bone's", () => {
    for (const bone of ["femur", "tibia"] as const) {
      const t = plan.tunnel[bone], s = plan.screw[bone], long = dist(t.from, t.to);
      for (const end of [s.from, s.to]) expect(dist(end, t.from) + dist(end, t.to)).toBeCloseTo(long, 5);
      expect(s.radius).toBeLessThanOrEqual(t.radius);
    }
    expect(plan.button.at).toEqual(plan.tunnel.femur.to);
    expect(plan.button.radius).toBeGreaterThan(plan.tunnel.femur.radius);
  });

  it("drives the shin bone's screw in from below", () => {
    expect(plan.screw.tibia.from[1]).toBeLessThan(plan.screw.tibia.to[1]);
  });

  it("builds a stepped femoral socket + half-width cortical channel and perpendicular eccentric screw offsets", () => {
    expect(plan.femoralSocket.from).toEqual(plan.tunnel.femur.from);
    expect(plan.femoralSocket.to).toEqual(plan.femoralChannel.from);
    expect(plan.femoralChannel.to).toEqual(plan.tunnel.femur.to);
    expect(plan.femoralChannel.radius).toBeCloseTo(plan.femoralSocket.radius * 0.5, 6);
    expect(plan.button.socketEnd).toEqual(plan.femoralSocket.to);
    expect(plan.graft.line[plan.graft.line.length - 1]).toEqual(plan.femoralSocket.to);

    for (const bone of ["femur", "tibia"] as const) {
      const axisVec = sub(plan.tunnel[bone].to, plan.tunnel[bone].from);
      const off = plan.screwOffset[bone];
      expect(Math.abs(dot(axisVec, off))).toBeLessThan(1e-6);
      expect(Math.hypot(off[0], off[1], off[2])).toBeCloseTo(plan.tunnel[bone].radius * SCREW_OFFSET_RATIO, 6);
    }
  });

  it("anchors tunnel endpoints flush on the cortex reported by BoneRaycast and clamps extreme distances", () => {
    const mockRay: BoneRaycast = {
      exit(bone, origin, dir) {
        const d = bone === "femur" ? axis.length * 0.78 : axis.length * 0.92;
        return [origin[0] + dir[0] * d, origin[1] + dir[1] * d, origin[2] + dir[2] * d];
      },
    };
    const anchored = planImplants(axis, mockRay);
    expect(dist(anchored.tunnel.femur.from, anchored.tunnel.femur.to)).toBeCloseTo(axis.length * 0.78, 5);
    expect(dist(anchored.tunnel.tibia.from, anchored.tunnel.tibia.to)).toBeCloseTo(axis.length * 0.92, 5);

    const tooFarRay: BoneRaycast = {
      exit(_bone, origin, dir) {
        const d = axis.length * 2.5;
        return [origin[0] + dir[0] * d, origin[1] + dir[1] * d, origin[2] + dir[2] * d];
      },
    };
    const clamped = planImplants(axis, tooFarRay);
    expect(dist(clamped.tunnel.femur.from, clamped.tunnel.femur.to)).toBeCloseTo(axis.length * 1.15, 5);
    expect(dist(clamped.tunnel.tibia.from, clamped.tunnel.tibia.to)).toBeCloseTo(axis.length * 1.15, 5);
  });

  it("keeps femoral and tibial tunnels and screws 100% inside the real knee.glb bones with lateral cortical button", async () => {
    const glbPath = path.resolve(process.cwd(), "../frontend/public/anatomy/knee.glb");
    expect(fs.existsSync(glbPath)).toBe(true);

    const buf = fs.readFileSync(glbPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: { updateMatrixWorld: (f: boolean) => void; matrixWorld: Matrix4; traverse: (fn: (o: unknown) => void) => void } }>(
      (resolve, reject) => loader.parse(ab, "", (g) => resolve(g), reject),
    );
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const meshes = new Map<string, Mesh>();
    root.traverse((o) => {
      if (o instanceof Mesh) meshes.set(o.name, o);
    });
    const acl = meshes.get("anterior_cruciate_ligament")!;
    const femur = meshes.get("femur")!;
    const tibia = meshes.get("tibia")!;
    femur.material = new MeshBasicMaterial({ side: DoubleSide });
    tibia.material = new MeshBasicMaterial({ side: DoubleSide });

    const toRoot = new Matrix4().copy(root.matrixWorld).invert();
    const own = toRoot.clone().multiply(acl.matrixWorld);
    const pos = acl.geometry.getAttribute("position");
    const flat = new Float32Array(pos.count * 3);
    const tmp = new Vector3();
    for (let i = 0; i < pos.count; i++) tmp.fromBufferAttribute(pos, i).applyMatrix4(own).toArray(flat, i * 3);
    const realAxis = ligamentAxis(flat)!;
    expect(realAxis).not.toBeNull();

    const raycaster = new Raycaster();
    const boneRaycast: BoneRaycast = {
      exit(bone, origin, dir) {
        const mesh = bone === "femur" ? femur : tibia;
        const o = new Vector3(origin[0], origin[1], origin[2]).applyMatrix4(root.matrixWorld);
        const d = new Vector3(dir[0], dir[1], dir[2]).transformDirection(root.matrixWorld).normalize();
        raycaster.set(o, d);
        const hits = raycaster.intersectObject(mesh, false);
        if (!hits.length) return null;
        const far = hits[hits.length - 1].point.clone().applyMatrix4(toRoot);
        return [far.x, far.y, far.z];
      },
    };

    const isInside = (mesh: Mesh, pt: Vec3): boolean => {
      const dirs = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
      let votes = 0;
      const o = new Vector3(pt[0], pt[1], pt[2]).applyMatrix4(root.matrixWorld);
      for (const dir of dirs) {
        raycaster.set(o, dir.clone().transformDirection(root.matrixWorld).normalize());
        const hits = raycaster.intersectObject(mesh, false);
        const uniq: number[] = [];
        for (const h of hits) if (!uniq.length || Math.abs(h.distance - uniq[uniq.length - 1]) > 1e-4) uniq.push(h.distance);
        if (uniq.length % 2 === 1) votes++;
      }
      return votes >= 2;
    };

    const realPlan = planImplants(realAxis, boneRaycast);

    // Button sits on the outer lateral femoral cortex (x > 0.2), NOT floating behind the femur!
    expect(realPlan.button.at[0]).toBeGreaterThan(0.2);

    // Sample interior of both tunnels (10%..95%) and both screws (0%..100%) — 100% must lie inside their bone!
    for (const [bone, mesh] of [["femur", femur], ["tibia", tibia]] as const) {
      const t = realPlan.tunnel[bone];
      for (let i = 1; i <= 18; i++) {
        const s = 0.08 + (i / 18) * 0.87;
        const pt: Vec3 = [
          t.from[0] + (t.to[0] - t.from[0]) * s,
          t.from[1] + (t.to[1] - t.from[1]) * s,
          t.from[2] + (t.to[2] - t.from[2]) * s,
        ];
        expect(isInside(mesh, pt), `${bone} tunnel i=${i} pt=${pt.map((n) => n.toFixed(4)).join(",")}`).toBe(true);
      }
      const sc = realPlan.screw[bone];
      const off = realPlan.screwOffset[bone];
      for (let i = 0; i <= 10; i++) {
        const s = i / 10;
        const pt: Vec3 = [
          sc.from[0] + (sc.to[0] - sc.from[0]) * s + off[0],
          sc.from[1] + (sc.to[1] - sc.from[1]) * s + off[1],
          sc.from[2] + (sc.to[2] - sc.from[2]) * s + off[2],
        ];
        expect(isInside(mesh, pt), `${bone} screw i=${i} pt=${pt.map((n) => n.toFixed(4)).join(",")}`).toBe(true);
      }
    }
  });

  it("runs Implants.forKnee end-to-end on real knee.glb within triangle budget and keeps graft visible when hush=1", async () => {
    const glbPath = path.resolve(process.cwd(), "../frontend/public/anatomy/knee.glb");
    const buf = fs.readFileSync(glbPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: { updateMatrixWorld: (f: boolean) => void; matrixWorld: Matrix4; traverse: (fn: (o: unknown) => void) => void } }>(
      (resolve, reject) => loader.parse(ab, "", (g) => resolve(g), reject),
    );
    const root = gltf.scene as unknown as import("three").Object3D;
    root.updateMatrixWorld(true);
    const origMeshes = new Map<string, Mesh>();
    root.traverse((o) => {
      if (o instanceof Mesh) origMeshes.set(o.name, o);
    });

    const implants = Implants.forKnee(root, (id) => origMeshes.get(id))!;
    expect(implants).not.toBeNull();
    expect(implants.plan.button.at[0]).toBeGreaterThan(0.2);

    // Procedural geometry triangle budget across all hardware and instruments. Raised from 12,000 to 13,000 for the
    // pieces added with the outside-in femoral drilling and the fixation pass: the cutter head, the button's striped
    // loop, the arthroscope's beam and lit spot, and a stripper ring sized to the real tendon.
    let totalTris = 0;
    const seen = new Set<unknown>();
    root.traverse((o) => {
      if (o instanceof Mesh && !origMeshes.has(o.name) && o.geometry && !seen.has(o.geometry)) {
        seen.add(o.geometry);
        totalTris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
      }
    });
    expect(totalTris).toBeGreaterThan(2000);
    expect(totalTris).toBeLessThan(13000);

    // Exercise every surgery step & variant without errors, verifying remnantOpacity sync.
    const steps: KneeSurgeryStep[] = [
      "keyhole",
      "look-inside",
      "harvest-hamstring",
      "harvest-patellar",
      "clear-remnant",
      "tunnels",
      "pass-graft",
      "fix-hamstring",
      "fix-patellar",
      "graft-heals",
    ];
    for (const variant of ["hamstring", "patellar-tendon"] as GraftVariant[]) {
      for (const step of steps) {
        for (const progress of [0, 0.3, 0.7, 1]) {
          implants.setSurgery({ step, variant, progress, key: `${step}-${variant}` });
          implants.advance(0.016, { reduced: false, level: 1, hush: 1, timeSec: progress * 4 });
        }
      }
    }
    implants.setSurgery({ step: "clear-remnant", variant: "hamstring", progress: 1, key: "clear-check" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.remnantOpacity()).toBe(0);

    // Legacy set() + hold() + hush = 1 must keep the active graft visible & opaque while bending with the shin.
    implants.setSurgery(null);
    implants.setVariant("hamstring");
    implants.set([
      { id: "t1", kind: "tunnel", bone: "tibia" },
      { id: "t2", kind: "tunnel", bone: "femur" },
      { id: "g", kind: "graft" },
      { id: "b", kind: "button", bone: "femur" },
      { id: "s", kind: "screw", bone: "tibia" },
    ]);
    implants.hold([{ id: "g", kind: "graft" }], 1);
    implants.setTension(0.75);
    implants.setHealed(0.5);
    implants.advance(0.016, { reduced: false, level: 1, hush: 1 });
    implants.moveShin(new Matrix4().makeTranslation(0, 0, 0.04));

    let graftMesh: Mesh | null = null;
    root.traverse((o) => {
      if (o instanceof Mesh && o.name === "graft-hamstring") graftMesh = o;
    });
    expect(graftMesh).not.toBeNull();
    expect(graftMesh!.visible).toBe(true);
    expect((graftMesh!.material as MeshStandardMaterial).opacity).toBeCloseTo(1, 3);
    expect(implants.grown("graft")).toBe(1);

    implants.dispose();
  });
});

describe("centreLine", () => {
  it("follows a long thin band from its lower end up and keeps its own thickness", () => {
    const line = centreLine(band([0, -1, 0], [0.1, 1, -0.2], 0.03, 60, 10), 12)!;
    expect(line.line.length).toBe(12);
    expect(line.line[0][1]).toBeLessThan(-0.8);
    expect(line.line[11][1]).toBeGreaterThan(0.8);
    for (let i = 1; i < line.line.length; i++) expect(line.line[i][1]).toBeGreaterThan(line.line[i - 1][1]);
    // A ligament's axis would hold this at a twentieth of the length or more; a tendon keeps its own.
    expect(line.radius).toBeGreaterThan(0.02);
    expect(line.radius).toBeLessThan(0.04);
  });
});

describe("Implants on the real knee", () => {
  async function loadKnee() {
    const buf = fs.readFileSync(path.resolve(process.cwd(), "../frontend/public/anatomy/knee.glb"));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await new Promise<{ scene: Object3D }>((resolve, reject) =>
      new GLTFLoader().parse(ab, "", (g) => resolve(g as unknown as { scene: Object3D }), reject),
    );
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const meshes = new Map<string, Mesh>();
    root.traverse((o) => { if (o instanceof Mesh) meshes.set(o.name, o); });
    const implants = Implants.forKnee(root, (id) => meshes.get(id))!;
    return { root, implants };
  }
  const toolsShowing = (root: Object3D) => {
    const out: string[] = [];
    root.traverse((o) => { if (o.name.startsWith("tool-") && o.visible) out.push(o.name); });
    return out;
  };
  const ALL_FIVE = [
    { id: "femoral-tunnel", kind: "tunnel", bone: "femur" },
    { id: "tibial-tunnel", kind: "tunnel", bone: "tibia" },
    { id: "graft", kind: "graft" },
    { id: "femoral-fixation", kind: "button", bone: "femur" },
    { id: "tibial-fixation", kind: "screw", bone: "tibia" },
  ] as const;

  it("puts a settled reconstruction in place at once, with no instruments", async () => {
    const { root, implants } = await loadKnee();
    implants.setVariant("hamstring");
    implants.set(ALL_FIVE, { settled: true });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    for (const [kind, bone] of [["tunnel", "femur"], ["tunnel", "tibia"], ["graft", "femur"], ["button", "femur"], ["screw", "tibia"]] as const) {
      expect(implants.grown(kind, bone), `${kind} ${bone}`).toBe(1);
    }
    expect(toolsShowing(root)).toEqual([]);
    implants.advance(0.5, { reduced: false, level: 1, hush: 0 });
    expect(toolsShowing(root)).toEqual([]);
    implants.dispose();
  });

  it("keeps what a surgery left in place when the stage leaves it, instead of drilling again", async () => {
    const { root, implants } = await loadKnee();
    implants.setSurgery({ step: "graft-heals", variant: "hamstring", progress: 1, key: "heals" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    implants.setSurgery(null);
    implants.set(ALL_FIVE);
    for (let i = 0; i < 10; i++) {
      implants.advance(0.05, { reduced: false, level: 1, hush: 0 });
      expect(implants.grown("tunnel", "femur")).toBe(1);
      expect(implants.grown("graft")).toBe(1);
      expect(implants.grown("button")).toBe(1);
      expect(implants.grown("screw", "tibia")).toBe(1);
      expect(toolsShowing(root)).toEqual([]);
    }
    let graft: Mesh | null = null;
    root.traverse((o) => { if (o instanceof Mesh && o.name === "graft-hamstring") graft = o; });
    expect(graft!.visible).toBe(true);
    implants.dispose();
  });

  it("drills the femoral tunnel from outside: nothing it uses passes the notch into the joint", async () => {
    const { root, implants } = await loadKnee();
    const plan = implants.plan;
    const from = new Vector3(...plan.tunnel.femur.from);
    const dir = new Vector3(...plan.tunnel.femur.to).sub(from).normalize();
    const toRoot = new Matrix4().copy(root.matrixWorld).invert();
    let named: Record<string, Object3D> = {};
    root.traverse((o) => { if (o.name.startsWith("tool-femoral")) named[o.name] = o; });
    let sawPin = false, sawCutter = false;
    for (let i = 0; i <= 60; i++) {
      const t = 0.46 + (i / 60) * 0.54;
      implants.setSurgery({ step: "tunnels", variant: "hamstring", progress: t, key: "tunnels" });
      implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
      root.updateMatrixWorld(true);
      for (const name of ["tool-femoral-pin", "tool-femoral-cutter"]) {
        const o = named[name];
        if (!o.visible) continue;
        if (name.endsWith("pin")) sawPin = true; else sawCutter = true;
        const p = o.getWorldPosition(new Vector3()).applyMatrix4(toRoot);
        // The tip (and the cutter's face) stays on the bone side of the notch mouth.
        expect(p.clone().sub(from).dot(dir), `${name} t=${t.toFixed(3)}`).toBeGreaterThan(-1e-6);
      }
    }
    expect(sawPin && sawCutter).toBe(true);
    named = {};
    implants.dispose();
  });

  it("reports how much donor tendon is taken and where the scope's lens is", async () => {
    const { implants } = await loadKnee();
    implants.setSurgery({ step: "harvest-hamstring", variant: "hamstring", progress: 0.9, key: "harvest" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.donorTaken()).toBeGreaterThan(0.9);
    expect(implants.anchor("implant:scope")).toBeNull();
    implants.setSurgery({ step: "keyhole", variant: "hamstring", progress: 0.5, key: "keyhole" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.anchor("implant:scope")).not.toBeNull();
    implants.setSurgery(null);
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.donorTaken()).toBe(0);
    implants.dispose();
  });
});
