// Vista previa del cristal del estilo Glass en el lienzo y en el HTML exportado: desenfoque, borde claro y brillo en
// CSS. No es el kit (que deforma con WebGL2 y se mueve con muelles): ese va en la exportación a React.
import type { TNode } from '../shared/ops.ts'

/** Reglas CSS (propiedad → valor) de un control de cristal, o null si el nodo no es de cristal. */
export function glassRules(n: TNode): Record<string, string> | null {
  const g = n.web?.glass
  // El interruptor y la casilla no son una caja de cristal: el control se dibuja aparte (controlBox).
  if (!g || g.c === 'switch' || g.c === 'checkbox') return null
  // Los controles del kit son redondos del todo (el botón, la pestaña, la insignia, el campo); la tarjeta, no.
  const round = g.c !== 'card'
  const tinted = g.material === 'tinted' && n.fill !== 'transparent'
  return {
    ...(round && { 'border-radius': `${Math.round(n.h / 2)}px` }),
    background: tinted ? n.fill : g.c === 'card' ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.22)',
    'backdrop-filter': `blur(${g.c === 'card' ? 14 : 6}px) saturate(1.8)`,
    '-webkit-backdrop-filter': `blur(${g.c === 'card' ? 14 : 6}px) saturate(1.8)`,
    'box-shadow': 'inset 0 1px 0 rgba(255,255,255,0.75), inset 0 -1px 0 rgba(0,0,0,0.06), inset 0 0 0 1px rgba(255,255,255,0.45), 0 6px 20px rgba(0,0,0,0.12)',
  }
}

/** Las mismas reglas como estilo de React. */
export function glassStyle(n: TNode): Record<string, string> | null {
  const r = glassRules(n)
  if (!r) return null
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/^-webkit-/, 'Webkit-').replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]))
}

/** El interruptor o la casilla dibujados (vista previa): su caja dentro del nodo y sus colores. */
export function controlBox(n: TNode): { track: { x: number; y: number; w: number; h: number; r: number; bg: string }; knob?: { x: number; y: number; d: number } } | null {
  const g = n.web?.glass
  if (!g || (g.c !== 'switch' && g.c !== 'checkbox')) return null
  const on = g.checked ?? true
  if (g.c === 'switch') {
    const h = g.size === 'sm' ? 22 : g.size === 'lg' ? 36 : 28
    const w = Math.round(h * 1.65)
    const track = { x: n.w - w, y: Math.round((n.h - h) / 2), w, h, r: h / 2, bg: on ? '#3291FF' : '#E3E3E8' }
    return { track, knob: { x: on ? track.x + w - h + 2 : track.x + 2, y: track.y + 2, d: h - 4 } }
  }
  const d = g.size === 'sm' ? 18 : g.size === 'lg' ? 28 : 22
  return { track: { x: 0, y: Math.round((n.h - d) / 2), w: d, h: d, r: Math.round(d * 0.28), bg: on ? '#3291FF' : '#FFFFFF' } }
}

/** El mismo control como CSS de la exportación HTML (::before la pista o la caja, ::after el botón). */
export function controlCss(n: TNode, sel: string): string {
  const b = controlBox(n)
  if (!b) return ''
  const t = b.track
  const out = [`${sel}::before{content:"";position:absolute;left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px;border-radius:${t.r}px;background:${t.bg};outline:1px solid rgba(0,0,0,0.08);outline-offset:-1px}`]
  if (b.knob) out.push(`${sel}::after{content:"";position:absolute;left:${b.knob.x}px;top:${b.knob.y}px;width:${b.knob.d}px;height:${b.knob.d}px;border-radius:50%;background:#fff}`)
  return out.join('\n')
}
