// The whole body's leg below the open knee goes with the knee pack's lower leg, bent across the same joint line
// and band as the pack's own soft parts (softTissue.ts), so the pack's bones no longer swing out of a body leg
// that stands still and the two stay on each other. The body is a handful of merged meshes of up to 1.8 million
// points, too many to move on the processor and send to the graphics card each frame, so each point's share of
// the movement is worked out in the vertex shader from where the point stands: nothing is kept per point, and a
// frame sends a few numbers. Illustration, not measurement (D-028).
import { Matrix4, Vector3, Vector4, type IUniform, type Material } from "three";
import { CALIBRATION, type Calibration } from "./drag";
import { isIdentity, KNEECAP_SHARE, Screw, SOFT_BAND } from "./softTissue";

/** Where the open leg is, as the shader needs it. */
export interface LegFrame {
  /** The row of the body-to-knee matrix that gives a body point's height in pack units: up · (x, y, z, 1). */
  up: [number, number, number, number];
  /** The top of the band and its height, in pack units: the band of the pack's own soft parts. */
  top: number;
  band: number;
  /** +1 when the open leg is on the body's +x side (the patient's left), -1 when on the other. */
  side: number;
}

/** The frame of the open leg, from the knee root's matrix in the body's space (it may mirror: the right knee does). */
export function legFrame(knee: Matrix4, cal: Calibration = CALIBRATION, band = SOFT_BAND): LegFrame {
  const e = knee.clone().invert().elements;
  const pivot = new Vector3(...cal.pivot).applyMatrix4(knee);
  return { up: [e[1], e[5], e[9], e[13]], top: cal.joint.line + band / 2, band, side: Math.sign(pivot.x) };
}

/**
 * A body point's share of the lower leg's movement: by height, as the pack's soft parts take theirs, on the open
 * leg's side of the body and nowhere else. Below the knee the two legs stand apart, no point of either within 2 cm
 * of the midline in the light body or the full one, and the hands end well above the band (measured on body.glb
 * and the atlas model), so the side of x = 0 is all it takes to keep the other leg still. `fixed` gives a whole
 * piece one share. `stretch` spreads the bend over that many times the band, about the band's own middle: the
 * skin, which lies far from the joint's axis, folds over itself behind a bent knee when it takes the whole bend
 * within the short band of the pack's soft parts. The vertex shader below does the same sums.
 */
export function legShare(x: number, y: number, z: number, f: LegFrame, fixed = -1, stretch = 1): number {
  if (x * f.side <= 0) return 0;
  if (fixed >= 0) return fixed;
  const band = f.band * stretch;
  const t = Math.min(1, Math.max(0, (f.top + (band - f.band) * 0.5 - (f.up[0] * x + f.up[1] * y + f.up[2] * z + f.up[3])) / band));
  return t * t * (3 - 2 * t);
}

/**
 * The share a bone of the body that the knee pack stands in for takes as one piece, as the pack's own bones do:
 * the thigh bone stays, the shin and calf bones go with the lower leg, the kneecap rides between. A bone bent
 * by height would fold its own end. -1 for every other structure: its points take their shares by height.
 */
export function pieceShare(id: string): number {
  const bone = /^(?:left|right)_(femur|tibia|fibula|patella)$/.exec(id)?.[1];
  return bone === "patella" ? KNEECAP_SHARE : bone === "femur" ? 0 : bone ? 1 : -1;
}

/** The movement of the lower leg as a screw, in the numbers the shader takes. */
export interface LegTurn { axis: Vector3; centre: Vector3; along: Vector3; angle: number }

/**
 * Below this turn the movement is taken as a plain shift: the axis of a tiny turn that comes with a slide lies
 * far off, and the shader's 32-bit sums round there by more than the turn moves the leg.
 */
const TINY_TURN = 1e-4;

export function legTurn(body: Matrix4, screw = new Screw(), out: LegTurn = { axis: new Vector3(1, 0, 0), centre: new Vector3(), along: new Vector3(), angle: 0 }): LegTurn {
  const s = screw.set(body).parts();
  if (s.angle < TINY_TURN) {
    out.angle = 0;
    out.centre.set(0, 0, 0);
    out.along.setFromMatrixPosition(body);
    return out;
  }
  out.angle = s.angle;
  out.axis.copy(s.axis);
  out.centre.copy(s.centre);
  out.along.copy(s.along);
  return out;
}

/** Where the shader puts a point with this share: the same turn about the same axis, then the slide. For checks. */
export function bendPoint(p: Vector3, share: number, t: LegTurn, out = new Vector3()): Vector3 {
  const a = t.angle * share, c = Math.cos(a), s = Math.sin(a);
  const v = p.clone().sub(t.centre);
  const turned = v.clone().multiplyScalar(c).add(new Vector3().crossVectors(t.axis, v).multiplyScalar(s)).addScaledVector(t.axis, t.axis.dot(v) * (1 - c));
  return out.copy(t.centre).add(turned).addScaledVector(t.along, share);
}

