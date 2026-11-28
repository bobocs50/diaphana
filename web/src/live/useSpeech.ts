// Speech-to-text for the live transcript. Gemini hears it (D-024): the microphone is cut into phrases and each
// one goes to POST /api/live/transcribe. Without a Gemini key on the server, or without microphone access from
// this page, the browser's Web Speech API takes over; Chrome sends the audio to Google for that.
import { useCallback, useEffect, useRef, useState } from 'react'
import { PhraseCutter, toPcm16 } from './phrases.ts'

export type SpeechEngine = 'gemini' | 'browser'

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

// lib.dom does not type the Web Speech API in every TypeScript version, so the slice used is typed here.
interface RecognitionAlternative { transcript: string }
interface RecognitionResult { isFinal: boolean; length: number; [i: number]: RecognitionAlternative }
interface RecognitionEvent { resultIndex: number; results: { length: number; [i: number]: RecognitionResult } }
interface RecognitionErrorEvent { error: string }
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in the address bar, or type below.',
  'service-not-allowed': 'This browser does not allow speech-to-text here. Type below instead.',
  'audio-capture': 'No microphone was found. Type below instead.',
  network: 'Speech-to-text lost its connection. Press listen again, or type below.',
}

export interface Speech {
  supported: boolean
  listening: boolean
  /** Which engine the running, or last, session used; null before the first start. */
  engine: SpeechEngine | null
  /** Finished phrases, oldest first. */
  segments: string[]
  /** The phrase still being heard. */
  interim: string
  error: string
  start(): void
  stop(): void
  reset(): void
}

export function useSpeech(lang: string): Speech {
  const [supported] = useState(() => typeof window !== 'undefined' && (canRecord() || recognitionCtor() !== null))
  const [engine, setEngine] = useState<SpeechEngine | null>(null)
  const stopPhrases = useRef<(() => void) | null>(null)
  const [listening, setListening] = useState(false)
  const [segments, setSegments] = useState<string[]>([])
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const rec = useRef<Recognition | null>(null)
  const wanted = useRef(false)

  const stop = useCallback(() => {
    wanted.current = false
    rec.current?.stop()
    stopPhrases.current?.()
  }, [])

  // Gemini: record, cut at pauses, send each phrase as soon as it is cut; the answers are appended in the order they were spoken.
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
    setEngine('gemini')
    setListening(true)
    return true
  }, [])

  const startBrowser = useCallback(() => {
    const Ctor = recognitionCtor()
    if (!Ctor) { wanted.current = false; setError('The microphone is blocked. Allow it in the address bar, or type below.'); return }
    const r = new Ctor()
    r.lang = lang
    r.continuous = true
    r.interimResults = true
    r.onresult = (e) => {
      let live = ''
      const done: string[] = []
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0]?.transcript.trim() ?? ''
        if (!text) continue
        if (e.results[i].isFinal) done.push(text)
        else live += (live ? ' ' : '') + text
      }
      if (done.length) setSegments((s) => [...s, ...done])
      setInterim(live)
    }
    r.onerror = (e) => {
      // Silence is normal while the doctor listens to the patient; only real failures stop the mic.
      if (e.error === 'no-speech' || e.error === 'aborted') return
      wanted.current = false
      setError(ERRORS[e.error] ?? `Speech-to-text stopped (${e.error}).`)
    }
    r.onend = () => {
      setInterim('')
      // Chrome ends a session after a pause; the doctor expects it to keep listening until stopped.
      if (wanted.current) {
        try { r.start() } catch { wanted.current = false; setListening(false) }
      } else {
        setListening(false)
        rec.current = null
      }
    }
    rec.current = r
    try {
      r.start()
      setEngine('browser')
      setListening(true)
    } catch {
      wanted.current = false
      setError('Speech-to-text could not start. Type below instead.')
    }
  }, [lang])

  const start = useCallback(() => {
    if (wanted.current) return
    wanted.current = true
    setError('')
    void (async () => {
      if (canRecord() && (await serverHearsSpeech()) && wanted.current && (await startPhrases())) return
      if (wanted.current) startBrowser()
    })()
  }, [startPhrases, startBrowser])

  const reset = useCallback(() => {
    setSegments([])
    setInterim('')
  }, [])

  useEffect(() => () => {
    wanted.current = false
    rec.current?.abort()
    stopPhrases.current?.()
  }, [])

  return { supported, listening, engine, segments, interim, error, start, stop, reset }
}
