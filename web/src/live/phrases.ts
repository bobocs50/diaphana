// Cuts a microphone stream into spoken phrases for POST /api/live/transcribe (docs/CONTRACTS.md "Hear the doctor", D-024).
// Gemini transcribes a finished piece of audio, not a stream, so the cut is made here at the speaker's own pauses.
// Same rule as the working page web/src/live/live.js.

export const PHRASE_RATE = 24_000
const PAUSE_S = 0.4     // a pause this long ends the phrase; at 0.7 a sentence often waited for the next one to end
                        // too, and 0.4 still cut no sentence at a comma (sample audio, 28 Nov)
const MIN_VOICE_S = 0.5 // shorter than this is a cough or a click, not a phrase
const MAX_PHRASE_S = 10 // the route takes 15 s; cutting earlier keeps the transcript moving
const LEAD_BLOCKS = 4   // quiet blocks kept before the first loud one, so the first consonant is not clipped

export class PhraseCutter {
  private chunks: Float32Array[] = []
  private voiced = 0
  private silent = 0
  // Follows the room's own noise, so a loud hall does not count as speech.
  private floor = 0.004

  /** Feed one block of samples at `rate` Hz; returns the phrase that just ended, or null. */
  push(block: Float32Array, rate: number): Float32Array | null {
    let sum = 0
    for (let i = 0; i < block.length; i++) sum += block[i] * block[i]
    const rms = Math.sqrt(sum / block.length), secs = block.length / rate
    const speaking = rms > Math.max(0.012, this.floor * 3)
    if (!speaking) this.floor = this.floor * 0.95 + rms * 0.05
    this.chunks.push(new Float32Array(block))
    if (speaking) { this.voiced += secs; this.silent = 0 } else if (this.voiced > 0) this.silent += secs
    if (this.voiced === 0 && this.chunks.length > LEAD_BLOCKS) this.chunks.shift()
    if (this.voiced > 0 && (this.silent > PAUSE_S || this.voiced + this.silent > MAX_PHRASE_S)) return this.flush()
    return null
  }

  /** The phrase heard so far, or null when it is too short to be one. Call when the mic stops. */
  flush(): Float32Array | null {
    const enough = this.voiced >= MIN_VOICE_S, chunks = this.chunks
    this.chunks = []; this.voiced = 0; this.silent = 0
    if (!enough) return null
    const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0))
    let at = 0
    for (const c of chunks) { out.set(c, at); at += c.length }
    return out
  }
}

/**
 * Float samples at `rate` Hz -> 16-bit mono PCM at 24 kHz, the body the route takes.
 * The microphone runs at the device's own rate (usually 48 kHz): Firefox refuses to connect a microphone to an
 * audio context of another rate, so the context is never asked for 24 kHz and the samples are brought down here.
 * Each output sample is the mean of the input samples it covers, which keeps high hiss from folding into the voice.
 */
export function toPcm16(samples: Float32Array, rate: number): Int16Array {
  const step = rate / PHRASE_RATE
  const out = new Int16Array(Math.floor(samples.length / step))
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * step), to = Math.max(from + 1, Math.min(samples.length, Math.floor((i + 1) * step)))
    let sum = 0
    for (let j = from; j < to; j++) sum += samples[j]
    const v = Math.max(-1, Math.min(1, sum / (to - from)))
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff
  }
  return out
}