const HEAD = /* glsl */ `
uniform float uLegOn;
uniform float uLegShare;
uniform float uLegStretch;
uniform float uLegSide;
uniform vec4 uLegUp;
uniform float uLegTop;
uniform float uLegBand;
uniform vec3 uLegAxis;
uniform vec3 uLegCentre;
uniform vec3 uLegAlong;
uniform float uLegAngle;
float legShareOf(vec3 p) {
  if (uLegOn < 0.5 || p.x * uLegSide <= 0.0) return 0.0;
  if (uLegShare >= 0.0) return uLegShare;
  float band = uLegBand * uLegStretch;
  float t = clamp((uLegTop + (band - uLegBand) * 0.5 - dot(uLegUp.xyz, p) - uLegUp.w) / band, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
vec3 legTurn(vec3 v, float share) {
  float a = uLegAngle * share;
  float c = cos(a), s = sin(a);
  return v * c + cross(uLegAxis, v) * s + uLegAxis * (dot(uLegAxis, v) * (1.0 - c));
}
`;
// A point that does not move is left as three computes it, so at rest the body is drawn to the bit as before.
const NORMAL = /* glsl */ `
float legNormalShare = legShareOf(position);
if (legNormalShare > 0.0) objectNormal = legTurn(objectNormal, legNormalShare);
`;
const POSITION = /* glsl */ `
float legPointShare = legShareOf(position);
if (legPointShare > 0.0) transformed = uLegCentre + legTurn(transformed - uLegCentre, legPointShare) + uLegAlong * legPointShare;
`;

type Shader = { vertexShader: string; uniforms: Record<string, IUniform> };

/** Puts the bend into one of three's own vertex shaders: the standard one of the body, the basic one of its outline. */
export function bendShader(shader: Shader, uniforms: Record<string, IUniform>, share: IUniform<number>, stretch: IUniform<number> = { value: 1 }): void {
  Object.assign(shader.uniforms, uniforms, { uLegShare: share, uLegStretch: stretch });
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${HEAD}`)
    .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${NORMAL}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${POSITION}`);
}

/**
 * The whole body's leg below the open knee. `set` is given where the pack's lower leg is; every material handed
 * to `install` draws the body's leg there, in every pass three makes of it, as they share one set of uniforms.
 * The body's meshes stand in the body's own space (body.glb and the full model carry no node transforms), which
 * is the space the shader bends in. Picking and labels stay with the leg at rest.
 */
export class BodyLeg {
  readonly uniforms = {
    uLegOn: { value: 0 }, uLegSide: { value: 0 }, uLegUp: { value: new Vector4() }, uLegTop: { value: 0 }, uLegBand: { value: 1 },
    uLegAxis: { value: new Vector3(1, 0, 0) }, uLegCentre: { value: new Vector3() }, uLegAlong: { value: new Vector3() }, uLegAngle: { value: 0 },
  };
  private readonly screw = new Screw();
  private readonly turn: LegTurn = { axis: new Vector3(1, 0, 0), centre: new Vector3(), along: new Vector3(), angle: 0 };
  private readonly body = new Matrix4();
  private readonly back = new Matrix4();

  /** Whether the leg is drawn away from where it stands at rest, outside the bounds three would cull it by. */
  get bent(): boolean {
    return this.uniforms.uLegOn.value === 1;
  }

  /** `lower` is the lower leg's movement in the knee root's space, `knee` the root's matrix in the body's. No movement is rest. */
  set(lower: Matrix4, knee: Matrix4): void {
    if (isIdentity(lower)) return this.rest();
    const u = this.uniforms, f = legFrame(knee);
    u.uLegUp.value.fromArray(f.up);
    u.uLegTop.value = f.top;
    u.uLegBand.value = f.band;
    u.uLegSide.value = f.side;
    // The same movement seen from the body: a mirrored knee root mirrors the turn back, so it stays a turn.
    this.body.multiplyMatrices(knee, lower).multiply(this.back.copy(knee).invert());
    const t = legTurn(this.body, this.screw, this.turn);
    u.uLegAxis.value.copy(t.axis);
    u.uLegCentre.value.copy(t.centre);
    u.uLegAlong.value.copy(t.along);
    u.uLegAngle.value = t.angle;
    u.uLegOn.value = 1;
  }

  rest(): void {
    this.uniforms.uLegOn.value = 0;
  }

  /**
   * Has a material that draws the body draw it with the leg where it is; `share` is one share for the whole piece
   * (pieceShare), -1 for shares by height; `stretch` as in legShare. Before the material is first drawn: a
   * material changed later is compiled again, and Firefox stalls on that.
   */
  install<M extends Material>(material: M, share = -1, stretch = 1): M {
    const own: IUniform<number> = { value: share }, wide: IUniform<number> = { value: stretch };
    material.onBeforeCompile = (shader) => bendShader(shader, this.uniforms, own, wide);
    // The bend is the same code for every body material, so they can share programs as they did without it.
    material.customProgramCacheKey = () => "body-leg";
    return material;
  }
}
