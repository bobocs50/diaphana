import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BufferGeometry, CatmullRomCurve3, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Raycaster, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SCREW_FIT, SCREW_OFFSET_RATIO, centreLine, ligamentAxis, planImplants, type BoneRaycast, type Vec3 } from "./implants";
import { Implants } from "./implantMeshes";
import type { GraftVariant, KneeSurgeryStep } from "./knee/surgeryMotion";
import { buildBTBGraftGeometry, buildInterferenceScrewGeometry, buildQuadrupledGraftGeometry } from "./knee/tools";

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

  it("keeps each screw's thread inside its tunnel's wall, beside a graft that reaches past its head", () => {
    for (const bone of ["femur", "tibia"] as const) {
      const off = plan.screwOffset[bone];
      expect(Math.hypot(off[0], off[1], off[2]) + plan.screw[bone].radius).toBeLessThanOrEqual(plan.tunnel[bone].radius * SCREW_FIT + 1e-9);
    }
    // The graft's tail lies further out along the shin bone's tunnel than the screw's head.
    const t = plan.tunnel.tibia;
    expect(dist(plan.graft.line[0], t.from)).toBeGreaterThan(dist(plan.screw.tibia.from, t.from));
    expect(dist(plan.graft.line[0], t.from)).toBeLessThan(dist(t.to, t.from));
  });

  it("lays the button square to its tunnel with no bone to read, and on the bone's slant when there is one", () => {
    expect(plan.button.normal).toEqual(plan.button.axis);
    // A cortex that slopes: the further out to the side a ray starts, the sooner it leaves the bone.
    const slanted: BoneRaycast = {
      exit(_bone, origin, dir) {
        const d = axis.length * 0.8 - origin[0] * 0.5;
        return [origin[0] + dir[0] * d, origin[1] + dir[1] * d, origin[2] + dir[2] * d];
      },
    };
    const leaning = planImplants(axis, slanted).button;
    expect(Math.hypot(...leaning.normal)).toBeCloseTo(1, 6);
    const cos = dot(leaning.normal, leaning.axis);
    expect(cos).toBeLessThan(0.999);
    // Never more than 55 degrees off its tunnel, however the surface reads.
    expect(cos).toBeGreaterThanOrEqual(Math.cos((55 * Math.PI) / 180) - 1e-6);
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

  it("finishes what a surgery left part-way when the stage leaves it mid-step: nothing goes back, no tool returns", async () => {
    const { root, implants } = await loadKnee();
    const ON = { reduced: false, level: 1, hush: 0 };
    const SHAPES = [["tunnel", "femur"], ["tunnel", "tibia"], ["graft", "femur"], ["button", "femur"], ["screw", "tibia"]] as const;
    // Which shape each instrument puts in: once the surgery has started that shape, its instrument is done.
    const TOOL_SHAPE: Record<string, string> = {
      "tool-tibial-pin": "tunnel tibia",
      "tool-tibial-reamer": "tunnel tibia",
      "tool-femoral-pin": "tunnel femur",
      "tool-femoral-cutter": "tunnel femur",
      "tool-passing-suture": "graft femur",
      "tool-tibial-guidewire": "screw tibia",
    };
    for (const step of ["tunnels", "pass-graft", "fix-hamstring"] as const) {
      for (const progress of [0.3, 0.5, 0.77]) {
        const key = `${step}@${progress}`;
        implants.setSurgery({ step, variant: "hamstring", progress, key });
        implants.advance(0.016, ON);
        const before = new Map(SHAPES.map(([k, b]) => [`${k} ${b}`, implants.grown(k, b)]));

        // A picture that asks for all of it: every started shape stands finished at once and stays so.
        implants.setSurgery(null);
        implants.set(ALL_FIVE);
        const started = new Set<string>();
        for (let i = 0; i < 12; i++) {
          implants.advance(0.05, ON);
          for (const [k, b] of SHAPES) {
            const now = implants.grown(k, b);
            expect(now, `${key} ${k} ${b} frame ${i}`).toBeGreaterThanOrEqual(before.get(`${k} ${b}`)!);
            if (i === 0 && now === 1) started.add(`${k} ${b}`);
            if (started.has(`${k} ${b}`)) expect(now, `${key} ${k} ${b} frame ${i}`).toBe(1);
          }
          for (const t of toolsShowing(root)) expect(started.has(TOOL_SHAPE[t]), `${key} frame ${i}: ${t}`).toBe(false);
        }
        // Mid-way through the button's flip and cinch, the button is flipped as soon as the surgery is left.
        if (step === "fix-hamstring") expect(started.has("button femur"), key).toBe(true);

        // A picture that asks for nothing: everything fades out as it stands, with no instrument on the way.
        implants.setSurgery({ step, variant: "hamstring", progress, key: `${key}-again` });
        implants.advance(0.016, ON);
        implants.setSurgery(null);
        implants.set([]);
        for (let i = 0; i < 30; i++) {
          implants.advance(0.016, ON);
          expect(toolsShowing(root), `${key} fading frame ${i}`).toEqual([]);
        }
      }
    }
    implants.dispose();
  });

  it("fixes a bone-tendon-bone graft with one wire per screw, the femoral one inside the socket and never in the joint", async () => {
    const { root, implants } = await loadKnee();
    const plan = implants.plan;
    const from = new Vector3(...plan.tunnel.femur.from);
    const dir = new Vector3(...plan.tunnel.femur.to).sub(from).normalize();
    const socketEnd = from.distanceTo(new Vector3(...plan.femoralSocket.to));
    const toRoot = new Matrix4().copy(root.matrixWorld).invert();
    const named: Record<string, Object3D> = {};
    root.traverse((o) => { if (o.name.endsWith("-guidewire")) named[o.name] = o; });
    const fem = named["tool-femoral-guidewire"], tib = named["tool-tibial-guidewire"];
    const p = new Vector3();
    let femFrames = 0, tibFrames = 0;
    let deepest = { t: 0, tail: Infinity, tip: -Infinity };
    for (let i = 0; i <= 50; i++) {
      const t = i / 50;
      implants.setSurgery({ step: "fix-patellar", variant: "patellar-tendon", progress: t, key: "fix-patellar" });
      implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
      root.updateMatrixWorld(true);
      expect(fem.visible && tib.visible, `t=${t}`).toBe(false);
      // Each wire is there from the start of its own screw's turn: no gap while its channel rises.
      if (t > 0.01 && t < 0.47) expect(fem.visible, `t=${t}`).toBe(true);
      if (t > 0.49 && t < 0.95) expect(tib.visible, `t=${t}`).toBe(true);
      if (tib.visible) tibFrames++;
      if (!fem.visible) continue;
      femFrames++;
      // Every point of the femoral wire lies between the notch mouth and the socket's end.
      let tail = Infinity, tip = -Infinity;
      fem.traverse((o) => {
        if (!(o instanceof Mesh) || !o.visible) return;
        const pos = o.geometry.getAttribute("position");
        for (let k = 0; k < pos.count; k++) {
          const along = p.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld).applyMatrix4(toRoot).sub(from).dot(dir);
          expect(along, `t=${t} ${o.parent?.name}`).toBeGreaterThan(-1e-5);
          expect(along, `t=${t} ${o.parent?.name}`).toBeLessThan(socketEnd);
          tail = Math.min(tail, along);
          tip = Math.max(tip, along);
        }
      });
      if (tip - tail > deepest.tip - deepest.tail) deepest = { t, tail, tip };
    }
    expect(femFrames).toBeGreaterThan(15);
    expect(tibFrames).toBeGreaterThan(15);

    // All the way in, it runs inside the thigh bone (ray parity, as for the tunnels above) past the notch mouth,
    // which lies on the bone's surface.
    implants.setSurgery({ step: "fix-patellar", variant: "patellar-tendon", progress: deepest.t, key: "fix-patellar-deepest" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    root.updateMatrixWorld(true);
    const femur = root.getObjectByName("femur") as Mesh;
    femur.material = new MeshBasicMaterial({ side: DoubleSide });
    const raycaster = new Raycaster();
    const inFemur = (pt: Vector3) => {
      const o = pt.clone().applyMatrix4(root.matrixWorld);
      let votes = 0;
      for (const d of [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]) {
        raycaster.set(o, d.transformDirection(root.matrixWorld));
        const hits: number[] = [];
        for (const h of raycaster.intersectObject(femur, false)) if (!hits.length || h.distance - hits[hits.length - 1] > 1e-4) hits.push(h.distance);
        if (hits.length % 2 === 1) votes++;
      }
      return votes >= 2;
    };
    const tipAt = fem.getWorldPosition(new Vector3()).applyMatrix4(toRoot);
    const tipAlong = tipAt.clone().sub(from).dot(dir);
    for (let k = 0; k <= 20; k++) {
      const along = deepest.tail + (deepest.tip - deepest.tail) * (0.1 + 0.9 * (k / 20));
      const pt = tipAt.clone().addScaledVector(dir, along - tipAlong);
      expect(inFemur(pt), `along ${along.toFixed(4)}`).toBe(true);
    }
    implants.dispose();
  });

  it("turns each screw with its own depth: a seated screw stays still, and its angle is the same in every step and mode", async () => {
    const { root, implants } = await loadKnee();
    const ON = { reduced: false, level: 1, hush: 0 };
    const screws: Record<string, Mesh> = {};
    root.traverse((o) => { if (o instanceof Mesh && o.name.startsWith("screw-")) screws[o.name] = o; });
    const angle = (a: Quaternion, b: Quaternion) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
    const at = (step: KneeSurgeryStep, variant: GraftVariant, progress: number, name: string) => {
      implants.setSurgery({ step, variant, progress, key: `${step}-${variant}-${progress}` });
      implants.advance(0.016, ON);
      return screws[name].quaternion.clone();
    };

    // Bone-tendon-bone: the femoral screw, seated at 0.42, does not turn while the tibial one goes in.
    const femSeated = at("fix-patellar", "patellar-tendon", 0.42, "screw-femur");
    for (const t of [0.5, 0.6, 0.72, 0.88, 1]) expect(angle(at("fix-patellar", "patellar-tendon", t, "screw-femur"), femSeated), `t=${t}`).toBeLessThan(1e-6);
    expect(angle(at("graft-heals", "patellar-tendon", 0, "screw-femur"), femSeated)).toBeLessThan(1e-6);
    const tibBtb = at("fix-patellar", "patellar-tendon", 1, "screw-tibia");
    expect(angle(at("graft-heals", "patellar-tendon", 0.5, "screw-tibia"), tibBtb)).toBeLessThan(1e-6);

    // Hamstring, the demo path: the tibial screw is where fix-hamstring left it, in graft-heals and in legacy mode.
    const tibHam = at("fix-hamstring", "hamstring", 1, "screw-tibia");
    expect(angle(at("graft-heals", "hamstring", 0, "screw-tibia"), tibHam)).toBeLessThan(1e-6);
    expect(angle(at("graft-heals", "hamstring", 1, "screw-tibia"), tibHam)).toBeLessThan(1e-6);
    implants.setSurgery(null);
    implants.set(ALL_FIVE, { settled: true });
    implants.advance(0.016, ON);
    expect(angle(screws["screw-tibia"].quaternion, tibHam)).toBeLessThan(1e-6);
    implants.dispose();
  });

  it("takes the patellar tendon graft with no instrument in the picture", async () => {
    const { root, implants } = await loadKnee();
    for (let i = 0; i <= 20; i++) {
      implants.setSurgery({ step: "harvest-patellar", variant: "patellar-tendon", progress: i / 20, key: "harvest-patellar" });
      implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
      expect(toolsShowing(root), `t=${i / 20}`).toEqual([]);
    }
    expect(implants.donorTaken()).toBe(1);
    implants.dispose();
  });

  it("fades the instruments with the stage, as the tunnels they cut do", async () => {
    const { root, implants } = await loadKnee();
    for (const level of [1, 0.5, 0.01]) {
      implants.setSurgery({ step: "tunnels", variant: "hamstring", progress: 0.2, key: "fade" });
      implants.advance(0.016, { reduced: false, level, hush: 0 });
      const shown = toolsShowing(root);
      expect(shown.length, `level ${level}`).toBeGreaterThan(0);
      for (const name of shown) {
        root.getObjectByName(name)!.traverse((o) => {
          if (!(o instanceof Mesh) || !o.visible) return;
          expect((o.material as MeshStandardMaterial).opacity, `${name} at level ${level}`).toBeLessThanOrEqual(level + 1e-9);
        });
      }
    }
    implants.dispose();
  });

  it("leaves a graft held part-way in as it slid when the shin moves, and bends it once it is seated", async () => {
    const { root, implants } = await loadKnee();
    const ON = { reduced: false, level: 1, hush: 0 };
    const meshes: Record<string, Mesh> = {};
    root.traverse((o) => { if (o instanceof Mesh && o.name.startsWith("graft-")) meshes[o.name] = o; });
    const positions = (name: string) => Float32Array.from(meshes[name].geometry.getAttribute("position").array as Float32Array);
    const at = (step: KneeSurgeryStep, variant: GraftVariant, progress: number) => {
      implants.setSurgery({ step, variant, progress, key: `${step}-${variant}-${progress}` });
      implants.advance(0.016, ON);
    };

    // The stage puts the shin back at rest (moveShin with no movement) while the slide holds pass-graft at 0.5.
    at("pass-graft", "hamstring", 0.5);
    const slid = positions("graft-hamstring");
    implants.moveShin(new Matrix4());
    expect(positions("graft-hamstring")).toEqual(slid);
    at("pass-graft", "hamstring", 0.5);
    expect(positions("graft-hamstring")).toEqual(slid);

    // Seated, it bends with the shin.
    at("graft-heals", "hamstring", 1);
    const seated = positions("graft-hamstring");
    const shin = new Matrix4().makeTranslation(0, 0, 0.04);
    implants.moveShin(shin);
    expect(positions("graft-hamstring")).not.toEqual(seated);

    // The other graft was not drawn, so it was not moved; shown, it takes the same shin.
    const btbHidden = positions("graft-btb");
    at("graft-heals", "patellar-tendon", 1);
    const btbShown = positions("graft-btb");
    expect(btbShown).not.toEqual(btbHidden);
    implants.moveShin(shin);
    expect(positions("graft-btb")).toEqual(btbShown);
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

  it("reports how much donor tendon is taken and where the scope, stripper and shaver sit", async () => {
    const { implants } = await loadKnee();
    implants.setSurgery({ step: "harvest-hamstring", variant: "hamstring", progress: 0.9, key: "harvest" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.donorTaken()).toBeGreaterThan(0.9);
    expect(implants.anchor("implant:scope")).toBeNull();
    expect(implants.anchor("implant:stripper")).not.toBeNull();
    expect(implants.anchor("implant:shaver")).toBeNull();

    implants.setSurgery({ step: "clear-remnant", variant: "hamstring", progress: 0.5, key: "clear" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.anchor("implant:stripper")).toBeNull();
    expect(implants.anchor("implant:shaver")).not.toBeNull();

    implants.setSurgery({ step: "keyhole", variant: "hamstring", progress: 0.5, key: "keyhole" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.anchor("implant:scope")).not.toBeNull();
    expect(implants.anchor("implant:stripper")).toBeNull();
    expect(implants.anchor("implant:shaver")).toBeNull();

    implants.setSurgery(null);
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    expect(implants.donorTaken()).toBe(0);
    implants.dispose();
  });

  it("keeps the cortical button's twin suture strands inside the narrow femoral channel at rest", async () => {
    const { root, implants } = await loadKnee();
    implants.setSurgery({ step: "graft-heals", variant: "hamstring", progress: 1, key: "heals" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    root.updateMatrixWorld(true);

    const button = root.getObjectByName("cortical-button")!;
    expect(button).toBeDefined();
    // Direct mesh children of `cortical-button` whose scale.y holds the strand length (excluding the unit-scaled knot).
    const strands = button.children.filter((c): c is Mesh => c instanceof Mesh && c.scale.y !== 1);
    expect(strands.length).toBe(2);
    const channelR = implants.plan.femoralChannel.radius;
    const up = new Vector3(0, 1, 0);
    for (const strand of strands) {
      const top = strand.position.clone();
      const bot = up.clone().applyQuaternion(strand.quaternion).multiplyScalar(strand.scale.y).add(top);
      expect(Math.hypot(top.x, top.z)).toBeLessThan(channelR * 0.85);
      expect(Math.hypot(bot.x, bot.z)).toBeLessThan(channelR * 0.85);
    }
    implants.dispose();
  });

  it("keeps the braided graft inside both tunnel walls and entry collars with zero poking out", async () => {
    const { root, implants } = await loadKnee();
    implants.setSurgery({ step: "graft-heals", variant: "hamstring", progress: 1, key: "heals" });
    implants.advance(0.016, { reduced: false, level: 1, hush: 0 });
    root.updateMatrixWorld(true);

    const graft = root.getObjectByName("graft-hamstring") as Mesh;
    expect(graft).toBeDefined();
    const pos = graft.geometry.getAttribute("position");
    const plan = implants.plan;
    const tunnels = [
      { name: "femoral", from: new Vector3(...plan.femoralSocket.from), to: new Vector3(...plan.femoralSocket.to), r: plan.femoralSocket.radius },
      { name: "tibial", from: new Vector3(...plan.tunnel.tibia.from), to: new Vector3(...plan.tunnel.tibia.to), r: plan.tunnel.tibia.radius },
    ];
    const v = new Vector3(), rel = new Vector3(), dir = new Vector3();
    for (const t of tunnels) {
      dir.copy(t.to).sub(t.from);
      const len = dir.length();
      dir.divideScalar(len);
      let maxR = 0;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        rel.copy(v).sub(t.from);
        const along = rel.dot(dir);
        if (along < 0 || along > len) continue;
        const radial = rel.addScaledVector(dir, -along).length();
        if (radial > maxR) maxR = radial;
      }
      expect(maxR, `${t.name} tunnel max graft radius`).toBeLessThanOrEqual(t.r * 1.005);
    }
    implants.dispose();
  });
});

describe("hardware geometry", () => {
  /** Faces of `geo` for which `outward` holds, given the face's normal by its winding, its centre and its vertices. */
  function facesWhere(geo: BufferGeometry, outward: (n: Vector3, centre: Vector3, v: [number, number, number]) => boolean) {
    const pos = geo.getAttribute("position"), idx = geo.index!;
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e = new Vector3(), m = new Vector3();
    let held = 0, total = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const v: [number, number, number] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
      a.fromBufferAttribute(pos, v[0]); b.fromBufferAttribute(pos, v[1]); c.fromBufferAttribute(pos, v[2]);
      n.subVectors(b, a).cross(e.subVectors(c, a));
      if (n.lengthSq() < 1e-24) continue;
      total++;
      if (outward(n, m.copy(a).add(b).add(c).divideScalar(3), v)) held++;
    }
    return { held, total };
  }
  /** A graft is built ring by ring, each ring a run of loops round an axis: the centre of the loops a face joins. */
  function loopCentre(geo: BufferGeometry, size: number) {
    const pos = geo.getAttribute("position");
    const centres: Vector3[] = [];
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      const k = Math.floor(i / size);
      centres[k] ??= new Vector3();
      centres[k].addScaledVector(p.fromBufferAttribute(pos, i), 1 / size);
    }
    return (v: [number, number, number]) => v.reduce((sum, i) => sum.add(centres[Math.floor(i / size)]), new Vector3()).divideScalar(3);
  }
  const curve = new CatmullRomCurve3([new Vector3(0, -0.4, 0.1), new Vector3(0.05, 0, 0), new Vector3(0.2, 0.35, -0.1)]);
  const ringSize = (ringU: Float32Array) => ringU.filter((u) => u === ringU[0]).length;

  // Every hardware material draws front faces only: a face wound inwards hides the near wall and shows the far
  // one lit from behind, on the left knee one way and on a mirrored right knee the other.
  it("winds every face of the braided graft, the bone-tendon-bone graft and the screw outwards, as their normals point", () => {
    const ham = buildQuadrupledGraftGeometry(curve, 0.04, 60);
    // Four strands to a ring, each its own loop.
    const strand = loopCentre(ham.geometry, ringSize(ham.ringU) / 4);
    const hamFaces = facesWhere(ham.geometry, (n, centre, v) => n.dot(centre.sub(strand(v))) > 0);
    expect(hamFaces.held).toBe(hamFaces.total);
    // Its normals are set by hand, so they must agree with the winding too.
    const nor = ham.geometry.getAttribute("normal");
    const agree = facesWhere(ham.geometry, (n, _c, v) => v.reduce((sum, i) => sum + n.dot(new Vector3().fromBufferAttribute(nor, i)), 0) > 0);
    expect(agree.held).toBe(agree.total);

    const btb = buildBTBGraftGeometry(curve, 0.04, 56);
    const ring = loopCentre(btb.geometry, ringSize(btb.ringU));
    const btbFaces = facesWhere(btb.geometry, (n, centre, v) => n.dot(centre.sub(ring(v))) > 0);
    expect(btbFaces.held).toBe(btbFaces.total);

    // The screw's body faces away from its axis; its two end recesses face along it, away from its middle.
    const screw = buildInterferenceScrewGeometry(1, 1);
    const middle = new Vector3(0, 0.5, 0);
    const screwFaces = facesWhere(screw, (n, centre) =>
      n.dot(new Vector3(centre.x, 0, centre.z)) > 0 || n.dot(centre.clone().sub(middle)) > 0);
    expect(screwFaces.held).toBe(screwFaces.total);
  });
});
