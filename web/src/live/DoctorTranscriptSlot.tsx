// The transcript panel inside the doctor dashboard (ARCHITECTURE.md 2.5, D-010). The dashboard owns the
// board, drawing and marks; this hands it the F13 request and what the transcript step heard.
import { useMemo } from 'react'
import type { TranscriptSlotApi } from '../doctor/DoctorDashboard'
import { LiveTranscriptPanel } from './LiveTranscriptPanel.tsx'
import { toLiveUpdate } from './toLiveUpdate.ts'
import type { Handoff } from './useLivePipeline.ts'

export function DoctorTranscriptSlot({ api }: { api: TranscriptSlotApi }) {
  const { applyLive, draw } = api
  const handoff = useMemo<Handoff>(
    () => ({
      apply: (prompt, source) => applyLive(toLiveUpdate(prompt, source)),
      draw: (request) => draw(request),
    }),
    [applyLive, draw],
  )
  return <LiveTranscriptPanel handoff={handoff} level={api.level} tone="dark" />
}
