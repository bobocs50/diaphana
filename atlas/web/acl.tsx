import { createRoot } from "react-dom/client";
import AclLesson from "../../web/src/body3d/AclLesson";
import { decodeMovement } from "../../web/src/body3d/kneeDrag/replayLink";
import regions from "../../frontend/public/anatomy/regions.json";

const params = new URLSearchParams(location.search);
const side = params.get("side");
const root = createRoot(document.getElementById("root")!);
if (side === "left" || side === "right") {
  const code = new URLSearchParams(location.hash.slice(1)).get("replay");
  const chapter = params.get("chapter");
  root.render(<AclLesson received={code === null ? undefined : decodeMovement(code)} initialChapter={code !== null || chapter === "motion" ? "motion" : chapter === "treatment" ? "options" : "tear"} side={side} modelUrl="/anatomy/knee.glb" modelScale={regions[`${side}-knee`].scale[2]} />);
} else root.render(<p>Open this illustration from your knee visit.</p>);
