import { describe, expect, it } from 'vitest'
import { toLiveUpdate } from './toLiveUpdate.ts'
import { SAMPLE_PROMPT } from './sample.ts'

describe('toLiveUpdate', () => {
  it('keys a mark by the slug of its atlas name, the way F13 names the drawn part', () => {
    const u = toLiveUpdate({ ...SAMPLE_PROMPT, facts: [{ head: 'h', body: 'b' }] }, 'live')
    expect(u.marks).toEqual([{ partId: 'anterior-cruciate-ligament', kind: 'damaged', note: 'partial tear' }])
    expect(u.atlasNames).toEqual({ acl: 'Anterior cruciate ligament', 'anterior-cruciate-ligament': 'Anterior cruciate ligament' })
    expect(u.facts).toEqual([{ head: 'h', body: 'b' }])
  })

  it('labels sample marks and facts as sample on the board', () => {
    const u = toLiveUpdate({ ...SAMPLE_PROMPT, facts: [{ head: 'h', body: 'b' }] }, 'sample')
    expect(u.marks?.[0].note).toBe('Sample: partial tear')
    expect(u.facts?.[0].head).toBe('Sample: h')
  })

  it('keeps an id with no atlas name as it is', () => {
    const u = toLiveUpdate({ f13Prompt: 'x', marks: [{ partId: 'left-atrium', kind: 'important' }], facts: [], atlasNames: {} }, 'live')
    expect(u.marks?.[0].partId).toBe('left-atrium')
  })
})
