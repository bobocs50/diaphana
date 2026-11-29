import { describe, expect, it } from "vitest";
import { Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, ShaderLib, Vector3, type IUniform } from "three";
import regions from "../../../../frontend/public/anatomy/regions.json";
import { CALIBRATION, injuryFrame, injuryMatrix, lowerMatrix, spanWeight } from "./drag";
import { KNEECAP_SHARE, Screw, SOFT_BAND } from "./softTissue";
import { BodyLeg, bendPoint, bendShader, legFrame, legShare, legTurn, pieceShare } from "./bodyLeg";

// The knee root as the stage places it in the body (stageScene.ts applyRegion); the right one is mirrored.
const kneeOf = (r: { position: number[]; scale: number[] }) => new Matrix4().compose(new Vector3().fromArray(r.position), new Quaternion(), new Vector3().fromArray(r.scale));
const KNEES = { left: kneeOf(regions["left-knee"]), right: kneeOf(regions["right-knee"]) };
const inBody = (knee: Matrix4, lower: Matrix4) => knee.clone().multiply(lower).multiply(knee.clone().invert());
const share = (p: Vector3, knee: Matrix4, fixed = -1) => legShare(p.x, p.y, p.z, legFrame(knee), fixed);
const line = CALIBRATION.joint.line;

describe.each(Object.entries(KNEES))("the body's %s leg", (side, knee) => {
  const sign = side === "left" ? 1 : -1;

  it("takes the knee pack's share at the same height, so the two bend at one place", () => {
    for (const y of [line + 1, line + SOFT_BAND / 4, line, line - SOFT_BAND / 3, line - 2]) {
      const p = new Vector3(0.1, y, 0.05).applyMatrix4(knee);
      expect(share(p, knee)).toBeCloseTo(spanWeight(y, CALIBRATION, SOFT_BAND), 9);
    }
  });

  it("moves nothing of the other leg, the hands or the trunk", () => {
    // Body metres, +x the patient's left (body.manifest.json): a foot, a fingertip, the hip, the belly.
    expect(share(new Vector3(-0.08 * sign, 0.03, 0.05), knee)).toBe(0);
    expect(share(new Vector3(0.28 * sign, 0.73, 0.08), knee)).toBe(0);
    expect(share(new Vector3(0.1 * sign, 0.95, 0), knee)).toBe(0);
    expect(share(new Vector3(0, 1.1, 0.1), knee)).toBe(0);
    expect(share(new Vector3(0.08 * sign, 0.03, 0.05), knee)).toBe(1);
    // A whole bone of the other leg stays too.
    expect(share(new Vector3(-0.07 * sign, 0.25, 0), knee, 1)).toBe(0);
  });

  it("spreads a stretched bend about the band's own middle, and leaves an unstretched one as it was", () => {
    const f = legFrame(knee), at = (y: number) => new Vector3(0.1, y, 0.05).applyMatrix4(knee);
    const of = (y: number, stretch?: number) => { const p = at(y); return legShare(p.x, p.y, p.z, f, -1, stretch); };
    const middle = f.top - f.band / 2;
    for (const y of [f.top + 1, f.top, middle, f.top - f.band, f.top - f.band - 1]) expect(of(y, 1)).toBe(of(y));
    expect(of(middle, 2.6)).toBeCloseTo(0.5, 9);
    // Where the short band has already ended, the stretched one is still on its way: no fold where they meet.
    expect(of(f.top, 2.6)).toBeGreaterThan(0);
    expect(of(f.top - f.band, 2.6)).toBeLessThan(1);
    expect(of(middle + 1.31 * f.band, 2.6)).toBe(0);
    expect(of(middle - 1.31 * f.band, 2.6)).toBe(1);
  });

  it("bends as the pack's lower leg and its soft parts bend, at every share", () => {
    for (const lower of [lowerMatrix({ slide: 0.06, twist: 0.05, bend: 1 }), injuryMatrix(injuryFrame(2))]) {
      const screw = new Screw().set(lower), turn = legTurn(inBody(knee, lower)), m = new Matrix4();
      for (const s of [0, 0.25, 0.5, 1]) {
        const p = new Vector3(0.05, line - 1.5, 0.1);
        const pack = p.clone().applyMatrix4(screw.at(s, m)).applyMatrix4(knee);
        expect(bendPoint(p.clone().applyMatrix4(knee), s, turn).distanceTo(pack)).toBeLessThan(1e-9);
      }
    }
  });

  it("swings the foot back and up when the knee bends, on either side", () => {
    const turn = legTurn(inBody(knee, lowerMatrix({ slide: 0, twist: 0, bend: 1 })));
    const foot = new Vector3(0.08 * sign, 0.03, 0.05), bent = bendPoint(foot, share(foot, knee), turn);
    expect(bent.z).toBeLessThan(foot.z - 0.2);
    expect(bent.y).toBeGreaterThan(foot.y + 0.1);
    expect(Math.abs(bent.x - foot.x)).toBeLessThan(1e-6);
  });

  it("gives the leg's own bones one share each, as the pack's bones move", () => {
    expect(pieceShare(`${side}_tibia`)).toBe(1);
    expect(pieceShare(`${side}_fibula`)).toBe(1);
    expect(pieceShare(`${side}_patella`)).toBe(KNEECAP_SHARE);
    expect(pieceShare(`${side}_femur`)).toBe(0);
    expect(pieceShare(`${side}_fibularis_longus`)).toBe(-1);
  });
});

