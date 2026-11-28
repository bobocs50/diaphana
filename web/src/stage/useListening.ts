// The Listen button: the doctor's voice becomes transcript sentences. The server's own transcription
// (POST /api/live/transcribe, docs/CONTRACTS.md "Hear the doctor") is used when the server has its key;
// otherwise the browser's speech recognition stands in, and without either the sample visit remains.
import { useCallback, useEffect, useRef, useState } from "react";
import { useSpeech } from "../live/useSpeech";
import { PhraseCutter } from "./phrases";

export interface Listening {
  supported: boolean;
  listening: boolean;
  /** Finished phrases, oldest first. */
  segments: string[];
  error: string;
  start(): void;
  stop(): void;
}

async function serverCanTranscribe(): Promise<boolean> {
  try {
    const res = await fetch("/api/health");
    return res.ok && ((await res.json()) as { gemini?: boolean }).gemini === true;
  } catch {
    return false;
  }
}

async function transcribe(pcm: Int16Array): Promise<string> {
  const res = await fetch("/api/live/transcribe", { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: pcm.buffer as ArrayBuffer });
  const json = (await res.json().catch(() => null)) as { text?: string; error?: { message?: string } } | null;
  if (!res.ok) throw new Error(json?.error?.message ?? `The transcription answered ${res.status}.`);
  return typeof json?.text === "string" ? json.text.trim() : "";
}

export function useListening(lang: string): Listening {
  const browser = useSpeech(lang);
  const [mode, setMode] = useState<"idle" | "server" | "browser">("idle");
  const [phrases, setPhrases] = useState<string[]>([]);
  const [error, setError] = useState("");
  const stopServer = useRef<(() => void) | null>(null);
  const canRecord = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  const startServer = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const ctx = new AudioContext({ sampleRate: 24000 });
    const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
    const cutter = new PhraseCutter(ctx.sampleRate);
    // Phrases are sent one after another, so the sentences come back in the order they were spoken.
    let queue = Promise.resolve();
    const send = (pcm: Int16Array | null) => {
      if (!pcm) return;
      queue = queue.then(() => transcribe(pcm)).then((text) => {
        if (text) setPhrases((p) => [...p, text]);
        setError("");
      }).catch((e: unknown) => setError(e instanceof Error ? e.message : "The transcription could not be reached."));
    };
    proc.onaudioprocess = (e) => send(cutter.push(e.inputBuffer.getChannelData(0)));
    src.connect(proc);
    proc.connect(ctx.destination);
    stopServer.current = () => {
      send(cutter.flush());
      proc.disconnect();
      src.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      stopServer.current = null;
    };
  }, []);

  const start = useCallback(() => {
    setError("");
    void serverCanTranscribe().then(async (server) => {
      if (server && canRecord) {
        try {
          await startServer();
          return setMode("server");
        } catch {
          return setError("The microphone is blocked. Allow it in the address bar, or play the sample visit.");
        }
      }
      if (browser.supported) {
        browser.start();
        return setMode("browser");
      }
      setError("No speech-to-text is available here. Play the sample visit.");
    });
  }, [browser, canRecord, startServer]);

  const stop = useCallback(() => {
    stopServer.current?.();
    browser.stop();
    setMode("idle");
  }, [browser]);

  useEffect(() => () => stopServer.current?.(), []);

  return {
    supported: canRecord || browser.supported,
    listening: mode === "server" || (mode === "browser" && browser.listening),
    // Whichever way the words came in, they are one list in the order they were heard.
    segments: mode === "browser" || phrases.length === 0 ? [...phrases, ...browser.segments] : phrases,
    error: error || browser.error,
    start,
    stop,
  };
}
