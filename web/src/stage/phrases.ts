// Cutting the microphone into spoken phrases for POST /api/live/transcribe (docs/CONTRACTS.md "Hear the
// doctor"): one phrase is 16-bit mono PCM at 24 kHz, cut at a pause. The thresholds are the ones the
// transcript lane measured for its own page (web/src/live/live.js, startPhrases). No audio API in here,
// so it can be tested.

export const PHRASE_RATE = 24000;
/** A phrase ends after this long a pause, once at least MIN_VOICED of speech is in it. */
const PAUSE = 0.7, MIN_VOICED = 0.5;
/** A phrase is sent after this long even without a pause: the route takes at most 15 s. */
const MAX_PHRASE = 10;
/** Frames of silence kept before the first word, so its start is not clipped. */
const LEAD_FRAMES = 4;

export class PhraseCutter {
  private chunks: Float32Array[] = [];
  private voiced = 0;
  private silent = 0;
  /** The room's own noise level, followed while nobody speaks. */
  private floor = 0.004;

  constructor(private readonly rate: number) {}

  /** Feed the next block of samples (-1..1). Returns a finished phrase, or null while one is still running. */
  push(frame: Float32Array): Int16Array | null {
    let sum = 0;
    for (const v of frame) sum += v * v;
    const rms = Math.sqrt(sum / Math.max(1, frame.length)), secs = frame.length / this.rate;
    const speaking = rms > Math.max(0.012, this.floor * 3);
    if (!speaking) this.floor = this.floor * 0.95 + rms * 0.05;
    if (speaking || this.voiced > 0) this.chunks.push(new Float32Array(frame));
    if (speaking) {
      this.voiced += secs;
      this.silent = 0;
    } else if (this.voiced > 0) {
      this.silent += secs;
    } else {
      this.chunks.push(new Float32Array(frame));
      if (this.chunks.length > LEAD_FRAMES) this.chunks.shift();
    }
    return (this.voiced > MIN_VOICED && this.silent > PAUSE) || this.voiced + this.silent > MAX_PHRASE ? this.flush() : null;
  }

  /** What has been heard so far as one phrase, or null when nobody has spoken. */
  flush(): Int16Array | null {
    const spoken = this.voiced > 0;
    const n = this.chunks.reduce((s, c) => s + c.length, 0);
    const pcm = new Int16Array(n);
    let o = 0;
    for (const c of this.chunks) for (const v of c) {
      const x = Math.max(-1, Math.min(1, v));
      pcm[o++] = x < 0 ? x * 0x8000 : x * 0x7fff;
    }
    this.chunks = [];
    this.voiced = 0;
    this.silent = 0;
    if (!spoken || n === 0) return null;
    return this.rate === PHRASE_RATE ? pcm : resample(pcm, this.rate, PHRASE_RATE);
  }
}

/** Linear resampling: enough for speech, and only needed when a browser refuses a 24 kHz audio context. */
export function resample(pcm: Int16Array, from: number, to: number): Int16Array {
  if (from === to) return pcm;
  const out = new Int16Array(Math.max(1, Math.round((pcm.length * to) / from)));
  for (let i = 0; i < out.length; i++) {
    const at = (i * from) / to, a = Math.floor(at), b = Math.min(pcm.length - 1, a + 1);
    out[i] = pcm[a] + (pcm[b] - pcm[a]) * (at - a);
  }
  return out;
}
