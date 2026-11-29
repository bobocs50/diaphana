import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import {
  BACK_SHARE, CALIBRATION, HELD_SHARE, INJURY, INJURY_SECONDS, MODES, PIVOT_SHIFT_SECONDS, REST, SHOW_SECONDS, atRest, clampPose, injuryFrame, injuryMatrix, lowerMatrix, pivotShiftMatrix, pivotShiftPose, respond, showInput,
  softStop, spanWeight, springBack, tension, tornShare,
} from "./drag";

const c = CALIBRATION.clamps;

describe("calibration", () => {
  it("was read off the knee pack: the ACL runs from high and behind on the thigh to low and in front on the shin", () => {
    const { femur, tibia } = CALIBRATION.acl;
    expect(femur[1]).toBeGreaterThan(tibia[1]);
    expect(femur[2]).toBeLessThan(tibia[2]);
  });

  it("gives every axis a limit above zero", () => {
    for (const v of Object.values(c)) expect(v).toBeGreaterThan(0);
    expect(CALIBRATION.tornReach.length).toBeGreaterThan(1);
  });
});

describe("softStop", () => {
  it("follows small drags and never passes its stop", () => {
    expect(softStop(0.001, 1)).toBeCloseTo(0.001, 5);
    expect(softStop(100, 0.5)).toBeLessThanOrEqual(0.5);
    expect(softStop(-100, 0.5)).toBeGreaterThanOrEqual(-0.5);
    expect(softStop(1, 0)).toBe(0);
  });
});

describe("respond", () => {
  const hard = { forward: 10, bend: 0 };

  it("stops the shin softly when the ACL or the new ligament holds, the same in both", () => {
    const healthy = respond("healthy", hard), graft = respond("graft", hard);
    expect(healthy.slide).toBeLessThanOrEqual(c.forward * HELD_SHARE);
    expect(healthy.slide).toBeGreaterThan(c.forward * HELD_SHARE * 0.99);
    expect(healthy.twist).toBe(0);
    expect(graft).toEqual(healthy);
  });

  it("lets the torn knee's shin slide further forward and turn inward", () => {
    const torn = respond("torn", hard), healthy = respond("healthy", hard);
    expect(torn.slide).toBeGreaterThan(healthy.slide * 2);
    expect(torn.twist).toBeGreaterThan(0);
    expect(torn.slide).toBeLessThanOrEqual(c.forward * tornShare(0));
  });

  it("holds the shin the same way backwards in every mode", () => {
    const back = MODES.map((m) => respond(m, { forward: -10, bend: 0 }));
    for (const p of back) expect(p).toEqual(back[0]);
    expect(back[0].slide).toBeGreaterThanOrEqual(-c.back * BACK_SHARE);
  });

  it("bends only forwards of straight, and not past the calibrated bend", () => {
    expect(respond("healthy", { forward: 0, bend: -1 }).bend).toBe(0);
    expect(respond("healthy", { forward: 0, bend: 99 }).bend).toBeLessThanOrEqual(c.bend);
  });

  it("never leaves the clamps, whatever the drag", () => {
    for (const mode of MODES) for (const forward of [-5, -0.01, 0, 0.01, 0.05, 5]) for (const bend of [0, 0.3, 0.8, 5]) {
      const p = respond(mode, { forward, bend });
      expect(clampPose(p)).toEqual(p);
    }
  });
});

describe("tension", () => {
  it("is drawn tight at the stop, slack at rest and never on a torn ACL", () => {
    expect(tension("healthy", REST)).toBe(0);
    expect(tension("healthy", respond("healthy", { forward: 10, bend: 0 }))).toBeGreaterThan(0.99);
    expect(tension("torn", respond("torn", { forward: 10, bend: 0 }))).toBe(0);
  });
});

describe("lowerMatrix", () => {
  it("leaves the pivot where it is and moves the shin's front forward and inward when torn", () => {
    const pivot = new Vector3(...CALIBRATION.pivot);
    expect(pivot.clone().applyMatrix4(lowerMatrix({ slide: 0, twist: 0.1, bend: 0.4 })).distanceTo(pivot)).toBeCloseTo(0, 9);
    const front = new Vector3(...CALIBRATION.acl.tibia);
    const moved = front.clone().applyMatrix4(lowerMatrix(respond("torn", { forward: 10, bend: 0 })));
    expect(moved.z).toBeGreaterThan(front.z);
    expect(moved.x).toBeLessThan(front.x);
  });

  it("swings the foot backwards when the knee bends", () => {
    const foot = new Vector3(CALIBRATION.pivot[0], -0.6, 0);
    expect(foot.clone().applyMatrix4(lowerMatrix({ slide: 0, twist: 0, bend: 0.6 })).z).toBeLessThan(foot.z);
  });
});

