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

  // Both tunnels are drilled from outside the bone inwards: the tibial one with a pin and a reamer over it,
  // the femoral one with a pin that opens into a cutter at the notch and reams the socket on its way back out.
  tibialPinIn: number;
  tibialReamerIn: number;
  tibialTunnel: number;
  /** Share of its travel the femoral pin has made, from parked outside the lateral cortex (0) to its tip at the notch (1). */
  femoralPinIn: number;
  /** How far the cutter at the femoral pin's tip has opened (0 shut, 1 cutting). */
  femoralCutterIn: number;
  /** The narrow channel the femoral pin leaves, grown from the outer cortex inwards to the notch. */
  femoralChannel: number;
  /** The wide graft socket, reamed from the notch outwards as the cutter is drawn back. */
  femoralTunnel: number;
  drillSpin: number;

  // Graft passage & 90-degree cortical button flip
  suturePass: number;
  graftSlide: number;
  buttonProgress: number;
  buttonFlip: number;
  loopCinch: number;

  // Eccentric interference screw fixation. Each screw has its own wire, so one is never drawn on the other's path,
  // and each screw turns with its own depth, so one already seated stays still while the other goes in.
  /** The tibial screw's guide wire. */
  guidewireIn: number;
  /** The femoral screw's guide wire (bone-tendon-bone only). */
  femoralGuidewireIn: number;
  tibialScrewIn: number;
  femoralScrewIn: number;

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

/** Share of a pin's travel spent outside the bone, so it slides in from the skin instead of popping up on the cortex. */
export const PIN_PARK = 0.25;

/** Where a pin's tip is along its tunnel for a travel share: below 0 still outside the cortex, 1 at the joint. */
export function pinDepth(pinIn: number): number {
  return (clamp01(pinIn) - PIN_PARK) / (1 - PIN_PARK);
}

export interface TibialDrill { pinIn: number; reamerIn: number; tunnel: number; spin: number }
export interface FemoralDrill { pinIn: number; cutterIn: number; channel: number; socket: number; spin: number }

/** The tibial tunnel over its own 0..1: pin in from the anteromedial cortex, reamer over it, both out by 1. */
export function tibialDrill(t: number, out: TibialDrill = { pinIn: 0, reamerIn: 0, tunnel: 0, spin: 0 }): TibialDrill {
  const c = clamp01(t);
  out.pinIn = bell(c, 0.0, 0.25, 0.79, 1.0);
  out.reamerIn = bell(c, 0.21, 0.71, 0.75, 1.0);
  out.tunnel = range(c, 0.25, 0.75);
  out.spin = linear(c, 0.21, 0.96);
  return out;
}

/**
 * The femoral tunnel over its own 0..1, outside-in: the pin crosses the condyle from the lateral cortex to the notch
 * leaving the narrow channel, a cutter opens at its tip and is drawn back outwards reaming the socket, then it shuts
 * and everything leaves through the outer cortex. Nothing crosses the joint, so the tool never reaches the tibia.
 */
export function femoralDrill(
  t: number,
  out: FemoralDrill = { pinIn: 0, cutterIn: 0, channel: 0, socket: 0, spin: 0 },
): FemoralDrill {
  const c = clamp01(t);
  out.pinIn = bell(c, 0.0, 0.26, 0.80, 0.98);
  out.cutterIn = bell(c, 0.26, 0.34, 0.74, 0.82);
  out.channel = clamp01(pinDepth(range(c, 0.0, 0.26)));
  out.socket = range(c, 0.34, 0.74);
  out.spin = 0.25 * linear(c, 0.0, 0.26) + 0.75 * linear(c, 0.30, 0.78);
  return out;
}

// The "tunnels" step copies these into its frame, so they are reused rather than made on every frame.
const _tib: TibialDrill = { pinIn: 0, reamerIn: 0, tunnel: 0, spin: 0 };
const _fem: FemoralDrill = { pinIn: 0, cutterIn: 0, channel: 0, socket: 0, spin: 0 };

/** Both tunnels as they are once drilled, for every step after the drilling. */
const DRILLED = { tibialTunnel: 1, femoralChannel: 1, femoralTunnel: 1 } as const;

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
    femoralCutterIn: 0,
    femoralChannel: 0,
    femoralTunnel: 0,
    drillSpin: 0,
    suturePass: 0,
    graftSlide: 0,
    buttonProgress: 0,
    buttonFlip: 0,
    loopCinch: 0,
    guidewireIn: 0,
    femoralGuidewireIn: 0,
    tibialScrewIn: 0,
    femoralScrewIn: 0,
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
      // The central strip of the patellar tendon lights up and lifts. No instrument: the stripper is the hamstring
      // harvest's tool, a closed ring round a round tendon, and the script's sentence for this graft names none.
      return baseFrame({
        donorHighlight: range(t, 0.0, 0.22),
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
      // The tibial tunnel first (0.00-0.48), then the femoral one (0.46-0.98), each from outside the bone inwards.
      const tib = tibialDrill(t / 0.48, _tib);
      const fem = femoralDrill((t - 0.46) / 0.52, _fem);
      return baseFrame({
        remnantRemain: 0,
        tibialPinIn: tib.pinIn,
        tibialReamerIn: tib.reamerIn,
        tibialTunnel: tib.tunnel,
        femoralPinIn: fem.pinIn,
        femoralCutterIn: fem.cutterIn,
        femoralChannel: fem.channel,
        femoralTunnel: fem.socket,
        drillSpin: 0.5 * tib.spin + 0.5 * fem.spin,
      });
    }

    case "pass-graft": {
      // Beat 1: royal-blue passing suture leads up tibial tunnel -> notch -> lateral femoral cortex;
      // Beat 2-3: 4-strand hamstring or BTB graft glides smoothly upward into the femoral socket;
      // Beat 4: passing suture withdraws cleanly out lateral cortex.
      return baseFrame({
        remnantRemain: 0,
        ...DRILLED,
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
        ...DRILLED,
        graftSlide: 1,
        buttonProgress: range(t, 0.0, 0.26),
        buttonFlip: range(t, 0.24, 0.46),
        loopCinch: range(t, 0.42, 0.58),
        guidewireIn: bell(t, 0.48, 0.58, 0.86, 0.96),
        tibialScrewIn: range(t, 0.54, 0.88),
      });
    }

    case "fix-patellar": {
      // Beat 1-2 (0.00-0.48): femoral guidewire + titanium interference screw drive alongside femoral bone block;
      // Beat 3-4 (0.48-0.96): tibial guidewire + titanium interference screw drive alongside tibial bone block; wire retracts.
      return baseFrame({
        remnantRemain: 0,
        ...DRILLED,
        graftSlide: 1,
        femoralGuidewireIn: bell(t, 0.0, 0.10, 0.38, 0.48),
        femoralScrewIn: range(t, 0.08, 0.42),
        guidewireIn: bell(t, 0.48, 0.58, 0.86, 0.96),
        tibialScrewIn: range(t, 0.56, 0.88),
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
        ...DRILLED,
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
