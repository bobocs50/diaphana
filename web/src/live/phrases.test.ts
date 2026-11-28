import { describe, expect, it } from 'vitest'
import { PhraseCutter, toPcm16 } from './phrases.ts'

// Sample signals, not speech: a tone stands in for a voice, zeros for a pause.
const RATE = 24_000, BLOCK = 4096
const block = (level: number) => Float32Array.from({ length: BLOCK }, (_, i) => Math.sin(i / 8) * level)
const feed = (c: PhraseCutter, level: number, seconds: number) => {
  let out: Float32Array | null = null
  for (let i = 0; i < Math.ceil(seconds * RATE / BLOCK); i++) out = c.push(block(level), RATE) ?? out
  return out
}

describe('PhraseCutter', () => {
  it('ends a phrase at a pause and keeps a little lead-in', () => {
    const c = new PhraseCutter()
    expect(feed(c, 0, 1)).toBeNull()
    expect(feed(c, 0.2, 2)).toBeNull()
    const phrase = feed(c, 0, 1)
    expect(phrase).not.toBeNull()
    const seconds = phrase!.length / RATE
    expect(seconds).toBeGreaterThan(2.5)
    expect(seconds).toBeLessThan(3.8)
  })

  it('drops a click, and silence alone never makes a phrase', () => {
    const c = new PhraseCutter()
    feed(c, 0.2, 0.2)
    expect(feed(c, 0, 1.5)).toBeNull()
    expect(feed(c, 0, 5)).toBeNull()
    expect(c.flush()).toBeNull()
  })

  it('cuts a speaker who never pauses, and flush returns what was heard when the mic stops', () => {
    const c = new PhraseCutter()
    expect(feed(c, 0.2, 11)).not.toBeNull()
    const d = new PhraseCutter()
    feed(d, 0.2, 1)
    expect(d.flush()!.length).toBeGreaterThan(RATE * 0.9)
  })

  it('treats steady room noise as the floor, not as speech', () => {
    const c = new PhraseCutter()
    expect(feed(c, 0.008, 8)).toBeNull()
  })
})

describe('toPcm16', () => {
  it('resamples to 24 kHz and clips to 16 bits', () => {
    // 48 kHz is what Firefox and most devices hand over: two input samples become one, averaged
    expect([...toPcm16(Float32Array.from([1, 1, -1, -1, 1, -1, 0.5, 0.5]), 48_000)]).toEqual([32767, -32768, 0, 16383])
    expect(toPcm16(new Float32Array(44_100), 44_100).length).toBe(24_000)
    expect([...toPcm16(Float32Array.from([1, -1, 2, 0]), 24_000)]).toEqual([32767, -32768, 32767, 0])
  })
})
