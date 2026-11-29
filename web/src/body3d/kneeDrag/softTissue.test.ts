import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3 } from "three";
import { CALIBRATION, lowerMatrix } from "./drag";
import { KNEECAP_SHARE, Screw, SoftTissue, carried, shares } from "./softTissue";
import { acrossShare, HUSH_KEEPS } from "../motions";

const line = CALIBRATION.joint.line;

function strip(id: string, ys: number[]) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(ys.flatMap((y) => [0.1, y, 0.05])), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(ys.flatMap(() => [0, 0, 1])), 3));
  const mesh = new Mesh(g);
  mesh.updateMatrix();
  return { id, group: "muscle", mesh };
}

describe("what crosses the knee", () => {
  it("is everything but bone, cartilage, menisci and the ACL", () => {
    expect(carried("sartorius_muscle", "muscle")).toBe(true);
    expect(carried("patella", "bone")).toBe(true);
    expect(carried("tibia", "bone")).toBe(false);
    expect(carried("anterior_cruciate_ligament", "ligament")).toBe(false);
  });

  it("stays with the thigh above the joint and goes with the shin below it", () => {
    const s = shares("sartorius_muscle", [0, line + 1, 0, 0, line, 0, 0, line - 1, 0]);
    expect(s[0]).toBe(0);
    expect(s[1]).toBeCloseTo(0.5);
    expect(s[2]).toBe(1);
  });

  it("moves the kneecap as one piece", () => {
    expect([...shares("patella", [0, 1, 0, 0, -1, 0])]).toEqual([KNEECAP_SHARE, KNEECAP_SHARE].map(Math.fround));
  });
});

describe("a share of a movement", () => {
  const whole = lowerMatrix({ slide: 0.02, twist: 0.05, bend: 1 });
  const screw = new Screw().set(whole);

  it("is nothing at 0 and all of it at 1", () => {
    const p = new Vector3(0.2, -0.4, 0.1);
    expect(p.clone().applyMatrix4(screw.at(0, new Matrix4())).distanceTo(p)).toBeLessThan(1e-9);
    expect(p.clone().applyMatrix4(screw.at(1, new Matrix4())).distanceTo(p.clone().applyMatrix4(whole))).toBeLessThan(1e-6);
  });

  it("adds up: two halves make the whole", () => {
    const half = screw.at(0.5, new Matrix4());
    const p = new Vector3(0.2, -0.4, 0.1);
    expect(p.clone().applyMatrix4(half).applyMatrix4(half).distanceTo(p.clone().applyMatrix4(whole))).toBeLessThan(1e-6);
  });
});

describe("the soft parts of the knee", () => {
  it("bend with the lower leg and come back to the bit", () => {
    const piece = strip("sartorius_muscle", [line + 1, line, line - 1]);
    const rest = Float32Array.from(piece.mesh.geometry.getAttribute("position").array);
    const soft = new SoftTissue([piece]);
    const lower = lowerMatrix({ slide: 0, twist: 0, bend: 1 });
    soft.set(lower);
    soft.sync();
    const at = piece.mesh.geometry.getAttribute("position").array;
    expect([...at.slice(0, 3)]).toEqual([...rest.slice(0, 3)]);
    const foot = new Vector3().fromArray(rest, 6).applyMatrix4(lower);
    expect(new Vector3().fromArray(at, 6).distanceTo(foot)).toBeLessThan(1e-5);
    soft.rest();
    expect([...piece.mesh.geometry.getAttribute("position").array]).toEqual([...rest]);
  });

  it("leaves a hidden piece alone", () => {
    const piece = strip("sartorius_muscle", [line + 1, line - 1]);
    const rest = [...piece.mesh.geometry.getAttribute("position").array];
    piece.mesh.visible = false;
    const soft = new SoftTissue([piece]);
    soft.set(lowerMatrix({ slide: 0, twist: 0, bend: 1 }));
    soft.sync();
    expect([...piece.mesh.geometry.getAttribute("position").array]).toEqual(rest);
  });

  it("keeps the kneecap seated in the trochlear groove during pure anterior tibial slide while gliding normally in flexion", () => {
    const patella = { ...strip("patella", [0.02, -0.02]), group: "bone" };
    const soft = new SoftTissue([patella]);
    const p = new Vector3(0, 0, 0.25);

    // Pure anterior tibial slide (Lachman without flexion): kneecap must stay seated (dz ~ 0).
    soft.set(lowerMatrix({ slide: 0.08, twist: 0, bend: 0 }));
    const afterSlide = p.clone().applyMatrix4(patella.mesh.matrix);
    expect(afterSlide.z - p.z).toBeCloseTo(0, 6);
    expect(afterSlide.distanceTo(p)).toBeCloseTo(0, 6);

    // Pure flexion (bend = 1 rad): kneecap glides smoothly down the trochlea by KNEECAP_SHARE (0.4).
    const flex = lowerMatrix({ slide: 0, twist: 0, bend: 1 });
    soft.set(flex);
    const expected = p.clone().applyMatrix4(new Screw().set(flex).at(KNEECAP_SHARE, new Matrix4()));
    const afterFlex = p.clone().applyMatrix4(patella.mesh.matrix);
    expect(afterFlex.distanceTo(expected)).toBeLessThan(1e-2);
    expect(afterFlex.y).toBeLessThan(p.y);
  });
});

describe("stepping back for a movement", () => {
  it("hides what cannot bend, keeps the joint whole and the leg see-through", () => {
    expect(acrossShare("sartorius_muscle", "muscle", 1, false)).toBe(0);
    expect(acrossShare("posterior_cruciate_ligament", "ligament", 1, true)).toBe(1);
    expect(acrossShare("sartorius_muscle", "muscle", 1, true)).toBeCloseTo(HUSH_KEEPS);
  });
});
