// A mark names a part the way the LLM wrote it (`acl`); the drawing names it the way F13 heard it
// (`anterior-cruciate-ligament`, PLATFORM_CONSTRAINTS.md). This joins the two by spelling only:
// no anatomy knowledge lives here, so nothing can be invented (AGENTS.md).

export function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const tokenKey = (s: string) => slug(s).split('-').filter(Boolean).sort().join(' ')

/**
 * Finds the drawing's own part for a mark: exact id, then the atlas name the LLM gave for it
 * (CONTRACTS.md `atlasNames`), then the same words in another order (`meniscus-medial`).
 */
export function resolvePart(partId: string, atlasNames: Record<string, string>, svgParts: string[]): string | null {
  const candidates = [partId, atlasNames[partId]].filter((c): c is string => Boolean(c))
  for (const c of candidates) {
    const hit = svgParts.find((p) => p === c || p === slug(c))
    if (hit) return hit
  }
  for (const c of candidates) {
    const key = tokenKey(c)
    const hit = svgParts.find((p) => tokenKey(p) === key)
    if (hit) return hit
  }
  return null
}

/** The anatomy name to hand the 3D lookup (ARCHITECTURE.md 2.4), when the LLM gave one. */
export function atlasNameFor(svgPart: string, partId: string, atlasNames: Record<string, string>): string | null {
  if (atlasNames[partId]) return atlasNames[partId]
  if (atlasNames[svgPart]) return atlasNames[svgPart]
  const hit = Object.entries(atlasNames).find(([id, name]) => slug(id) === svgPart || slug(name) === svgPart)
  return hit ? hit[1] : null
}
