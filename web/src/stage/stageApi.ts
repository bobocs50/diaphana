// What a phase can ask of the 3D body, beyond what the stage already shows for it. The stage provides it;
// a phase takes it with `useStageApi()`. Written for the take-home phase (captain, 2026-11-28).
//
//   const stage = useStageApi();
//
//   stage.playMotion("knee-bend")          The open knee bends about 60 degrees and straightens, twice.
//   stage.playMotion("anterior-drawer")    Shin and calf bone slide forward under the thigh and back, twice:
//                                          what a torn anterior cruciate ligament no longer stops.
//   stage.playMotion("meniscus-load")      The thigh bone presses down, the menisci light up, twice.
//       Each play takes about 5 s and ends where it began; calling again starts over. Bend and drawer turn
//       the camera to the side of the leg first and back afterwards, unless someone moved the camera. With
//       reduced motion a play is one still picture of the furthest point. Nothing happens unless the knee is
//       open (live visit, or the take-home zoomed in). The movements are illustrations, not measurements:
//       whoever plays one shows "Illustration, movement exaggerated" beside it (D-028).
//
//   stage.setExplode(0..1)                 Pulls the open knee apart: 0 assembled, 1 every structure on its
//                                          own place of a flat sheet. Stops a movement. The stage puts it
//                                          back to 0 when the phase changes.
//
//   stage.setCompare(partId, "healthy")    Shows one structure of the open knee intact, in its own colour.
//   stage.setCompare(partId, "yours")      Shows it as it is in this patient: the clear red of damage.
//   stage.setCompare(partId, null)         Ends the comparison; the structure is what its mark says again.
//       The two looks cross-fade in 0.4 s (a cut with reduced motion). The structure stands solid and the
//       joint opens for it, as for a marked one. partId is an id of the knee pack's manifest, such as
//       "anterior_cruciate_ligament"; an unknown id does nothing. The stage ends every comparison when
//       the knee closes. "healthy" is the pack's intact mesh: the scene has no torn mesh, so "yours"
//       differs in colour, not in shape.
//
//   const off = stage.onPartTap((id, label) => ...)
//                                          Called when someone taps a structure: its id in its pack's
//                                          manifest and the manifest's label. Returns the function that
//                                          stops listening; call it when the component goes away.
//
// Outside a stage every call does nothing, so a component using it can still be shown on its own.
import { createContext, useContext } from "react";
import type { MotionName } from "../body3d/motions";

export type { MotionName };

export interface StageApi {
  playMotion(name: MotionName): void;
  setExplode(amount: number): void;
  setCompare(partId: string, look: "healthy" | "yours" | null): void;
  onPartTap(listener: (id: string, label: string) => void): () => void;
}

const NOTHING: StageApi = { playMotion: () => undefined, setExplode: () => undefined, setCompare: () => undefined, onPartTap: () => () => undefined };

export const StageApiContext = createContext<StageApi>(NOTHING);

export function useStageApi(): StageApi {
  return useContext(StageApiContext);
}

/** Who wants to hear about taps on a structure. A listener that throws does not keep the others from hearing. */
export function createTapHub(): { listen: StageApi["onPartTap"]; emit: (id: string, label: string) => void } {
  const listeners = new Set<(id: string, label: string) => void>();
  return {
    listen: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    emit: (id, label) => {
      for (const l of [...listeners]) {
        try { l(id, label); } catch { /* one listener's fault is not the others' */ }
      }
    },
  };
}
