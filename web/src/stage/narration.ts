// The take-home read aloud (captain, 2026-11-28): a slide's own sentences are spoken by the server's voice
// (POST /api/speak, docs/CONTRACTS.md "Read aloud") while the slide is drawn and the knee moves. Nothing is
// written for the voice: it says what the slide says (R3). Kept apart from the hook that plays it, so what
// is said and what is fetched can be tested.
import type { Explainer } from "./board";

/** The server reads at most this much in one go (server/routes/voice.mjs). */
export const MAX_SPOKEN = 1500;

/** What the voice says for a slide: the sentences of the boxes it tells, `from` to `to`, in their order. */
export function narrationOf(explainer: Explainer, from: number, to: number): string {
  return explainer.steps.slice(Math.max(0, from), to + 1).map((s) => s.text.trim()).filter(Boolean).join(" ").slice(0, MAX_SPOKEN);
}

/** Asks the server to read a text aloud: the audio, or null when it cannot (no key, an error, no network). */
export type Speak = (text: string) => Promise<Blob | null>;

export const speakOnServer: Speak = async (text) => {
  try {
    const res = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
};

/**
 * The audio of each text, asked for once: a slide gone back to is read from what was fetched for it. A
 * text the server could not read stays silent for the session and is not asked for again.
 */
export function speechCache(speak: Speak): Speak {
  const kept = new Map<string, Promise<Blob | null>>();
  return (text) => {
    const said = text.trim();
    if (!said) return Promise.resolve(null);
    let audio = kept.get(said);
    if (!audio) {
      audio = speak(said).catch(() => null);
      kept.set(said, audio);
    }
    return audio;
  };
}
