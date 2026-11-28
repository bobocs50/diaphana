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
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--light-x", `${Math.round(e.clientX - box.left)}px`);
  e.currentTarget.style.setProperty("--light-y", `${Math.round(e.clientY - box.top)}px`);
}

/** Spread onto the element that wears `LIGHT`. */
export const lightProps = { onPointerMove: followLight, onPointerEnter: followLight };
