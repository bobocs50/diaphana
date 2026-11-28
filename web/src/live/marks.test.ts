import { beforeEach, describe, expect, it } from 'vitest'
import { clearLiveMarks, cycleMark, getLiveMarks, setBoardMarks } from './marks.ts'
import { SAMPLE_PROMPT } from './sample.ts'

const parts = ['femur', 'tibia', 'anterior-cruciate-ligament']

describe('live marks store', () => {
  beforeEach(() => clearLiveMarks())

  it('places the sample mark on the drawing part and keeps its atlas name', () => {
    setBoardMarks(SAMPLE_PROMPT.marks, SAMPLE_PROMPT.atlasNames, parts, 'sample')
    const [m] = getLiveMarks().marks
    expect(m).toMatchObject({ partId: 'acl', svgPart: 'anterior-cruciate-ligament', kind: 'damaged', atlasName: 'Anterior cruciate ligament', by: 'transcript' })
    expect(getLiveMarks().source).toBe('sample')
  })

  it('cycles a tapped part red, yellow, clear', () => {
    setBoardMarks([], {}, parts, 'live')
    cycleMark('tibia')
    expect(getLiveMarks().marks.map((m) => [m.svgPart, m.kind, m.by])).toEqual([['tibia', 'damaged', 'doctor']])
    cycleMark('tibia')
    expect(getLiveMarks().marks[0].kind).toBe('important')
    cycleMark('tibia')
    expect(getLiveMarks().marks).toEqual([])
  })
})
