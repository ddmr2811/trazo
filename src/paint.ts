// Cómo se pinta un nodo (fondo, transformación): lo comparten el lienzo, la exportación a HTML y el código.
import type { Doc, Paint, TNode } from '../shared/ops.ts'

/** Puntos en horizontal: el relleno de una fila de plato (el alto del nodo es el tamaño del punto). */
export const dotsCss = (color: string, h: number) => `radial-gradient(circle at ${h / 2}px ${h / 2}px, ${color} ${h / 2}px, transparent ${h / 2 + 0.4}px) 0 0 / ${h * 3}px ${h}px repeat-x`

/** Rotación (grados, sobre el centro), volteo y la escala de la animación. */
export function nodeTransform(n: TNode, scale?: number) {
  const t = [
    n.rotation ? `rotate(${n.rotation}deg)` : '',
    n.flipX || n.flipY ? `scale(${n.flipX ? -1 : 1}, ${n.flipY ? -1 : 1})` : '',
    scale !== undefined ? `scale(${scale})` : '',
  ].filter(Boolean)
  return t.length ? t.join(' ') : undefined
}

/** El modo de las variables en el que se ve un nodo: el de su frame (themeMode) o el del documento. */
export function modeOf(doc: Doc, id: string): string {
  for (let n: TNode | undefined = doc.nodes[id]; n; n = n.parent ? doc.nodes[n.parent] : undefined) if (n.themeMode && !(n.parent === null && pageToggle(doc, n))) return n.themeMode
  return doc.mode ?? (doc.modes ?? ['light'])[0]
}
/** Una página (frame raíz) con botón de tema: su themeMode es el tema con el que arranca, no uno fijo (si no, el botón no haría nada). */
export function pageToggle(doc: Doc, root: TNode): boolean {
  const walk = (id: string): boolean => { const n = doc.nodes[id]; return !!n && (!!n.web?.theme || n.children.some(walk)) }
  return walk(root.id)
}

/** Un panel de pestañas que no es el de la pestaña activa (web.tab con on, o la primera): no se ve. */
export function panelOff(doc: Doc, n: TNode): boolean {
  const p = n.web?.panel
  if (!p) return false
  let on = 0
  for (const x of Object.values(doc.nodes)) if (x.web?.tab?.group === p.group && x.web.tab.on) { on = x.web.tab.i; break }
  return p.i !== on
}

/** Grano de película hecho con ruido SVG (feTurbulence), del color pedido: nada de imágenes de fuera. */
export function grainCss(color: string, amount = 0.06) {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255).toFixed(3))
  const a = Math.min(0.3, Math.max(0, amount))
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='g' color-interpolation-filters='sRGB'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${(a * 2.4).toFixed(3)} 0 0 0 ${(-a * 0.6).toFixed(3)}'/></filter><rect width='100%' height='100%' filter='url(#g)'/></svg>`
  return `url("data:image/svg+xml,${svg.replace(/[<>#"%]/g, (c) => encodeURIComponent(c))}") 0 0 / 180px 180px`
}

/** Las capas de un relleno en un modo (las que no dicen modo valen en todos), de abajo arriba. */
export const paintsIn = (fills: Paint[] | undefined, mode?: string) => (fills ?? []).filter((p) => !p.mode || p.mode === mode)

const layerCss = (p: Paint) => {
  const stops = p.stops?.length ? p.stops.map((s) => `${s.color} ${s.at}%`).join(', ') : `${p.from}, ${p.to ?? p.from}`
  if (p.type === 'linear') return `linear-gradient(${p.angle ?? 180}deg, ${stops})`
  if (p.type === 'radial') return `radial-gradient(${p.size ? `${p.size[0]}% ${p.size[1]}%` : 'circle'} at ${p.at ? `${p.at[0]}% ${p.at[1]}%` : 'center'}, ${stops})`
  if (p.type === 'grain') return grainCss(p.from, p.amount)
  return `linear-gradient(${p.from}, ${p.from})`
}

/** Fondo: los rellenos extra del modo (el último encima) sobre el color base (o lo que diga `base`, p. ej. una variable). */
export function paintCss(n: TNode, mode?: string, base: string = n.fill) {
  const fills = paintsIn(n.fills, mode)
  if (!fills.length) return base
  return `${[...fills].reverse().map(layerCss).join(', ')}, ${base}`
}

/** Pesos que tiene cada familia en Google Fonts (si se pide un rango que no tiene, no carga). */
export const GF_WGHT: Record<string, string> = { 'Instrument Sans': '400..700', 'Familjen Grotesk': '400..700', 'Bricolage Grotesque': '200..800', 'Schibsted Grotesk': '400..900', Literata: '200..900' }
/** La hoja de Google Fonts para unas familias (sin las que solo están en Trazo, como Doto Trazo). */
export function googleFontsUrl(families: string[]): string | null {
  const gf = families.filter((f) => !LOCAL_FONTS[f]).map((f) => `family=${f.replace(/ /g, '+')}:wght@${GF_WGHT[f] ?? '300..800'}`).join('&')
  return gf ? `https://fonts.googleapis.com/css2?${gf}&display=swap` : null
}

/** Letras propias de Trazo (no están en Google Fonts o se sirven aquí): el kit «dm» las usa. */
export const LOCAL_FONTS: Record<string, { file: string; range?: string }> = {
  'Hanken Grotesk': { file: 'hanken-grotesk-latin.woff2' },
  'Doto Trazo': { file: 'doto-trazo-latin.woff2', range: 'U+0000-00B6,U+00B8-FFFF' },
}
