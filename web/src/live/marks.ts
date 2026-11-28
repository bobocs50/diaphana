// The marks of the live board, in one store outside React, so the doctor dashboard and the 3D body
// can read the same marks without owning the transcript panel (ARCHITECTURE.md 2.5 steps 4-5).
// Until the dashboard's own marks API lands on this branch, this is the hand-off point.
import { useSyncExternalStore } from 'react'
import { atlasNameFor, resolvePart } from './parts.ts'
import type { Mark, MarkKind, Source } from './types.ts'

export interface LiveMark extends Mark {
  /** The drawing's own `data-part`, or null when the drawing has no such part. */
  svgPart: string | null
  /** Name for the 3D lookup (`findStructure`, CONTRACTS.md), when one is known. */
  atlasName: string | null
  /** `transcript` came from the LLM; `doctor` is a tap or correction on the drawing. */
  by: 'transcript' | 'doctor'
}

export interface LiveMarksState {
  marks: LiveMark[]
  svgParts: string[]
  atlasNames: Record<string, string>
  source: Source | null
}

const EMPTY: LiveMarksState = { marks: [], svgParts: [], atlasNames: {}, source: null }
let state: LiveMarksState = EMPTY
const listeners = new Set<() => void>()

function commit(next: LiveMarksState) {
  state = next
  listeners.forEach((l) => l())
}

export function subscribeLiveMarks(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getLiveMarks(): LiveMarksState {
  return state
}

export function useLiveMarks(): LiveMarksState {
  return useSyncExternalStore(subscribeLiveMarks, getLiveMarks, getLiveMarks)
}

/** A new board replaces every mark: the old ids may not exist in the new drawing. */
export function setBoardMarks(marks: Mark[], atlasNames: Record<string, string>, svgParts: string[], source: Source) {
  commit({
    svgParts,
    atlasNames,
    source,
    marks: marks.map((m) => {
      const svgPart = resolvePart(m.partId, atlasNames, svgParts)
      return { ...m, svgPart, atlasName: svgPart ? atlasNameFor(svgPart, m.partId, atlasNames) : atlasNames[m.partId] ?? null, by: 'transcript' }
    }),
  })
}

/** Doctor taps cycle a part through red, yellow and clear (DESIGN.md 4 mark colours). */
const NEXT: Record<MarkKind | 'none', MarkKind | 'none'> = { none: 'damaged', damaged: 'important', important: 'none', info: 'damaged' }

export function cycleMark(svgPart: string) {
  const current = state.marks.find((m) => m.svgPart === svgPart)
  const next = NEXT[current?.kind ?? 'none']
  const rest = state.marks.filter((m) => m.svgPart !== svgPart)
  if (next === 'none') return commit({ ...state, marks: rest })
  commit({
    ...state,
    marks: [
      ...rest,
      {
        partId: current?.partId ?? svgPart,
        svgPart,
        kind: next,
        note: current?.note,
        atlasName: current?.atlasName ?? atlasNameFor(svgPart, svgPart, state.atlasNames),
        by: 'doctor',
      },
    ],
  })
}

export function clearLiveMarks() {
  commit(EMPTY)
}
