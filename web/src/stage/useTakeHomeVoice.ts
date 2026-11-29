import { useEffect, useRef, useState } from "react";
import { PHRASE_RATE, toPcm16 } from "../live/phrases";

const MAX_SECONDS = 15;
export type VoicePhase = "idle" | "opening" | "recording" | "thinking" | "speaking";

/**
 * What a tap on the mic does in each phase: open it, send what it heard, or stop the turn. A tap while the
 * answer is fetched or read aloud stops it (Vitor's lane, 2026-11-29): the patient can always silence it.
 */
export function micTap(phase: VoicePhase): "open" | "send" | "stop" {
  return phase === "idle" ? "open" : phase === "recording" ? "send" : "stop";
}
type Turn = {
  audio: AudioContext;
  abort: AbortController;
  capture?: () => Float32Array;
  timer?: number;
};

function dispose(turn: Turn) {
  turn.abort.abort();
  window.clearTimeout(turn.timer);
  turn.capture?.();
  void turn.audio.close().catch(() => {});
}

export function useTakeHomeVoice(onAsk: (question: string, signal: AbortSignal) => Promise<string>) {
  const active = useRef<Turn | null>(null);
  const ask = useRef(onAsk);
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [note, setNote] = useState("");

  useEffect(() => { ask.current = onAsk; }, [onAsk]);
  useEffect(() => () => {
    if (active.current) dispose(active.current);
    active.current = null;
  }, []);

  function end(turn: Turn, message = "") {
    if (active.current !== turn) return;
    active.current = null;
    dispose(turn);
    setPhase("idle");
    setNote(message);
  }

  async function finish(turn: Turn) {
    if (!turn.capture) return;
    const samples = turn.capture();
    turn.capture = undefined;
    window.clearTimeout(turn.timer);
    const signal = turn.abort.signal;
    setPhase("thinking");
    setNote("Transcribing your question");
    let answered = false;
    try {
      const pcm = toPcm16(samples, turn.audio.sampleRate).slice(0, PHRASE_RATE * MAX_SECONDS);
      const transcribed = await fetch("/api/transcribe", {
        method: "POST", headers: { "Content-Type": "audio/pcm" }, body: pcm.buffer as ArrayBuffer, signal,
      });
      if (!transcribed.ok) throw new Error("Transcription failed");
      const result = await transcribed.json() as { text?: string };
      const question = result.text?.trim();
      if (!question) {
        end(turn, "I didn’t catch that. Try asking again.");
        return;
      }
      setNote("Answering your question");
      const speech = await ask.current(question, signal);
      if (signal.aborted) return;
      if (!speech) {
        end(turn, "A voice reply is unavailable. You can read the answer on the slides.");
        return;
      }
      answered = true;
      const response = await fetch("/api/speak", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: speech }), signal,
      });
      if (!response.ok) throw new Error("Playback failed");
      const buffer = await turn.audio.decodeAudioData(await response.arrayBuffer());
      if (signal.aborted) return;
      const playback = turn.audio.createBufferSource();
      playback.buffer = buffer;
      playback.connect(turn.audio.destination);
      playback.onended = () => end(turn);
      playback.start();
      setPhase("speaking");
      setNote("Reading the answer aloud");
    } catch {
      end(turn, answered ? "The answer is on the slides. Audio could not play." : "Voice question failed. Try again or type it.");
    }
  }

  async function toggle() {
    const current = active.current;
    if (current) {
      if (current.capture) await finish(current);
      else end(current);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      setNote("The microphone is unavailable here. You can type your question.");
      return;
    }
    const abort = new AbortController();
    setPhase("opening");
    setNote("Opening the microphone");
    try {
      const turn: Turn = { audio: new AudioContext(), abort };
      active.current = turn;
      // Resume inside the click so playback can use the same unlocked context on mobile.
      void turn.audio.resume().catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const stopTracks = () => stream.getTracks().forEach((track) => track.stop());
      if (turn.abort.signal.aborted) { stopTracks(); return; }
      turn.capture = () => { stopTracks(); return new Float32Array(); };
      const source = turn.audio.createMediaStreamSource(stream);
      const recorder = turn.audio.createScriptProcessor(4096, 1, 1);
      const samples = new Float32Array(turn.audio.sampleRate * MAX_SECONDS);
      let used = 0;
      turn.capture = () => {
        recorder.disconnect();
        source.disconnect();
        stopTracks();
        return samples.subarray(0, used);
      };
      recorder.onaudioprocess = (event) => {
        const block = event.inputBuffer.getChannelData(0).subarray(0, samples.length - used);
        samples.set(block, used);
        used += block.length;
      };
      source.connect(recorder);
      recorder.connect(turn.audio.destination);
      turn.timer = window.setTimeout(() => { void finish(turn); }, MAX_SECONDS * 1000);
      setPhase("recording");
      setNote("Listening. Tap the mic again to send.");
    } catch {
      const message = "The microphone could not open. Check permission or type your question.";
      if (active.current?.abort === abort) end(active.current, message);
      else if (!abort.signal.aborted) {
        setPhase("idle");
        setNote(message);
      }
    }
  }

  return { phase, note, toggle };
}
