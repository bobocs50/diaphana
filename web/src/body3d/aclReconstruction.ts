import * as T from "three";
import type { AclScene } from "./aclTreatment";

// Reference-space illustration. The joint anchors are centroids of the end regions of the SPL ACL
// mesh. The outer endpoints intersect the cortex of the same reference femur and tibia (D-028).
const femoralFootprint = new T.Vector3(.037, .139, -.117);
const tibialFootprint = new T.Vector3(-.026, -.189, .069);
const femoralCortex = new T.Vector3(.370, .239, -.033);
const tibialCortex = new T.Vector3(-.134, -.359, .219);
const outward = new T.Vector3(.802, .597, .004).normalize();

export function createReconstruction() {
  const root = new T.Group(), tunnels = new T.Group(), graft = new T.Group(), fixation = new T.Group();
  root.add(tunnels, graft, fixation);
  const channel = new T.MeshStandardMaterial({color:0x527387, transparent:true, opacity:.40, depthWrite:false, side:T.DoubleSide});
  const tendon = new T.MeshStandardMaterial({color:0x00957c, roughness:.75});
  const hardware = new T.MeshStandardMaterial({color:0xa65718, metalness:.3, roughness:.4});
  const stitches = new T.MeshStandardMaterial({color:0x30394c});
  const thread = new T.MeshStandardMaterial({color:0xe19c56, metalness:.2});

  const tube = (group: T.Group, points: T.Vector3[], radius: number, material: T.Material) => {
    const curve = points.length === 2 ? new T.LineCurve3(points[0],points[1]) : new T.CatmullRomCurve3(points);
    const mesh = new T.Mesh(new T.TubeGeometry(curve, points.length === 2 ? 1 : Math.max(24,points.length), radius, 12, false),material);
    group.add(mesh);
  };
  tube(tunnels,[tibialCortex,tibialFootprint],.034,channel);
  tube(tunnels,[femoralFootprint,femoralCortex],.034,channel);
  const graftEnd = femoralFootprint.clone().lerp(femoralCortex,.62);
  const graftStart = tibialCortex.clone().lerp(tibialFootprint,.10);
  tube(graft,[graftStart,tibialFootprint,femoralFootprint,graftEnd],.021,tendon);

  const buttonCenter = femoralCortex.clone().addScaledVector(outward,.009);
  const button = new T.Mesh(new T.BoxGeometry(.088,.016,.032),hardware);
  button.position.copy(buttonCenter);
  button.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),outward);
  fixation.add(button);
  const tangent = new T.Vector3(0,0,1).cross(outward).normalize();
  for (const sign of [-1,1]) {
    const atButton = buttonCenter.clone().addScaledVector(tangent,sign*.024);
    tube(fixation,[graftEnd.clone().addScaledVector(tangent,sign*.008),atButton],.0045,stitches);
  }

  // The screw sits alongside the graft inside the tibial tunnel. A helical ridge distinguishes it
  // from the graft when the patient turns the knee.
  const axis = tibialFootprint.clone().sub(tibialCortex).normalize();
  const radial = new T.Vector3(0,1,0).cross(axis).normalize();
  const other = axis.clone().cross(radial).normalize();
  const screwBase = tibialCortex.clone().addScaledVector(axis,.015).addScaledVector(radial,.020);
  const length = tibialCortex.distanceTo(tibialFootprint)*.53;
  tube(fixation,[screwBase,screwBase.clone().addScaledVector(axis,length)],.011,hardware);
  const coil: T.Vector3[] = [];
  for(let i=0;i<=96;i++){
    const t=i/96, angle=t*12*Math.PI;
    coil.push(screwBase.clone().addScaledVector(axis,length*t).addScaledVector(radial,Math.cos(angle)*.012).addScaledVector(other,Math.sin(angle)*.012));
  }
  tube(fixation,coil,.003,thread);
  return {
    root, buttonAt: buttonCenter, screwAt: screwBase.clone().addScaledVector(axis,length*.45),
    show(step: AclScene) {
      root.visible = step === "tunnels" || step === "pass-graft" || step === "fix-hamstring";
      graft.visible = step === "pass-graft" || step === "fix-hamstring";
      fixation.visible = step === "fix-hamstring";
      channel.opacity = step === "tunnels" ? .70 : .18;
    },
  };
}
