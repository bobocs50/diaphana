import type { PointerEvent } from "react";

// The light a panel catches under the pointer (captain, 2026-11-28: liked on the profile's cards, wanted on
// every panel): a soft round highlight that follows the pointer, and an edge that grows a little stronger.
// The panel itself never moves or changes size. One class and one pair of handlers, so the profile, the
// live visit and the take-home cannot drift apart. The look is in styles/light.css.

/** The class a panel wears to catch the light. */
export const LIGHT = "glass-light";

/**
 * Writes where the pointer is, in the panel's own pixels, straight onto the panel: it changes with every
 * pointer event, and a render for each would be work for nothing. A finger or a pen has no hover, so only
 * a mouse moves the light.
 */
export function followLight(e: Pick<PointerEvent<HTMLElement>, "pointerType" | "clientX" | "clientY" | "currentTarget">): void {
  if (e.pointerType !== "mouse") return;
  const el = e.currentTarget, box = el.getBoundingClientRect();
  // A panel drawn smaller or at an angle is not as large on screen as it is laid out: the pointer's place
  // on screen is taken back to the panel's own size, or the light would trail behind the pointer.
  const kx = box.width > 0 && el.offsetWidth > 0 ? el.offsetWidth / box.width : 1;
  const ky = box.height > 0 && el.offsetHeight > 0 ? el.offsetHeight / box.height : 1;
  el.style.setProperty("--light-x", `${Math.round((e.clientX - box.left) * kx)}px`);
  el.style.setProperty("--light-y", `${Math.round((e.clientY - box.top) * ky)}px`);
}

/** Spread onto the element that wears `LIGHT`. */
export const lightProps = { onPointerMove: followLight, onPointerEnter: followLight };
