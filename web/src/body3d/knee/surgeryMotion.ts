// Pure deterministic multi-beat surgical choreography for ACL reconstruction (D-029).
// Mirrors web/src/body3d/spine/motion.ts: zero three.js imports, continuous 0..1 channels over t in [0, 1].
// Every temporary instrument retracts cleanly to 0 by t = 1 (reduced motion / settled end), while permanent
// anatomical progress (drilled tunnels, seated graft, flipped cortical button, driven screws) remains at 1.

export const KNEE_SURGERY_SECONDS = 4.0;

export type KneeSurgeryStep =
  | "keyhole"
  | "look-inside"
  | "harvest-hamstring"
  | "harvest-patellar"
  | "clear-remnant"
  | "tunnels"
  | "pass-graft"
  | "fix-hamstring"
  | "fix-patellar"
  | "graft-heals";

export type GraftVariant = "hamstring" | "patellar-tendon";

export interface KneeSurgeryFrame {
  // Arthroscopy & remnant clearance
  scopeIn: number;
  scopeSweep: number;
  shaverIn: number;
  shaverSpin: number;
  remnantRemain: number;

  // Donor harvest
  stripperIn: number;
  stripperSlide: number;
  donorHighlight: number;
  donorLift: number;

  // Stepped tunnel drilling (tibial outside-in first, then femoral socket + cortical channel)
  tibialPinIn: number;
  tibialReamerIn: number;
  tibialTunnel: number;
  femoralPinIn: number;
  femoralReamerIn: number;
  femoralTunnel: number;
  drillSpin: number;

  // Graft passage & 90-degree cortical button flip
  suturePass: number;
  graftSlide: number;
  buttonProgress: number;
  buttonFlip: number;
  loopCinch: number;

  // Eccentric interference screw fixation
  guidewireIn: number;
  tibialScrewIn: number;
  femoralScrewIn: number;
  screwTurns: number;

  // Healing & stability testing
  ligamentization: number;
  stabilityPull: number;
}

const STEPS: ReadonlySet<string> = new Set<KneeSurgeryStep>([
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
]);