describe("the movement handed to the shader", () => {
  it("is a plain shift for a tiny turn, which is as good and keeps the shader's sums near the leg", () => {
    const body = inBody(KNEES.left, lowerMatrix({ slide: 0.02, twist: 0, bend: 1e-6 }));
    const turn = legTurn(body), p = new Vector3(0.08, 0.2, 0.02);
    expect(turn.angle).toBe(0);
    expect(turn.centre.length()).toBe(0);
    expect(bendPoint(p, 1, turn).distanceTo(p.clone().applyMatrix4(body))).toBeLessThan(1e-6);
  });

  it("is rest when the lower leg does not move, and knows which side is open", () => {
    const leg = new BodyLeg();
    leg.set(new Matrix4(), KNEES.left);
    expect(leg.bent).toBe(false);
    leg.set(lowerMatrix({ slide: 0, twist: 0, bend: 0.5 }), KNEES.right);
    expect(leg.bent).toBe(true);
    expect(leg.uniforms.uLegSide.value).toBe(-1);
    leg.set(lowerMatrix({ slide: 0, twist: 0, bend: 0.5 }), KNEES.left);
    expect(leg.uniforms.uLegSide.value).toBe(1);
    leg.rest();
    expect(leg.bent).toBe(false);
  });
});

describe("the bend in three's shaders", () => {
  for (const [name, source] of [["standard", ShaderLib.standard.vertexShader], ["basic", ShaderLib.basic.vertexShader]] as const) {
    it(`finds its places in the ${name} vertex shader`, () => {
      const shader = { vertexShader: source, uniforms: {} as Record<string, IUniform> };
      bendShader(shader, new BodyLeg().uniforms, { value: -1 });
      const code = shader.vertexShader;
      const uses = code.split("legShareOf(position)").length - 1;
      expect(uses).toBe(2);
      expect(code.indexOf("float legShareOf(")).toBeLessThan(code.indexOf("legShareOf(position)"));
      expect(code.indexOf("transformed = uLegCentre")).toBeGreaterThan(code.indexOf("#include <begin_vertex>"));
      expect(Object.keys(shader.uniforms)).toEqual(expect.arrayContaining(["uLegOn", "uLegShare", "uLegStretch", "uLegUp", "uLegAxis", "uLegAngle"]));
    });
  }

  it("shares one set of uniforms across the body's materials, with each piece's own share", () => {
    const leg = new BodyLeg();
    const a = leg.install(new MeshStandardMaterial()), b = leg.install(new MeshBasicMaterial(), 1);
    const sa = { vertexShader: ShaderLib.standard.vertexShader, uniforms: {} as Record<string, IUniform> };
    const sb = { vertexShader: ShaderLib.basic.vertexShader, uniforms: {} as Record<string, IUniform> };
    a.onBeforeCompile(sa as never, null as never);
    b.onBeforeCompile(sb as never, null as never);
    expect(sa.uniforms.uLegAxis).toBe(sb.uniforms.uLegAxis);
    expect([sa.uniforms.uLegShare.value, sb.uniforms.uLegShare.value]).toEqual([-1, 1]);
    expect([sa.uniforms.uLegStretch.value, sb.uniforms.uLegStretch.value]).toEqual([1, 1]);
    const wide = leg.install(new MeshBasicMaterial(), -1, 2.6), sw = { vertexShader: ShaderLib.basic.vertexShader, uniforms: {} as Record<string, IUniform> };
    wide.onBeforeCompile(sw as never, null as never);
    expect(sw.uniforms.uLegStretch.value).toBe(2.6);
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
  });
});