describe("spanWeight", () => {
  it("is 0 high above the joint line, 1 far below it and in between on it", () => {
    const { line, band } = CALIBRATION.joint;
    expect(spanWeight(line + band)).toBe(0);
    expect(spanWeight(line - band)).toBe(1);
    expect(spanWeight(line)).toBeCloseTo(0.5, 5);
  });
});

describe("springBack", () => {
  it("brings a released shin back to rest without overshooting past straight", () => {
    let state = { pose: respond("torn", { forward: 10, bend: 0.5 }), vel: { ...REST } };
    let minBend = Infinity;
    for (let i = 0; i < 240; i++) {
      state = springBack(state.pose, state.vel, 1 / 60);
      minBend = Math.min(minBend, state.pose.bend);
    }
    expect(atRest(state.pose)).toBe(true);
    expect(minBend).toBeGreaterThan(-1e-3);
  });
});

describe("showInput", () => {
  it("starts and ends at rest and pulls hard enough to reach the stop", () => {
    expect(showInput(0)).toEqual({ forward: 0, bend: 0 });
    expect(showInput(SHOW_SECONDS).forward).toBeCloseTo(0, 9);
    expect(showInput(SHOW_SECONDS).bend).toBeCloseTo(0, 9);
    const peak = respond("healthy", showInput(SHOW_SECONDS / 2));
    expect(tension("healthy", peak)).toBeGreaterThan(0.95);
  });
});

