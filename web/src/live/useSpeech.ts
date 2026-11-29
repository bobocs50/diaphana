import { useCallback, useEffect, useRef, useState } from 'react'
import { PhraseCutter, toPcm16 } from './phrases.ts'

// Asked once per page: whether the server can transcribe at all.
let geminiReady: Promise<boolean> | null = null
function serverHearsSpeech(): Promise<boolean> {
  geminiReady ??= fetch('/api/health')
    .then((r) => r.json())
    .then((h: { gemini?: unknown }) => h?.gemini === true)
    .catch(() => false)
  return geminiReady
}
const canRecord = () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

async function transcribe(pcm: Int16Array): Promise<string> {
  const res = await fetch('/api/live/transcribe', { method: 'POST', headers: { 'Content-Type': 'audio/pcm' }, body: pcm.buffer as ArrayBuffer })
  const json = (await res.json().catch(() => null)) as { text?: unknown; error?: { message?: unknown } } | null
  if (!res.ok) throw new Error(typeof json?.error?.message === 'string' ? json.error.message : 'The phrase could not be transcribed.')
  return typeof json?.text === 'string' ? json.text.trim() : ''
}

export interface Speech {
  supported: boolean
  listening: boolean
  /** Finished phrases, oldest first. */
  segments: string[]
  /** The phrase still being heard. */
  interim: string
  error: string
  start(): void
  stop(): void
  reset(): void
}

export function useSpeech(): Speech {
  const [supported] = useState(canRecord)
  const stopPhrases = useRef<(() => void) | null>(null)
  const [listening, setListening] = useState(false)
  const [segments, setSegments] = useState<string[]>([])
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const wanted = useRef(false)

  const stop = useCallback(() => {
    wanted.current = false
    stopPhrases.current?.()
  }, [])

  const startPhrases = useCallback(async (): Promise<boolean> => {
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }) }
    catch { return false }
    if (!wanted.current) { stream.getTracks().forEach((t) => t.stop()); return true }
    // The device's own rate, not 24 kHz: Firefox cannot connect a microphone to a context of another rate.
    const ctx = new AudioContext()
    const source = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(4096, 1, 1)
    const cutter = new PhraseCutter()
    let queue: Promise<void> = Promise.resolve(), waiting = 0
    const send = (phrase: Float32Array | null) => {
      if (!phrase) return
      const pcm = toPcm16(phrase, ctx.sampleRate)
      waiting++
      setInterim('…')
      // Sent now, not behind the phrase before it: one slow answer used to hold every later phrase back.
      const heard = transcribe(pcm)
      heard.catch(() => {}) // its failure is reported below, in its turn
      queue = queue.then(() => heard).then(
        (text) => { if (text) { setError(''); setSegments((s) => [...s, text]) } },
        (e: unknown) => setError(e instanceof Error ? e.message : 'The phrase could not be transcribed.'),
      ).then(() => { if (--waiting === 0) setInterim('') })
    }
    tap.onaudioprocess = (e) => send(cutter.push(e.inputBuffer.getChannelData(0), ctx.sampleRate))
    source.connect(tap)
    // A script processor only runs while it leads to the output; the gain keeps the doctor's voice out of the speakers.
    const mute = ctx.createGain()
    mute.gain.value = 0
    tap.connect(mute)
    mute.connect(ctx.destination)
    stopPhrases.current = () => {
      stopPhrases.current = null
      send(cutter.flush())
      tap.disconnect(); source.disconnect(); mute.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      void ctx.close()
      setListening(false)
    }
    setListening(true)
    return true
  }, [])

  const start = useCallback(() => {
    if (wanted.current) return
    wanted.current = true
    setError('')
    void (async () => {
      const ready = await serverHearsSpeech()
      if (!wanted.current || (ready && await startPhrases())) return
      if (!wanted.current) return
      wanted.current = false
      setError(ready ? 'The microphone could not open. Check your browser permissions.'
        : 'Transcription is unavailable. Check the Gemini server connection.')
    })()
  }, [startPhrases])

  const reset = useCallback(() => {
    setSegments([])
    setInterim('')
  }, [])

  useEffect(() => () => {
    wanted.current = false
    stopPhrases.current?.()
  }, [])

  return { supported, listening, segments, interim, error, start, stop, reset }
}
