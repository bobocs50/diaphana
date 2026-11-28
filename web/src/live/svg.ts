// F13 SVG goes into the page as live DOM so each part can be tapped, so it is cleaned first
// (ARCHITECTURE.md 2.1: "SVG is sanitised before insert", D-006). Same rules as prototype `cleanSvg`,
// plus links: only in-document `#refs` and inline images survive.

const DROP = 'script, foreignObject, iframe, object, embed, audio, video, handler, listener'
const SAFE_HREF = /^(#|data:image\/(png|jpeg|gif|webp);)/i

export function sanitizeSvg(text: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement
  if (!svg || svg.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null
  svg.querySelectorAll(DROP).forEach((n) => n.remove())
  for (const el of [svg, ...Array.from(svg.querySelectorAll('*'))]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const value = attr.value.trim()
      if (name.startsWith('on')) el.removeAttribute(attr.name)
      else if ((name === 'href' || name === 'xlink:href') && !SAFE_HREF.test(value)) el.removeAttribute(attr.name)
      else if (/javascript:|url\(\s*['"]?\s*[^#'"\s]/i.test(value)) el.removeAttribute(attr.name)
    }
  }
  // The board sizes the drawing; F13's fixed width/height would fight the layout.
  svg.removeAttribute('width')
  svg.removeAttribute('height')
  return document.importNode(svg, true) as unknown as SVGSVGElement
}

/** Part names carried by the drawing itself (`data-part`, PLATFORM_CONSTRAINTS.md Espresso rows). */
export function svgPartNames(svg: ParentNode): string[] {
  const names = new Set<string>()
  svg.querySelectorAll('[data-part]').forEach((g) => {
    const name = g.getAttribute('data-part')
    if (name && name !== 'flow') names.add(name)
  })
  return [...names]
}

export function partNamesFromText(text: string): string[] {
  const svg = sanitizeSvg(text)
  return svg ? svgPartNames(svg) : []
}
