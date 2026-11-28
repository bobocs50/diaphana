import { describe, expect, it } from 'vitest'
import { ApiError, parseLivePrompt } from './api.ts'
import { SAMPLE_PROMPT } from './sample.ts'

describe('parseLivePrompt', () => {
  it('keeps a well-formed answer as is', () => {
    expect(parseLivePrompt(SAMPLE_PROMPT)).toEqual(SAMPLE_PROMPT)
  })

  it('drops marks without a part and unknown kinds become info', () => {
    const out = parseLivePrompt({ f13Prompt: 'x', marks: [{ kind: 'damaged' }, { partId: 'a', kind: 'weird' }], facts: [{}], atlasNames: { a: 1, b: 'B' } })
    expect(out.marks).toEqual([{ partId: 'a', kind: 'info', note: undefined }])
    expect(out.facts).toEqual([])
    expect(out.atlasNames).toEqual({ b: 'B' })
  })

  it('refuses an answer with no F13 request', () => {
    expect(() => parseLivePrompt({ marks: [] })).toThrow(ApiError)
  })
})
