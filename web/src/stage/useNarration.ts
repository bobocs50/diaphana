import { useEffect, useState } from "react";
import { speakOnServer, speechCache } from "./narration";

const speech = speechCache(speakOnServer);

/**
 * Reads `text` aloud while `on` (narration.ts): a new `id` reads again, as for a slide gone back to. When
 * the voice has said it all the slide stays where it is: only the patient turns the page (captain, 2026-11-29).
 * `silent` turns true once the server could not read: there is then no voice to mute.
 */
export function useNarration(text: string | null, id: string, on: boolean): { speaking: boolean; silent: boolean } {
  const [speaking, setSpeaking] = useState(false);
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    if (!text || !on) return;
    let live = true, audio: HTMLAudioElement | null = null, url = "";
    void speech(text).then((blob) => {
      if (!live) return;
      if (!blob) return setSilent(true);
      url = URL.createObjectURL(blob);
      audio = new Audio(url);
      audio.onended = () => setSpeaking(false);
      // A browser that will not play without a tap leaves the slide silent: nothing is said about it (D-031).
      audio.play().then(() => live && setSpeaking(true)).catch(() => undefined);
      // Lets a headless check see what is being read.
      (window as unknown as { __narration?: { text: string; audio: HTMLAudioElement } }).__narration = { text, audio };
    });
    return () => {
      live = false;
      if (audio) {
        audio.onended = null;
        audio.pause();
      }
      if (url) URL.revokeObjectURL(url);
      setSpeaking(false);
    };
  }, [text, id, on]);
  return { speaking, silent };
}
