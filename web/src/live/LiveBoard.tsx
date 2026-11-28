// The F13 drawing as live DOM: marked parts take the mark colour, and a tap on any part corrects
// the marks (ARCHITECTURE.md 2.5 step 5). Taps go through the shared marks store (marks.ts).
import { useEffect, useRef, type MouseEvent } from 'react'
import { cycleMark, useLiveMarks } from './marks.ts'
import { sanitizeSvg } from './svg.ts'
import styles from './LiveBoard.module.css'

export interface LiveBoardProps {
  svg: string
  /** Doctor taps mark parts; off for a read-only copy. */
  editable?: boolean
  className?: string
}

export function LiveBoard({ svg, editable = true, className }: LiveBoardProps) {
  const host = useRef<HTMLDivElement>(null)
  const { marks } = useLiveMarks()

  useEffect(() => {
    const box = host.current
    if (!box) return
    const node = sanitizeSvg(svg)
    box.replaceChildren(...(node ? [node] : []))
    // Each group fades in after the one before, so the board reads as being drawn.
    node?.querySelectorAll(':scope > *').forEach((el, i) => (el as SVGElement).style.setProperty('--n', String(i)))
    node?.querySelectorAll('[data-part] *').forEach((el) => {
      const paint = paintChannel(el)
      if (paint) el.setAttribute('data-paint', paint)
    })
  }, [svg])

  useEffect(() => {
    const box = host.current
    if (!box) return
    const kinds = new Map(marks.filter((m) => m.svgPart).map((m) => [m.svgPart as string, m.kind]))
    box.querySelectorAll('[data-part]').forEach((g) => {
      const kind = kinds.get(g.getAttribute('data-part') ?? '')
      if (kind) g.setAttribute('data-mark', kind)
      else g.removeAttribute('data-mark')
    })
  }, [marks, svg])

  const onClick = (e: MouseEvent) => {
    if (!editable) return
    const g = (e.target as Element).closest?.('[data-part]')
    const name = g?.getAttribute('data-part')
    if (name && name !== 'flow') cycleMark(name)
  }

  return (
    <div
      ref={host}
      className={[styles.board, editable && styles.editable, className].filter(Boolean).join(' ')}
      onClick={onClick}
      role="img"
      aria-label="F13 diagram. Tap a part to mark it red, again for yellow, again to clear."
    />
  )
}

const INK = /^(none|#0{3}(0{3})?|black|transparent)$/i

/**
 * Which colour of a shape carries the part: F13 fills areas but draws ligaments as wide coloured
 * strokes over a black one (samples/knee-labelled.svg). Black outlines stay black so the shape still reads.
 */
function paintChannel(el: Element): 'fill' | 'stroke' | null {
  const fill = (el.getAttribute('fill') ?? '').trim()
  const stroke = (el.getAttribute('stroke') ?? '').trim()
  if (fill && !INK.test(fill)) return 'fill'
  if (stroke && !INK.test(stroke)) return 'stroke'
  return null
}
