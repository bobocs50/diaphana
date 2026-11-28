// Speech-to-text through the browser's Web Speech API, the demo fallback named in Q-010.
// Chrome sends the audio to Google for this; the panel says so before the mic starts.
import { useCallback, useEffect, useRef, useState } from 'react'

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
  const [supported] = useState(() => typeof window !== 'undefined' && recognitionCtor() !== null)
  const [listening, setListening] = useState(false)
  const [segments, setSegments] = useState<string[]>([])
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const rec = useRef<Recognition | null>(null)
  const wanted = useRef(false)

  const stop = useCallback(() => {
    wanted.current = false
    rec.current?.stop()
  }, [])

  const start = useCallback(() => {
    const Ctor = recognitionCtor()
    if (!Ctor || wanted.current) return
    setError('')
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
    wanted.current = true
    rec.current = r
    try {
      r.start()
      setListening(true)
    } catch {
      wanted.current = false
      setError('Speech-to-text could not start. Type below instead.')
    }
  }, [lang])

  const reset = useCallback(() => {
    setSegments([])
    setInterim('')
  }, [])

  useEffect(() => () => {
    wanted.current = false
    rec.current?.abort()
  }, [])

  return { supported, listening, segments, interim, error, start, stop, reset }
}