describe("the injury movement (D-032)", () => {
  it("starts and ends at rest, whole at the start and torn at the end", () => {
    const first = injuryFrame(0), last = injuryFrame(INJURY_SECONDS);
    for (const f of [first, last]) expect([f.bend, f.twist, f.buckle].every((v) => Math.abs(v) < 1e-9)).toBe(true);
    expect(first.torn).toBe(false);
    expect(last.torn).toBe(true);
    expect(new Vector3(0.3, -0.6, 0.2).applyMatrix4(injuryMatrix(last)).distanceTo(new Vector3(0.3, -0.6, 0.2))).toBeCloseTo(0, 9);
  });

  it("tears once, while the knee is giving way, and never heals again", () => {
    const frames = Array.from({ length: 201 }, (_, i) => injuryFrame((i / 200) * INJURY_SECONDS));
    const tear = frames.findIndex((f) => f.torn);
    expect(frames.slice(tear).every((f) => f.torn)).toBe(true);
    expect(frames[tear].buckle).toBeGreaterThan(INJURY.buckle * 0.5);
    expect(frames[tear - 1].buckle).toBeGreaterThan(frames[tear - 2].buckle);
  });

  it("buckles inward and twists inward together, within what the bones allow", () => {
    const frames = Array.from({ length: 201 }, (_, i) => injuryFrame((i / 200) * INJURY_SECONDS));
    expect(Math.max(...frames.map((f) => f.buckle))).toBeCloseTo(INJURY.buckle, 6);
    expect(Math.max(...frames.map((f) => f.twist))).toBeCloseTo(CALIBRATION.clamps.twist, 6);
    for (const f of frames) {
      expect(f.buckle >= 0 && f.twist >= 0 && f.bend >= 0).toBe(true);
      expect(f.twist / CALIBRATION.clamps.twist).toBeCloseTo(f.buckle / INJURY.buckle, 9);
    }
  });

  it("swings the foot outward, away from the medial side, and leaves the joint line's centre where it is", () => {
    const [x, , z] = CALIBRATION.pivot, line = CALIBRATION.joint.line;
    const m = injuryMatrix({ bend: 0, twist: 0, buckle: INJURY.buckle, torn: true });
    expect(new Vector3(x, line - 0.5, z).applyMatrix4(m).x).toBeGreaterThan(x);
    expect(new Vector3(x, line, z).applyMatrix4(m).distanceTo(new Vector3(x, line, z))).toBeCloseTo(0, 9);
  });

  it("ramps stress into rupture, adds anterior shear give within forward clamp, recoils elastically and fades bone bruise", () => {
    const before = injuryFrame(0.43 * INJURY_SECONDS);
    const after = injuryFrame(0.50 * INJURY_SECONDS);
    const end = injuryFrame(INJURY_SECONDS);
    expect(before.torn).toBe(false);
    expect(before.stress).toBeGreaterThan(0.95);
    expect(before.recoil).toBe(0);
    expect(before.bruise).toBe(0);

    expect(after.torn).toBe(true);
    expect(after.stress).toBe(0);
    expect(after.slide).toBeGreaterThan(before.slide * 1.4);
    expect(after.slide).toBeLessThanOrEqual(c.forward);
    expect(after.recoil).toBeGreaterThan(0.5);
    expect(after.bruise).toBeGreaterThan(0.5);

    expect(end.slide).toBeCloseTo(0, 9);
    expect(end.drop).toBeCloseTo(0, 9);
    expect(end.stress).toBe(0);
    expect(end.recoil).toBe(1);
    expect(end.bruise).toBeCloseTo(0, 9);
  });

  it("weights injury mechanisms by trigger while keeping anterior shear inside forward clamp", () => {
    const peakOf = (trigger: "turning" | "landing" | "contact" | null) => {
      const frames = Array.from({ length: 101 }, (_, i) => injuryFrame((i / 100) * INJURY_SECONDS, CALIBRATION, trigger));
      return {
        twist: Math.max(...frames.map((f) => f.twist)),
        buckle: Math.max(...frames.map((f) => f.buckle)),
        slide: Math.max(...frames.map((f) => f.slide)),
        drop: Math.max(...frames.map((f) => f.drop)),
        bend: Math.max(...frames.map((f) => f.bend)),
      };
    };
    const base = peakOf(null), turn = peakOf("turning"), land = peakOf("landing"), contact = peakOf("contact");
    expect(turn.twist).toBeGreaterThan(base.twist * 1.15);
    expect(turn.buckle).toBeGreaterThan(base.buckle * 1.04);
    expect(land.drop).toBeGreaterThan(base.drop * 1.35);
    expect(land.slide).toBeGreaterThan(base.slide * 1.1);
    expect(land.slide).toBeLessThanOrEqual(c.forward);
    expect(land.bend).toBeGreaterThan(base.bend * 1.05);
    expect(contact.buckle).toBeGreaterThan(base.buckle * 1.18);
  });
});

describe("pivotShiftPose", () => {
  it("starts and ends at rest, subluxates in flexion, and snaps back cleanly during the reduction clunk", () => {
    const first = pivotShiftPose(0), last = pivotShiftPose(PIVOT_SHIFT_SECONDS);
    expect(atRest(first.pose)).toBe(true);
    expect(atRest(last.pose)).toBe(true);
    expect(first.buckle).toBe(0);
    expect(last.buckle).toBe(0);

    const subluxed = pivotShiftPose(0.45 * PIVOT_SHIFT_SECONDS);
    const clunking = pivotShiftPose(0.605 * PIVOT_SHIFT_SECONDS);
    const reduced = pivotShiftPose(0.68 * PIVOT_SHIFT_SECONDS);

    expect(subluxed.pose.slide).toBeGreaterThan(c.forward * 0.6);
    expect(subluxed.pose.twist).toBeGreaterThan(c.twist * 0.7);
    expect(subluxed.buckle).toBeCloseTo(0.065, 4);
    expect(clunking.clunk).toBeGreaterThan(0.95);
    expect(reduced.pose.slide).toBeCloseTo(0, 6);
    expect(reduced.pose.twist).toBeCloseTo(0, 6);
    expect(reduced.clunk).toBe(0);

    for (let i = 0; i <= 100; i++) {
      const f = pivotShiftPose((i / 100) * PIVOT_SHIFT_SECONDS);
      expect(clampPose(f.pose)).toEqual(f.pose);
    }
    const id = pivotShiftMatrix(last);
    expect(new Vector3(0.2, -0.4, 0.1).applyMatrix4(id).distanceTo(new Vector3(0.2, -0.4, 0.1))).toBeCloseTo(0, 9);
  });
});
