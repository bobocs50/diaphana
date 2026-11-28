// The microphone and transcript panel (LANES.md, transcript lane): the doctor talks, the transcript
// grows, and every few phrases, or on "Draw now", it becomes a board (ARCHITECTURE.md 2.5, D-010).
// Typing stays as the fallback when there is no microphone or speech-to-text fails (D-010).
import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PenLine, RotateCcw } from 'lucide-react'
import { Button, Chip, Eyebrow, Mono } from '../kit'
import { SAMPLE_TRANSCRIPT } from './sample.ts'
import { useLivePipeline, type Step } from './useLivePipeline.ts'
import { useSpeech } from './useSpeech.ts'
import type { Level, LiveResult } from './types.ts'
import styles from './LiveTranscriptPanel.module.css'

/** New finished phrases before the board redraws by itself ("every few sentences", ARCHITECTURE.md 2.5). */
const AUTO_EVERY = 3

export interface LiveTranscriptPanelProps {
  visitId?: string
  /** BCP 47 tag for speech-to-text; its first part goes to the server as `language`. */
  speechLang?: string
  onResult?: (result: LiveResult) => void
  className?: string
}

const LEVELS: { id: Level; label: string }[] = [
  { id: 'kid', label: 'Kid' },
  { id: 'adult', label: 'Adult' },
  { id: 'senior', label: 'Senior' },
]

export function LiveTranscriptPanel({ visitId = '', speechLang = 'en-US', onResult, className }: LiveTranscriptPanelProps) {
  const speech = useSpeech(speechLang)
  const [level, setLevel] = useState<Level>('adult')
  const [typed, setTyped] = useState('')
  const [auto, setAuto] = useState(true)
  const language = speechLang.split('-')[0] || 'en'
  const pipeline = useLivePipeline({ visitId, level, language, onResult })

  const spoken = speech.segments.join(' ')
  const transcript = [spoken, typed.trim()].filter(Boolean).join(' ')

  // Counted in phrases, not punctuation: Chrome's speech results often come without full stops.
  const drawnAt = useRef(0)
  const { run, busy } = pipeline
  useEffect(() => {
    if (!auto || busy || speech.segments.length - drawnAt.current < AUTO_EVERY) return
    drawnAt.current = speech.segments.length
    void run(speech.segments.join(' ') + (typed.trim() ? ' ' + typed.trim() : ''))
  }, [auto, busy, run, speech.segments, typed])

  const drawNow = () => {
    drawnAt.current = speech.segments.length
    void run(transcript)
  }

  const reset = () => {
    speech.reset()
    setTyped('')
    drawnAt.current = 0
  }

  return (
    <section className={[styles.panel, className].filter(Boolean).join(' ')} aria-label="Live transcript">
      <header className={styles.head}>
        <Eyebrow>Live transcript</Eyebrow>
        <span className={styles.status} data-on={speech.listening || undefined}>
          <span className={styles.dot} aria-hidden="true" />
          {speech.listening ? 'Listening' : 'Mic off'}
        </span>
      </header>

      <div className={styles.controls}>
        {speech.supported ? (
          <Button onClick={speech.listening ? speech.stop : speech.start} aria-pressed={speech.listening}>
            {speech.listening ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
            {speech.listening ? 'Stop listening' : 'Start listening'}
          </Button>
        ) : (
          <p className={styles.note}>This browser has no speech-to-text. Type what you say below.</p>
        )}
        <Button variant="quiet" onClick={drawNow} disabled={!transcript || busy}>
          <PenLine size={16} aria-hidden="true" />
          {busy ? 'Drawing…' : 'Draw now'}
        </Button>
      </div>
      {speech.supported && !speech.listening && (
        <p className={styles.note}>Chrome sends your voice to Google to turn it into text (Q-010).</p>
      )}
      {speech.error && <p className={styles.error} role="alert">{speech.error}</p>}

      <div className={styles.transcript} aria-live="polite">
        {speech.segments.length === 0 && !speech.interim ? (
          <p className={styles.placeholder}>Talk normally. What you say appears here.</p>
        ) : (
          <p>
            {spoken}
            {speech.interim && <span className={styles.interim}> {speech.interim}</span>}
          </p>
        )}
      </div>

      <label className={styles.typedLabel}>
        <Eyebrow>Or type</Eyebrow>
        <textarea
          className={styles.typed}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          rows={2}
          placeholder="Partial tear of the front cruciate ligament, left knee…"
        />
      </label>

      <div className={styles.row}>
        <div className={styles.chips} role="group" aria-label="Patient level">
          {LEVELS.map((l) => (
            <Chip key={l.id} className={styles.chip} live={level === l.id} onClick={() => setLevel(l.id)}>
              {l.label}
            </Chip>
          ))}
        </div>
        <Chip className={styles.chip} live={auto} onClick={() => setAuto((a) => !a)} title={`Redraw after every ${AUTO_EVERY} new phrases`}>
          Auto-draw
        </Chip>
      </div>

      <div className={styles.row}>
        <button type="button" className={styles.link} onClick={() => setTyped(SAMPLE_TRANSCRIPT)}>
          Use the sample sentence
        </button>
        <button type="button" className={styles.link} onClick={reset} disabled={!transcript}>
          <RotateCcw size={12} aria-hidden="true" /> Clear
        </button>
      </div>

      <Steps steps={pipeline.steps} />
      {pipeline.result?.fallbackReason && (
        <p className={styles.sample} role="status">
          <Mono>SAMPLE</Mono> A server step did not answer, so a sample stands in. {pipeline.result.fallbackReason}
        </p>
      )}
    </section>
  )
}

const STATE_TEXT: Record<Step['state'], string> = { waiting: '', running: 'running', done: 'done', sample: 'sample', failed: 'failed' }

function Steps({ steps }: { steps: Step[] }) {
  if (steps.every((s) => s.state === 'waiting')) return null
  return (
    <ol className={styles.steps}>
      {steps.map((s) => (
        <li key={s.key} className={styles.step} data-state={s.state}>
          <Mono className={styles.time}>{s.ms === null ? '—' : `${(s.ms / 1000).toFixed(1)} s`}</Mono>
          <span className={styles.stepLabel}>{s.label}</span>
          {STATE_TEXT[s.state] && <Mono className={styles.tag}>{STATE_TEXT[s.state]}</Mono>}
          {s.detail && <span className={styles.detail}>{s.detail}</span>}
        </li>
      ))}
    </ol>
  )
}
