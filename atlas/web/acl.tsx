import { createRoot } from "react-dom/client";
import AclLesson from "../../web/src/body3d/AclLesson";
import regions from "../../frontend/public/anatomy/regions.json";

const params = new URLSearchParams(location.search);
const side = params.get("side");
const root = createRoot(document.getElementById("root")!);
if (side === "left" || side === "right") {
  root.render(<AclLesson startOnTreatment={params.get("chapter") === "treatment"} side={side} modelUrl="/anatomy/knee.glb" modelScale={regions[`${side}-knee`].scale[2]} />);
} else root.render(<p>Open this illustration from your knee visit.</p>);
