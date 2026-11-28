// The live pipeline on one screen, at /live (ARCHITECTURE.md 2.5, D-010): transcript on the left,
// the F13 board in the middle, the particle body and the side facts on the right. The doctor
// dashboard can mount the same pieces (LiveTranscriptPanel, LiveBoard, useLiveMarks) on its own.
import { useMemo, useState } from 'react'
import { DarkPanel, Eyebrow, Glass, Mono } from '../kit'
import { ParticleBody } from '../body3d/ParticleBody'
import { LiveBoard } from './LiveBoard.tsx'
import { LiveTranscriptPanel } from './LiveTranscriptPanel.tsx'
import { cycleMark, useLiveMarks } from './marks.ts'
import type { LiveResult } from './types.ts'
import styles from './LiveScreen.module.css'

export function LiveScreen() {
  const [result, setResult] = useState<LiveResult | null>(null)
  const [unmatched, setUnmatched] = useState<string[]>([])
  const live = useLiveMarks()

  // The 3D lookup prefers the anatomy name the LLM gave; the drawing's own name is the fallback.
  const marked = useMemo(
    () => live.marks.map((m) => ({ part: m.atlasName ?? m.svgPart ?? m.partId, kind: m.kind })),
    [live.marks],
  )

  return (
    <main className={styles.page}>
      <Glass as="aside" className={styles.left}>
        <LiveTranscriptPanel onResult={setResult} />
      </Glass>

      <section className={styles.board} aria-label="Diagram">
        <header className={styles.boardHead}>
          <Eyebrow>F13 board</Eyebrow>
          {result && (
            <Mono className={styles.source} data-sample={result.svgSource === 'sample' || undefined}>
              {result.svgSource === 'sample' ? 'Sample drawing' : 'Drawn live by F13'}
            </Mono>
          )}
        </header>
        {result ? (
          <LiveBoard svg={result.svg} className={styles.svg} />
        ) : (
          <div className={styles.empty}>
            <h1 className={styles.title}>Talk, and the diagram draws itself.</h1>
            <p className={styles.lede}>Start listening, or type a sentence, then press Draw now.</p>
          </div>
        )}
      </section>

      <section className={styles.right}>
        <div className={styles.body}>
          <ParticleBody
            marked={marked}
            onUnmatched={setUnmatched}
            onPartTap={(tap) => {
              if (tap && live.svgParts.includes(tap.part)) cycleMark(tap.part)
            }}
          />
        </div>
        <SidePanel result={result} unmatched={unmatched} />
      </section>
    </main>
  )
}

function SidePanel({ result, unmatched }: { result: LiveResult | null; unmatched: string[] }) {
  const { marks, source } = useLiveMarks()
  if (!result) return null
  return (
    <DarkPanel className={styles.side}>
      {source === 'sample' && (
        <p className={styles.sampleBadge}>
          <Mono>SAMPLE</Mono> Not from this visit
        </p>
      )}
      <Eyebrow>Marks</Eyebrow>
      {marks.length === 0 ? (
        <p className={styles.muted}>No marks yet. Tap a part of the drawing.</p>
      ) : (
        <ul className={styles.marks}>
          {marks.map((m) => (
            <li key={`${m.partId}-${m.svgPart}`} className={styles.mark}>
              <span className={styles.swatch} data-kind={m.kind} aria-hidden="true" />
              <span>
                {m.atlasName ?? m.svgPart ?? m.partId}
                {m.note && <span className={styles.muted}> · {m.note}</span>}
                {!m.svgPart && <span className={styles.muted}> · not in this drawing</span>}
              </span>
              <Mono className={styles.by}>{m.by}</Mono>
            </li>
          ))}
        </ul>
      )}
      {unmatched.length > 0 && (
        <p className={styles.muted}>
          Not in the 3D data yet (Q-011): {unmatched.join(', ')}
        </p>
      )}

      {result.prompt.facts.length > 0 && (
        <>
          <Eyebrow>In plain words</Eyebrow>
          {result.prompt.facts.map((f, i) => (
            <div key={i} className={styles.fact}>
              {f.head && <strong>{f.head}</strong>}
              {f.body && <p>{f.body}</p>}
            </div>
          ))}
        </>
      )}

      <Eyebrow>F13 request</Eyebrow>
      <blockquote className={styles.prompt}>
        {result.prompt.f13Prompt}
        {result.promptSource === 'sample' && <Mono className={styles.by}> sample</Mono>}
      </blockquote>
    </DarkPanel>
  )
}
