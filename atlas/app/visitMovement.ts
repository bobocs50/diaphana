import type { Mesh, Object3D, PerspectiveCamera } from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { ImplantAsk } from "../../web/src/body3d/implants";
import { Implants } from "../../web/src/body3d/implantMeshes";
import { jointSide } from "../../web/src/body3d/motions";
import { AtlasShin } from "../../web/src/body3d/kneeDrag/AtlasShin";
import { REST, type KneeMode } from "../../web/src/body3d/kneeDrag/drag";
import { decodeMovement, fixationForReplay } from "../../web/src/body3d/kneeDrag/movementShare";
import { replayAt, replaySeconds, type SessionEvent } from "../../web/src/body3d/kneeDrag/session";

export function sharedMovement(url: URL) {
  const side = url.searchParams.get("side");
  if (url.searchParams.get("movement") !== "1" || (side !== "left" && side !== "right")) return null;
  const fragment = new URLSearchParams(url.hash.slice(1));
  const events = decodeMovement(fragment.get("replay") ?? "");
  const fixation = fixationForReplay(fragment.get("fixation") ?? "");
  return { events, fixation, region: side+"-knee", marks:[{id:"anterior_cruciate_ligament",kind:"damaged" as const}] };
}

// Replays only joint poses from the doctor's link, on the same meshes the patient already sees (D-028).
export function attachMovement(canvas: HTMLCanvasElement, camera: PerspectiveCamera, orbit: OrbitControls,
  root: Object3D, meshes: Mesh[], group: (id:string)=>string, events: SessionEvent[], button: HTMLButtonElement,
  fixation: ImplantAsk[], setAppearance: (mode: KneeMode)=>void) {
  const get = (id:string) => meshes.find(m=>m.name===id);
  const acl = get("anterior_cruciate_ligament");
  if (!acl) return null;
  const implants = Implants.forKnee(root,get);
  const shin = new AtlasShin(canvas,camera,orbit,root,acl,meshes.filter(m=>jointSide(m.name,group(m.name))==="lower"),
    (_,matrix)=>implants?.moveShin(matrix));
  let mode: KneeMode | undefined, elapsed: number | null = null;
  const setMode = (next: KneeMode) => {
    if (next === mode) return;
    mode = next;
    shin.setMode(next);
    implants?.set(next === "graft" ? [{id:"replacement",kind:"graft"}, ...fixation] : []);
    setAppearance(next);
  };
  const first = events.find(e=>e.kind==="mode");
  setMode(first?.kind==="mode" ? first.mode : "healthy");
  button.disabled = false;
  const stop = () => { elapsed=null; shin.apply(REST); button.textContent="Replay doctor’s movement"; };
  button.onclick=()=>{
    if(elapsed!==null){ stop(); return; }
    elapsed=0; button.textContent="Stop replay";
  };
  const interrupt=()=>{if(elapsed!==null)stop();};
  canvas.addEventListener("pointerdown",interrupt,true);
  return {
    select(next: KneeMode) { stop(); setMode(next); },
    update(dt:number) {
      if (elapsed === null) shin.advance(dt);
      else {
        elapsed+=dt;
        const frame=replayAt(events,elapsed,{part:null,mode:"healthy"});
        setMode(frame.mode); shin.apply(frame.pose);
        if(elapsed>=replaySeconds(events))stop();
      }
      implants?.advance(dt,{reduced:true,level:1,hush:0});
    },
    dispose() {canvas.removeEventListener("pointerdown",interrupt,true);button.onclick=null;shin.dispose();implants?.dispose();}
  };
}
