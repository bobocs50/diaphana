/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { atlasNameFor, resolvePart, slug } from './parts.ts'

// The part names of the real F13 knee drawing (samples/knee-labelled.svg), read as text.
const knee = readFileSync(new URL('../../../samples/knee-labelled.svg', import.meta.url), 'utf8')
const parts = [...new Set([...knee.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]))]

describe('resolvePart', () => {
  it('finds the drawing part by exact id', () => {
    expect(resolvePart('femur', {}, parts)).toBe('femur')
  })

  it('reaches the drawing part through the atlas name the LLM gave (CONTRACTS.md example)', () => {
    expect(resolvePart('acl', { acl: 'Anterior cruciate ligament' }, parts)).toBe('anterior-cruciate-ligament')
  })

  it('accepts the same words in another order', () => {
    expect(resolvePart('meniscus-medial', {}, parts)).toBe('medial-meniscus')
  })

  it('returns null rather than guessing', () => {
    expect(resolvePart('acl', {}, parts)).toBeNull()
    expect(resolvePart('left-atrium', {}, parts)).toBeNull()
  })
})

describe('atlasNameFor', () => {
  it('prefers the name given for the mark, then for the drawing part', () => {
    expect(atlasNameFor('anterior-cruciate-ligament', 'acl', { acl: 'Anterior cruciate ligament' })).toBe('Anterior cruciate ligament')
    expect(atlasNameFor('femur', 'femur', {})).toBeNull()
  })

  it('slugs names the way F13 writes data-part', () => {
    expect(slug('  Anterior cruciate ligament ')).toBe('anterior-cruciate-ligament')
  })
})
