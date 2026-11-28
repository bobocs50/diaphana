// Shapes of the live step, copied from docs/CONTRACTS.md "Transcript to diagram prompt" (D-010).
// Change them there first; this file follows.

export type Level = 'kid' | 'adult' | 'senior'

export type MarkKind = 'damaged' | 'important' | 'info'

export interface Mark {
  partId: string
  kind: MarkKind
  note?: string
}

export interface Fact {
  head: string
  body: string
}

export interface LivePromptRequest {
  visitId: string
  transcript: string
  level: Level
  language: string
}

export interface LivePromptResponse {
  f13Prompt: string
  marks: Mark[]
  facts: Fact[]
  atlasNames: Record<string, string>
}

/** Where a piece of the result came from, so sample data is never shown as real (AGENTS.md). */
export type Source = 'live' | 'sample'

export interface LiveResult {
  prompt: LivePromptResponse
  promptSource: Source
  svg: string
  svgSource: Source
  /** Why a sample stood in, in plain words; empty when everything was live. */
  fallbackReason: string
}
