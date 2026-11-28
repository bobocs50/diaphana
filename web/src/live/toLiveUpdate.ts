// The live answer in the doctor dashboard's own shape (web/src/doctor/types.ts LiveUpdate, D-010).
import type { LiveUpdate } from '../doctor/types'
import { slug } from './parts.ts'
import type { LivePromptResponse, Source } from './types.ts'

/**
 * The dashboard keys marks by the drawing's `data-part`, and F13 names parts after the words of the
 * request (PLATFORM_CONSTRAINTS.md), so a mark goes in under the slug of the anatomy name when the LLM
 * gave one (`acl` → `anterior-cruciate-ligament`), else under its own id. Spelling only, no anatomy.
 */
export function toLiveUpdate(prompt: LivePromptResponse, source: Source): LiveUpdate {
  const idFor = (partId: string) => slug(prompt.atlasNames[partId] ?? partId) || partId
  const tag = (text: string) => (source === 'sample' ? `Sample: ${text}` : text)
  const atlasNames: Record<string, string> = {}
  for (const [id, name] of Object.entries(prompt.atlasNames)) {
    atlasNames[id] = name
    atlasNames[idFor(id)] = name
  }
  return {
    f13Prompt: prompt.f13Prompt,
    marks: prompt.marks.map((m) => ({ partId: idFor(m.partId), kind: m.kind, note: tag(m.note ?? '') })),
    facts: prompt.facts.map((f) => ({ head: tag(f.head), body: f.body })),
    atlasNames,
  }
}
