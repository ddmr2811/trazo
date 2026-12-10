// Importar una web pública por URL como capas editables: Playwright la abre a 1440 de ancho en el servidor y se
// recorre su DOM: lo que tiene fondo, borde o sombra pasa a frame; los textos, a texto (con su tipografía y color);
// las imágenes, a imagen. Cada petición que hace la página pasa por la misma comprobación que el proxy de imágenes
// (solo http/https a direcciones públicas), para que una URL no sirva para llegar a la red interna.

export interface WebNode {
  id: string
  parent: string | null
  type: 'frame' | 'text' | 'image'
  name: string
  x: number
  y: number
  w: number
  h: number
  fill?: string
  stroke?: string
  strokeWidth?: number
  radius?: number
  opacity?: number
  text?: string
  fontSize?: number
  fontWeight?: number
  fontFamily?: string
  align?: 'left' | 'center' | 'right'
  lineHeight?: number
  letterSpacing?: number
  src?: string
  shadow?: { x: number; y: number; blur: number; color: string } | null
}

/** Se ejecuta dentro de la página (no puede usar nada de fuera). */
function walkPage({ max, maxH }: { max: number; maxH: number }): { title: string; w: number; h: number; bg: string; nodes: WebNode[] } {
  const hex = (c: string): string | null => {
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    if (a < 0.02) return null
    const h = (x: number) => Math.round(x).toString(16).padStart(2, '0')
    return `#${h(r)}${h(g)}${h(b)}${a < 0.99 ? h(a * 255) : ''}`
  }
  const font = (ff: string) => (/mono|code|courier/i.test(ff) ? 'Geist Mono' : /(^|,)\s*['"]?[^,]*serif/i.test(ff) && !/sans/i.test(ff) ? 'Newsreader' : 'Geist')
  const nodes: WebNode[] = []
  let n = 0
  const id = () => `w${++n}`
  const sx = window.scrollX, sy = window.scrollY
  const box = (r: DOMRect) => ({ x: Math.round(r.left + sx), y: Math.round(r.top + sy), w: Math.round(r.width), h: Math.round(r.height) })
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'META', 'LINK', 'HEAD'])
  const walk = (el: Element, parent: string | null) => {
    if (nodes.length >= max || skip.has(el.tagName)) return
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.02) return
    const r = el.getBoundingClientRect()
    if (r.top + sy > maxH) return
    const b = box(r)
    const tag = el.tagName
    if (tag === 'IMG') {
      const src = (el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src
      if (b.w > 2 && b.h > 2 && /^https:\/\//.test(src)) nodes.push({ id: id(), parent, type: 'image', name: (el as HTMLImageElement).alt || 'Imagen', ...b, src, radius: parseFloat(cs.borderTopLeftRadius) || 0 })
      return
    }
    if (tag === 'svg') {
      if (b.w > 2 && b.h > 2) {
        const clone = el.cloneNode(true) as SVGElement
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
        clone.setAttribute('color', cs.color)
        const xml = new XMLSerializer().serializeToString(clone)
        nodes.push({ id: id(), parent, type: 'image', name: 'Icono', ...b, src: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(xml)))}` })
      }
      return
    }
    const bg = hex(cs.backgroundColor)
    const bgImg = cs.backgroundImage.match(/url\(["']?(https:[^"')]+)/)?.[1]
    const bw = parseFloat(cs.borderTopWidth) || 0
    const border = bw > 0 && cs.borderTopStyle !== 'none' ? hex(cs.borderTopColor) : null
    const sh = cs.boxShadow !== 'none' ? cs.boxShadow.match(/(rgba?\([^)]+\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/) : null
    const visual = (bg || bgImg || border || sh) && b.w > 1 && b.h > 1
    let here = parent
    if (visual || el === document.body) {
      here = id()
      nodes.push({
        id: here, parent, type: 'frame', name: el.getAttribute('aria-label') || el.id || el.className?.toString().split(' ')[0] || tag.toLowerCase(), ...b,
        fill: el === document.body ? (bg ?? '#ffffff') : bg ?? 'transparent', stroke: border ?? undefined, strokeWidth: border ? bw : 0,
        radius: parseFloat(cs.borderTopLeftRadius) || 0, opacity: Number(cs.opacity),
        shadow: sh ? { x: Number(sh[2]), y: Number(sh[3]), blur: Number(sh[4]), color: hex(sh[1]) ?? '#00000022' } : null,
      })
      if (bgImg) nodes.push({ id: id(), parent: here, type: 'image', name: 'Fondo', ...b, src: bgImg })
    }
    for (const c of el.childNodes) {
      if (nodes.length >= max) return
      if (c.nodeType === Node.TEXT_NODE) {
        const text = (c.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (!text) continue
        const range = document.createRange()
        range.selectNodeContents(c)
        const rr = range.getBoundingClientRect()
        if (rr.width < 1 || rr.height < 1 || rr.top + sy > maxH) continue
        const fs = parseFloat(cs.fontSize) || 16
        const lh = cs.lineHeight === 'normal' ? 1.3 : (parseFloat(cs.lineHeight) || fs * 1.3) / fs
        const t = box(rr)
        nodes.push({
          id: id(), parent: here, type: 'text', name: text.slice(0, 40), ...t, w: t.w + 2,
          text: cs.textTransform === 'uppercase' ? text.toUpperCase() : text, fontSize: Math.round(fs * 10) / 10, fontWeight: Number(cs.fontWeight) || 400,
          fontFamily: font(cs.fontFamily), fill: hex(cs.color) ?? '#111111', align: (['center', 'right'].includes(cs.textAlign) ? cs.textAlign : 'left') as WebNode['align'],
          lineHeight: Math.round(Math.min(4, Math.max(0.6, lh)) * 100) / 100, letterSpacing: parseFloat(cs.letterSpacing) || 0,
        })
      } else if (c.nodeType === Node.ELEMENT_NODE) walk(c as Element, here)
    }
  }
  walk(document.body, null)
  const h = Math.min(maxH, document.documentElement.scrollHeight)
  return { title: document.title, w: document.documentElement.clientWidth, h, bg: hex(getComputedStyle(document.body).backgroundColor) ?? '#ffffff', nodes }
}

export async function importWeb(url: string, safe: (u: string) => Promise<URL>) {
  await safe(url)
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36 Trazo' })
    // Toda petición de la página (también redirecciones, imágenes y scripts) pasa la comprobación.
    await page.route('**/*', async (route) => {
      const u = route.request().url()
      if (u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
      try {
        await safe(u)
        await route.continue()
      } catch {
        await route.abort()
      }
    })
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
    // Bajar hasta el final para que carguen las imágenes perezosas, y volver arriba.
    await page.evaluate(async () => {
      for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 8000); y += 800) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)) }
      window.scrollTo(0, 0)
    })
    await page.waitForTimeout(600)
    return await page.evaluate(walkPage, { max: 1500, maxH: 8000 })
  } finally {
    await browser.close()
  }
}