/** Maps a knee.json treatment step id to its procedural surgery choreography step, or null if none applies. */
export function kneeSurgeryStepOf(stepId: string): KneeSurgeryStep | null {
  return STEPS.has(stepId) ? (stepId as KneeSurgeryStep) : null;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const range = (t: number, a: number, b: number) => smooth((t - a) / Math.max(1e-5, b - a));
const linear = (t: number, a: number, b: number) => clamp01((t - a) / Math.max(1e-5, b - a));
const bell = (t: number, a: number, peakA: number, peakB: number, b: number) => {
  if (t <= a || t >= b) return 0;
  if (t < peakA) return range(t, a, peakA);
  if (t <= peakB) return 1;
  return 1 - range(t, peakB, b);
};

function baseFrame(overrides: Partial<KneeSurgeryFrame> = {}): KneeSurgeryFrame {
  return {
    scopeIn: 0,
    scopeSweep: 0,
    shaverIn: 0,
    shaverSpin: 0,
    remnantRemain: 1,
    stripperIn: 0,
    stripperSlide: 0,
    donorHighlight: 0,
    donorLift: 0,
    tibialPinIn: 0,
    tibialReamerIn: 0,
    tibialTunnel: 0,
    femoralPinIn: 0,
    femoralReamerIn: 0,
    femoralTunnel: 0,
    drillSpin: 0,
    suturePass: 0,
    graftSlide: 0,
    buttonProgress: 0,
    buttonFlip: 0,
    loopCinch: 0,
    guidewireIn: 0,
    tibialScrewIn: 0,
    femoralScrewIn: 0,
    screwTurns: 0,
    ligamentization: 0,
    stabilityPull: 0,
    ...overrides,
  };
}

/**
 * Evaluates every procedural instrument and surgical hardware channel for `step` at normalized time `progress` in [0, 1].
 * At `progress = 1` (settled end / reduced motion), all temporary instruments are strictly 0 while permanent progress is 1.
 */
export function kneeSurgeryFrame(
  step: KneeSurgeryStep,
  progress: number,
  variant: GraftVariant = "hamstring",
): KneeSurgeryFrame {
  const t = clamp01(progress);

  switch (step) {
    case "keyhole": {
      // Beat 1: anterolateral arthroscope enters; Beat 2-3: diagnostic light sweeps across ACL notch; Beat 4: clean exit.
      return baseFrame({
        scopeIn: bell(t, 0.0, 0.22, 0.78, 0.96),
        scopeSweep: range(t, 0.16, 0.84),
        remnantRemain: 1,
      });
    }

    case "look-inside": {
      // Beat 1: scope enters; Beat 2: inspects medial meniscus; Beat 3: sweeps across to lateral meniscus & cartilage; Beat 4: exits.
      return baseFrame({
        scopeIn: bell(t, 0.0, 0.16, 0.82, 0.96),
        scopeSweep: range(t, 0.12, 0.86),
        remnantRemain: 1,
      });
    }

    case "harvest-hamstring": {
      // Beat 1: semitendinosus/gracilis highlight & closed stripper enters over upper shin;
      // Beat 2: stripper glides proximally freeing tendon; Beat 3: freed tendon lifts; Beat 4: stripper withdraws.
      return baseFrame({
        donorHighlight: range(t, 0.0, 0.22),
        stripperIn: bell(t, 0.06, 0.22, 0.76, 0.95),
        stripperSlide: range(t, 0.20, 0.72),
        donorLift: range(t, 0.36, 0.84),
        remnantRemain: 1,
      });
    }

    case "harvest-patellar": {
      // Beat 1: central patellar tendon & bone plugs illuminate; Beat 2: harvest guide passes;
      // Beat 3: BTB strip elevates gently; Beat 4: guide retracts cleanly.
      return baseFrame({
        donorHighlight: range(t, 0.0, 0.22),
        stripperIn: bell(t, 0.06, 0.22, 0.76, 0.95),
        stripperSlide: range(t, 0.20, 0.70),
        donorLift: range(t, 0.38, 0.84),
        remnantRemain: 1,
      });
    }

    case "clear-remnant": {
      // Beat 1: scope + motorized arthroscopic shaver enter notch;
      // Beat 2-3: oscillating blade spins while torn ACL stumps clear smoothly from 1 -> 0;
      // Beat 4: both instruments withdraw cleanly.
      return baseFrame({
        scopeIn: bell(t, 0.0, 0.16, 0.80, 0.96),
        scopeSweep: range(t, 0.14, 0.82),
        shaverIn: bell(t, 0.04, 0.18, 0.78, 0.95),
        shaverSpin: linear(t, 0.16, 0.80),
        remnantRemain: 1 - range(t, 0.18, 0.76),
      });
    }

    case "tunnels": {
      // Phase 1 (0.00-0.50): outside-in tibial guide pin -> fluted reamer bores anteromedial tibial tunnel -> withdraws.
      // Phase 2 (0.44-0.98): femoral guide pin -> stepped femoral reamer bores blind socket + 4.5 mm cortex channel -> withdraws.
      const tibialPinIn = bell(t, 0.0, 0.12, 0.38, 0.48);
      const tibialReamerIn = bell(t, 0.10, 0.34, 0.36, 0.48);
      const tibialTunnel = range(t, 0.12, 0.36);

      const femoralPinIn = bell(t, 0.44, 0.56, 0.84, 0.95);
      const femoralReamerIn = bell(t, 0.54, 0.78, 0.80, 0.94);
      const femoralTunnel = range(t, 0.56, 0.80);

      // Continuous drill revolutions across both tibial and femoral reaming passes.
      const drillSpin = 0.5 * linear(t, 0.10, 0.46) + 0.5 * linear(t, 0.54, 0.92);

      return baseFrame({
        remnantRemain: 0,
        tibialPinIn,
        tibialReamerIn,
        tibialTunnel,
        femoralPinIn,
        femoralReamerIn,
        femoralTunnel,
        drillSpin,
      });
    }

    case "pass-graft": {
      // Beat 1: royal-blue passing suture leads up tibial tunnel -> notch -> lateral femoral cortex;
      // Beat 2-3: 4-strand hamstring or BTB graft glides smoothly upward into the femoral socket;
      // Beat 4: passing suture withdraws cleanly out lateral cortex.
      return baseFrame({
        remnantRemain: 0,
        tibialTunnel: 1,
        femoralTunnel: 1,
        suturePass: bell(t, 0.0, 0.20, 0.78, 0.95),
        graftSlide: range(t, 0.14, 0.86),
      });
    }

    case "fix-hamstring": {
      // Beat 1 (0.00-0.26): oblong titanium button emerges lengthwise out the 4.5 mm lateral femoral channel;
      // Beat 2 (0.24-0.46): iconic 90-degree cortical button flip flat onto outer lateral femoral cortex;
      // Beat 3 (0.42-0.58): white adjustable suture loop cinches tight;
      // Beat 4 (0.48-0.96): Nitinol guidewire enters tibial tunnel -> PEEK interference screw turns eccentrically in -> wire retracts.
      return baseFrame({
        remnantRemain: 0,
        tibialTunnel: 1,
        femoralTunnel: 1,
        graftSlide: 1,
        buttonProgress: range(t, 0.0, 0.26),
        buttonFlip: range(t, 0.24, 0.46),
        loopCinch: range(t, 0.42, 0.58),
        guidewireIn: bell(t, 0.48, 0.58, 0.86, 0.96),
        tibialScrewIn: range(t, 0.54, 0.88),
        screwTurns: linear(t, 0.54, 0.88),
      });
    }

    case "fix-patellar": {
      // Beat 1-2 (0.00-0.48): femoral guidewire + titanium interference screw drive alongside femoral bone block;
      // Beat 3-4 (0.48-0.96): tibial guidewire + titanium interference screw drive alongside tibial bone block; wire retracts.
      const femWire = bell(t, 0.0, 0.10, 0.38, 0.48);
      const tibWire = bell(t, 0.48, 0.58, 0.86, 0.96);
      const femoralScrewIn = range(t, 0.08, 0.42);
      const tibialScrewIn = range(t, 0.56, 0.88);
      const screwTurns = 0.5 * linear(t, 0.08, 0.42) + 0.5 * linear(t, 0.56, 0.88);

      return baseFrame({
        remnantRemain: 0,
        tibialTunnel: 1,
        femoralTunnel: 1,
        graftSlide: 1,
        guidewireIn: Math.max(femWire, tibWire),
        femoralScrewIn,
        tibialScrewIn,
        screwTurns,
      });
    }

    case "graft-heals": {
      // Variant-aware settled hardware + biological ligamentization sweep (ivory -> living vascularized ligament)
      // plus two gentle anterior-drawer stability cycles that settle back to 0 at t = 1.
      const isHamstring = variant === "hamstring";
      const stabilityWindow = bell(t, 0.16, 0.26, 0.84, 0.96);
      const stabilityCycle = Math.sin(Math.PI * 2 * linear(t, 0.16, 0.96)) ** 2;
      return baseFrame({
        remnantRemain: 0,
        tibialTunnel: 1,
        femoralTunnel: 1,
        graftSlide: 1,
        buttonProgress: isHamstring ? 1 : 0,
        buttonFlip: isHamstring ? 1 : 0,
        loopCinch: isHamstring ? 1 : 0,
        tibialScrewIn: 1,
        femoralScrewIn: isHamstring ? 0 : 1,
        ligamentization: range(t, 0.04, 0.86),
        stabilityPull: stabilityWindow * stabilityCycle,
      });
    }
  }
}

/** Settled end pose (t = 1) for a step, matching reduced-motion display. */
export function kneeSurgerySettledFrame(
  step: KneeSurgeryStep,
  variant: GraftVariant = "hamstring",
): KneeSurgeryFrame {
  return kneeSurgeryFrame(step, 1, variant);
}
