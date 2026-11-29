import { describe, expect, it } from "vitest";
import {
  KNEE_SURGERY_SECONDS,
  PIN_PARK,
  femoralDrill,
  kneeSurgeryFrame,
  pinDepth,
  tibialDrill,
  kneeSurgerySettledFrame,
  kneeSurgeryStepOf,
  type GraftVariant,
  type KneeSurgeryFrame,
  type KneeSurgeryStep,
} from "./surgeryMotion";

const ALL_STEPS: readonly KneeSurgeryStep[] = [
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

const TEMP_INSTRUMENTS: readonly (keyof KneeSurgeryFrame)[] = [
  "scopeIn",
  "shaverIn",
  "stripperIn",
  "tibialPinIn",
  "tibialReamerIn",
  "femoralPinIn",
  "femoralCutterIn",
  "guidewireIn",
  "femoralGuidewireIn",
  "suturePass",
];

describe("kneeSurgeryStepOf", () => {
  it("maps every surgical step id from knee.json and returns null for non-surgery steps", () => {
    for (const step of ALL_STEPS) expect(kneeSurgeryStepOf(step)).toBe(step);
    expect(kneeSurgeryStepOf("why-replace")).toBeNull();
    expect(kneeSurgeryStepOf("prepare-hamstring")).toBeNull();
    expect(kneeSurgeryStepOf("close")).toBeNull();
    expect(kneeSurgeryStepOf("unknown-step")).toBeNull();
  });
});

describe("kneeSurgeryFrame invariants", () => {
  it("uses a 4.0 s tempo matching the stage timeline", () => {
    expect(KNEE_SURGERY_SECONDS).toBe(4.0);
  });

  it("keeps every channel finite and clamped to [0, 1] across all steps, variants, and progress values", () => {
    const samples = [-0.25, 0, 0.1, 0.25, 0.4, 0.5, 0.65, 0.8, 0.95, 1, 1.4];
    for (const step of ALL_STEPS) {
      for (const variant of ["hamstring", "patellar-tendon"] as readonly GraftVariant[]) {
        for (const t of samples) {
          const f = kneeSurgeryFrame(step, t, variant);
          for (const [k, v] of Object.entries(f)) {
            expect(Number.isFinite(v), `${step} ${variant} t=${t} ${k}`).toBe(true);
            expect(v, `${step} ${variant} t=${t} ${k}`).toBeGreaterThanOrEqual(0);
            expect(v, `${step} ${variant} t=${t} ${k}`).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it("retracts every temporary instrument cleanly to 0 at t = 1 (settled end / reduced motion)", () => {
    for (const step of ALL_STEPS) {
      for (const variant of ["hamstring", "patellar-tendon"] as readonly GraftVariant[]) {
        const end = kneeSurgerySettledFrame(step, variant);
        for (const key of TEMP_INSTRUMENTS) {
          expect(end[key], `${step} (${variant}) end.${key}`).toBe(0);
        }
      }
    }
  });

  it("fills the 0..1 timeline richly with activity in both early and late beats", () => {
    const diff = (a: KneeSurgeryFrame, b: KneeSurgeryFrame) =>
      Object.keys(a).reduce((sum, k) => sum + Math.abs(a[k as keyof KneeSurgeryFrame] - b[k as keyof KneeSurgeryFrame]), 0);
    for (const step of ALL_STEPS) {
      const f0 = kneeSurgeryFrame(step, 0);
      const f25 = kneeSurgeryFrame(step, 0.25);
      const f55 = kneeSurgeryFrame(step, 0.55);
      const f85 = kneeSurgeryFrame(step, 0.85);
      expect(diff(f0, f25), `${step} early beat active`).toBeGreaterThan(0.15);
      expect(diff(f25, f55) + diff(f55, f85), `${step} mid/late beats active`).toBeGreaterThan(0.15);
    }
  });
});

describe("kneeSurgeryFrame clinical choreography", () => {
  it("clear-remnant enters scope + oscillating shaver and monotonically removes the torn ACL remnant", () => {
    const mid = kneeSurgeryFrame("clear-remnant", 0.5);
    expect(mid.scopeIn).toBe(1);
    expect(mid.shaverIn).toBe(1);
    expect(mid.shaverSpin).toBeGreaterThan(0.3);
    expect(mid.remnantRemain).toBeGreaterThan(0.1);
    expect(mid.remnantRemain).toBeLessThan(0.9);

    let prev = 1;
    for (let i = 0; i <= 20; i++) {
      const r = kneeSurgeryFrame("clear-remnant", i / 20).remnantRemain;
      expect(r).toBeLessThanOrEqual(prev + 1e-9);
      prev = r;
    }
    expect(kneeSurgeryFrame("clear-remnant", 1).remnantRemain).toBe(0);
  });

  it("tunnels drills the tibial tunnel outside-in first, then the femoral one, leaving both drilled", () => {
    const early = kneeSurgeryFrame("tunnels", 0.25);
    expect(early.tibialPinIn).toBe(1);
    expect(early.tibialReamerIn).toBeGreaterThan(0.5);
    expect(early.tibialTunnel).toBeGreaterThan(0.4);
    expect(early.femoralPinIn).toBe(0);
    expect(early.femoralChannel).toBe(0);
    expect(early.femoralTunnel).toBe(0);

    const late = kneeSurgeryFrame("tunnels", 0.75);
    expect(late.tibialTunnel).toBe(1);
    expect(late.tibialReamerIn).toBe(0);
    expect(late.femoralPinIn).toBe(1);
    expect(late.femoralCutterIn).toBe(1);
    expect(late.femoralChannel).toBe(1);
    expect(late.femoralTunnel).toBeGreaterThan(0.3);
    expect(late.femoralTunnel).toBeLessThan(0.9);
    expect(late.drillSpin).toBeGreaterThan(0.5);

    const end = kneeSurgerySettledFrame("tunnels");
    expect(end.tibialTunnel).toBe(1);
    expect(end.femoralChannel).toBe(1);
    expect(end.femoralTunnel).toBe(1);
    expect(end.tibialReamerIn).toBe(0);
    expect(end.femoralCutterIn).toBe(0);
    expect(end.femoralPinIn).toBe(0);
  });

  it("drills the femoral tunnel outside-in: the channel first, from the cortex in, then the socket on the way out", () => {
    // The pin starts outside the bone and only reaches the notch at the end of its travel.
    expect(pinDepth(0)).toBeLessThan(0);
    expect(pinDepth(PIN_PARK)).toBeCloseTo(0, 9);
    expect(pinDepth(1)).toBe(1);

    let prevChannel = 0;
    let prevSocket = 0;
    let channelDoneAt = -1;
    let socketStartAt = -1;
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const f = femoralDrill(t);
      // The channel never runs ahead of the pin's tip while it goes in.
      if (f.channel < 1) expect(f.channel).toBeLessThanOrEqual(Math.max(0, pinDepth(f.pinIn)) + 1e-9);
      expect(f.channel).toBeGreaterThanOrEqual(prevChannel - 1e-9);
      expect(f.socket).toBeGreaterThanOrEqual(prevSocket - 1e-9);
      // The cutter cuts only once the pin is all the way in, and only while it is open.
      if (f.socket > prevSocket + 1e-9) {
        expect(f.pinIn).toBe(1);
        expect(f.cutterIn).toBeGreaterThan(0.5);
      }
      if (channelDoneAt < 0 && f.channel === 1) channelDoneAt = t;
      if (socketStartAt < 0 && f.socket > 0) socketStartAt = t;
      prevChannel = f.channel;
      prevSocket = f.socket;
    }
    expect(channelDoneAt).toBeGreaterThan(0);
    expect(socketStartAt).toBeGreaterThan(channelDoneAt);
    const end = femoralDrill(1);
    expect(end).toEqual({ pinIn: 0, cutterIn: 0, channel: 1, socket: 1, spin: 1 });
  });

  it("the legacy drilling beats end with only the tunnel left, like the step", () => {
    expect(tibialDrill(1)).toEqual({ pinIn: 0, reamerIn: 0, tunnel: 1, spin: 1 });
    const mid = tibialDrill(0.5);
    expect(mid.pinIn).toBe(1);
    expect(mid.reamerIn).toBeGreaterThan(0.3);
  });

  it("pass-graft leads with passing suture, slides graft to 1, and retracts suture", () => {
    const lead = kneeSurgeryFrame("pass-graft", 0.14);
    expect(lead.suturePass).toBeGreaterThan(0.6);
    expect(lead.graftSlide).toBe(0);

    const mid = kneeSurgeryFrame("pass-graft", 0.5);
    expect(mid.suturePass).toBe(1);
    expect(mid.graftSlide).toBeGreaterThan(0.3);
    expect(mid.graftSlide).toBeLessThan(0.7);

    const end = kneeSurgerySettledFrame("pass-graft");
    expect(end.graftSlide).toBe(1);
    expect(end.suturePass).toBe(0);
  });

  it("fix-hamstring performs cortical button emergence -> 90-degree flip -> loop cinch -> tibial screw", () => {
    const emerge = kneeSurgeryFrame("fix-hamstring", 0.18);
    expect(emerge.buttonProgress).toBeGreaterThan(0.5);
    expect(emerge.buttonFlip).toBe(0);
    expect(emerge.tibialScrewIn).toBe(0);

    const flip = kneeSurgeryFrame("fix-hamstring", 0.35);
    expect(flip.buttonProgress).toBe(1);
    expect(flip.buttonFlip).toBeGreaterThan(0.3);
    expect(flip.buttonFlip).toBeLessThan(0.7);

    const cinch = kneeSurgeryFrame("fix-hamstring", 0.5);
    expect(cinch.buttonFlip).toBe(1);
    expect(cinch.loopCinch).toBeGreaterThan(0.4);

    const screw = kneeSurgeryFrame("fix-hamstring", 0.72);
    expect(screw.guidewireIn).toBe(1);
    expect(screw.femoralGuidewireIn).toBe(0);
    expect(screw.tibialScrewIn).toBeGreaterThan(0.4);

    const end = kneeSurgerySettledFrame("fix-hamstring", "hamstring");
    expect(end.buttonProgress).toBe(1);
    expect(end.buttonFlip).toBe(1);
    expect(end.loopCinch).toBe(1);
    expect(end.tibialScrewIn).toBe(1);
    expect(end.femoralScrewIn).toBe(0);
    expect(end.guidewireIn).toBe(0);
  });

  it("fix-patellar drives the femoral interference screw first, then the tibial screw, with no button", () => {
    const early = kneeSurgeryFrame("fix-patellar", 0.25);
    expect(early.femoralScrewIn).toBeGreaterThan(0.3);
    expect(early.tibialScrewIn).toBe(0);
    expect(early.femoralGuidewireIn).toBe(1);
    expect(early.guidewireIn).toBe(0);

    const late = kneeSurgeryFrame("fix-patellar", 0.72);
    expect(late.femoralScrewIn).toBe(1);
    expect(late.tibialScrewIn).toBeGreaterThan(0.3);
    expect(late.guidewireIn).toBe(1);
    expect(late.femoralGuidewireIn).toBe(0);

    const end = kneeSurgerySettledFrame("fix-patellar", "patellar-tendon");
    expect(end.femoralScrewIn).toBe(1);
    expect(end.tibialScrewIn).toBe(1);
    expect(end.buttonFlip).toBe(0);
    expect(end.guidewireIn).toBe(0);
    expect(end.femoralGuidewireIn).toBe(0);
  });

  it("fix-patellar leads each screw with its own wire, one after the other, the femoral one from the step's start", () => {
    let femWireUp = -1, tibWireUp = -1;
    for (let i = 0; i <= 400; i++) {
      const t = i / 400;
      const f = kneeSurgeryFrame("fix-patellar", t, "patellar-tendon");
      // Never both at once, and each wire is in before its screw starts and out only once it has gone in.
      expect(f.femoralGuidewireIn > 0 && f.guidewireIn > 0, `t=${t}`).toBe(false);
      if (f.femoralScrewIn > 0 && f.femoralScrewIn < 0.95) expect(f.femoralGuidewireIn, `t=${t}`).toBeGreaterThan(0.5);
      if (f.tibialScrewIn > 0 && f.tibialScrewIn < 0.95) expect(f.guidewireIn, `t=${t}`).toBeGreaterThan(0.5);
      if (femWireUp < 0 && f.femoralGuidewireIn > 0) femWireUp = t;
      if (tibWireUp < 0 && f.guidewireIn > 0) tibWireUp = t;
    }
    expect(femWireUp).toBeLessThan(0.01);
    expect(tibWireUp).toBeGreaterThan(0.45);
  });

  it("harvest-patellar takes its graft with no instrument in the picture", () => {
    for (let i = 0; i <= 20; i++) {
      const f = kneeSurgeryFrame("harvest-patellar", i / 20, "patellar-tendon");
      expect(f.stripperIn).toBe(0);
    }
    expect(kneeSurgeryFrame("harvest-patellar", 0.9, "patellar-tendon").donorLift).toBeGreaterThan(0.9);
  });

  it("graft-heals sweeps ligamentization 0 -> 1, pulses stability mid-step, and matches variant fixation", () => {
    const hamMid = kneeSurgeryFrame("graft-heals", 0.36, "hamstring");
    expect(hamMid.ligamentization).toBeGreaterThan(0.2);
    expect(hamMid.stabilityPull).toBeGreaterThan(0.2);
    expect(hamMid.buttonFlip).toBe(1);
    expect(hamMid.femoralScrewIn).toBe(0);

    const btbEnd = kneeSurgerySettledFrame("graft-heals", "patellar-tendon");
    expect(btbEnd.ligamentization).toBe(1);
    expect(btbEnd.stabilityPull).toBe(0);
    expect(btbEnd.buttonFlip).toBe(0);
    expect(btbEnd.femoralScrewIn).toBe(1);
    expect(btbEnd.tibialScrewIn).toBe(1);
  });
});
