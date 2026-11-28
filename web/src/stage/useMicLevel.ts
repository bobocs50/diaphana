import { useEffect, useState } from "react";

/** 0-1 loudness of the microphone, smoothed; 0 while `on` is false or the mic is not allowed. */
export function useMicLevel(on: boolean): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!on || !navigator.mediaDevices?.getUserMedia) return;
    let raf = 0, stream: MediaStream | null = null, ctx: AudioContext | null = null, live = true, smooth = 0;
    navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => {
      if (!live) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(s).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        // About 120 ms of smoothing, so the line swells with a word and not with every sample.
        smooth += (Math.min(1, Math.sqrt(sum / buf.length) * 6) - smooth) * 0.13;
        setLevel(smooth);
        raf = requestAnimationFrame(tick);
      };
      tick();
    }).catch(() => undefined);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      setLevel(0);
    };
  }, [on]);
  return level;
}
