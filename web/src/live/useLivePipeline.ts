// Transcript → F13 request → drawing → marks, ARCHITECTURE.md 2.5 steps 2-4 (D-010).
// Each step falls back to the labelled sample on its own, so a missing server piece never blanks the board.
import { useCallback, useEffect, useRef, useState } from 'react'
import { describeError, requestDiagram, requestLivePrompt } from './api.ts'
import { getLiveMarks, setBoardMarks } from './marks.ts'
import { SAMPLE_PROMPT, SAMPLE_SVG } from './sample.ts'
import { partNamesFromText } from './svg.ts'
import type { Level, LivePromptResponse, LiveResult, Source } from './types.ts'

export type StepKey = 'prompt' | 'draw' | 'marks'
export type StepState = 'waiting' | 'running' | 'done' | 'sample' | 'failed'

export interface Step {
  key: StepKey
  label: string
  state: StepState
  ms: number | null
  detail: string
}

const LABELS: Record<StepKey, string> = {
  prompt: 'Transcript to F13 request',
  draw: 'F13 draws the board',
  marks: 'Marks placed on the parts',
}

const idle = (): Step[] => (Object.keys(LABELS) as StepKey[]).map((key) => ({ key, label: LABELS[key], state: 'waiting', ms: null, detail: '' }))

export interface PipelineOptions {
  visitId: string
  level: Level
  language: string
  onResult?: (result: LiveResult) => void
  /**
   * Hand the answer to a host that draws and keeps marks itself (the doctor dashboard's transcript slot).
   * With a host, a failed step never fills the board with the sample on its own: that board is sent
   * to the patient, so the sample only goes in when the doctor asks for it (`applySample`).
   */
  handoff?: Handoff
}

export interface Handoff {
  apply(prompt: LivePromptResponse, source: Source): void
  draw(request: string): void
}

export function useLivePipeline({ visitId, level, language, onResult, handoff }: PipelineOptions) {
  const [steps, setSteps] = useState<Step[]>(idle)
  const [result, setResult] = useState<LiveResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [sampleOffered, setSampleOffered] = useState(false)
  const ctrl = useRef<AbortController | null>(null)
  const onResultRef = useRef(onResult)
  const handoffRef = useRef(handoff)
  useEffect(() => {
    onResultRef.current = onResult
    handoffRef.current = handoff
  }, [onResult, handoff])
  useEffect(() => () => ctrl.current?.abort(), [])

  const patch = (key: StepKey, p: Partial<Step>) => setSteps((s) => s.map((x) => (x.key === key ? { ...x, ...p } : x)))

  const run = useCallback(
    async (transcript: string) => {
      const text = transcript.trim()
      if (!text) return
      ctrl.current?.abort()
      const c = new AbortController()
      ctrl.current = c
      setBusy(true)
      setSampleOffered(false)
      setSteps(idle())
      const reasons: string[] = []
      const host = handoffRef.current

      let prompt: LivePromptResponse
      let promptSource: Source = 'live'
      let t = performance.now()
      patch('prompt', { state: 'running' })
      try {
        prompt = await requestLivePrompt({ visitId, transcript: text, level, language }, c.signal)
        if (c.signal.aborted) return
        patch('prompt', { state: 'done', ms: performance.now() - t, detail: `${prompt.marks.length} marks heard` })
      } catch (e) {
        if (c.signal.aborted) return
        if (host) {
          patch('prompt', { state: 'failed', ms: performance.now() - t, detail: describeError(e) })
          setSampleOffered(true)
          setBusy(false)
          return
        }
        prompt = SAMPLE_PROMPT
        promptSource = 'sample'
        reasons.push(`Transcript step: ${describeError(e)}`)
        patch('prompt', { state: 'sample', ms: performance.now() - t, detail: describeError(e) })
      }

      if (host) {
        host.apply(prompt, promptSource)
        host.draw(prompt.f13Prompt)
        patch('draw', { state: 'done', ms: 0, detail: 'Request handed to the board' })
        patch('marks', { state: 'done', ms: 0, detail: `${prompt.marks.length} marks handed to the board` })
        setBusy(false)
        return
      }

      let svg: string
      let svgSource: Source = 'live'
      t = performance.now()
      patch('draw', { state: 'running' })
      try {
        const drawn = await requestDiagram(prompt.f13Prompt, language, c.signal)
        if (c.signal.aborted) return
        svg = drawn.svg
        patch('draw', { state: 'done', ms: performance.now() - t, detail: drawn.seconds !== null ? `F13 ${drawn.seconds} s` : '' })
      } catch (e) {
        if (c.signal.aborted) return
        svg = SAMPLE_SVG
        svgSource = 'sample'
        reasons.push(`F13: ${describeError(e)}`)
        patch('draw', { state: 'sample', ms: performance.now() - t, detail: describeError(e) })
      }

      t = performance.now()
      const parts = partNamesFromText(svg)
      setBoardMarks(prompt.marks, prompt.atlasNames, parts, promptSource === 'live' && svgSource === 'live' ? 'live' : 'sample')
      const placed = getLiveMarks().marks.filter((m) => m.svgPart).length
      patch('marks', {
        state: parts.length ? 'done' : 'failed',
        ms: performance.now() - t,
        detail: parts.length
          ? `${placed} of ${prompt.marks.length} marks found among ${parts.length} named parts`
          : 'The drawing has no named parts to mark.',
      })

      const out: LiveResult = { prompt, promptSource, svg, svgSource, fallbackReason: reasons.join(' · ') }
      setResult(out)
      setBusy(false)
      onResultRef.current?.(out)
    },
    [visitId, level, language],
  )

  /** Host mode only: the doctor chose to fill the board with the labelled sample answer. */
  const applySample = useCallback(() => {
    const host = handoffRef.current
    if (!host) return
    host.apply(SAMPLE_PROMPT, 'sample')
    host.draw(SAMPLE_PROMPT.f13Prompt)
    setSampleOffered(false)
    patch('draw', { state: 'sample', ms: 0, detail: 'Sample request handed to the board' })
    patch('marks', { state: 'sample', ms: 0, detail: `${SAMPLE_PROMPT.marks.length} sample marks handed to the board` })
  }, [])

  const cancel = useCallback(() => {
    ctrl.current?.abort()
    setBusy(false)
  }, [])

  return { steps, result, busy, run, cancel, sampleOffered, applySample }
}
