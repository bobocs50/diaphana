// The conversation as live subtitles: the sentence being said, and the one or two before it on their way out.
import type { Bubble } from "./visit";

/** How many sentences stand above the voice line at once. */
export const CAPTION_LINES = 3;
/** How strongly a sentence shows by its age: the current one in full ink, the ones before it fading. */
export const CAPTION_OPACITY = [1, 0.5, 0.22] as const;

export interface Caption { bubble: Bubble; /** 0 for the sentence being said, 1 for the one before it, and so on. */ age: number }

/** The newest sentences, oldest first, each with its age. Sentences without words are not shown. */
export function captionLines(bubbles: readonly Bubble[], keep: number = CAPTION_LINES): Caption[] {
  const said = bubbles.filter((b) => b.text.trim() !== "").slice(-Math.max(0, keep));
  return said.map((bubble, i) => ({ bubble, age: said.length - 1 - i }));
}
