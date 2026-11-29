// The one knee look of the visit and the take-home (D-040), where every screen that shows the knee can take
// it from: the stage's phases, and the scan that was sent in on the home screen (live/MriSubmit.tsx).
import { ATLAS } from "../body3d/atlas";

/**
 * The knee joint by the knee pack's own groups: what the take-home shows, and what the live visit's panel
 * switches take out. In the live visit it keeps the scene's own look (captain, 2026-11-29, "like before").
 */
export const JOINT = ATLAS.knee.filter((p) => ["bone", "cartilage", "meniscus", "ligament", "tendon"].includes(p.group)).map((p) => p.id);

// The joint itself (bones, cartilage, menisci, ligaments, tendons) stands inside the leg's faint outline, its
// skeleton; the knee pack's own muscles, vessels, nerves and fat, and the body's soft systems round it, stay
// out of it.
export const KNEE_SOFT = ["muscle", "vessel", "nerve", "fat", "muscular", "arterial", "venous", "nervous", "lymphatic", "connective", "sensory"];
