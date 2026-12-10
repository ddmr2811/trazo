// Vectores en el editor: trazados en coordenadas del lienzo, crear un trazado (pluma), rehacer su caja al editar
// puntos e importar SVG como capas editables.
import { absPos, defaults, insertNode, newId, updateNode, type Doc, type TNode } from './doc.ts'
import { boundsOf, parsePath, shapeToPath, transformSubs, writePath, type Sub } from '../shared/path.ts'
import { wrap } from './edit.ts'

/** Subtrazados de un nodo path en coordenadas del lienzo. */
export function worldSubs(doc: Doc, id: string): Sub[] {
  const n = doc.nodes[id]
  const p = absPos(doc, id)
  const [vw, vh] = n.vb ?? [n.w || 1, n.h || 1]
  return transformSubs(parsePath(n.path ?? ''), [n.w / vw, 0, 0, n.h / vh, p.x, p.y])
}

/** Pone un trazado (en coordenadas del lienzo) en un nodo, ajustando su caja a los puntos. */
export function setWorldSubs(doc: Doc, id: string, subs: Sub[]): Doc {
  const n = doc.nodes[id]
  const b = boundsOf(subs)
  const pa = n.parent ? absPos(doc, n.parent) : { x: 0, y: 0 }
  const local = transformSubs(subs, [1, 0, 0, 1, -b.x, -b.y])
  return updateNode(doc, id, { x: round(b.x - pa.x), y: round(b.y - pa.y), w: round(Math.max(1, b.w)), h: round(Math.max(1, b.h)), vb: [Math.max(1e-6, b.w), Math.max(1e-6, b.h)], path: writePath(local) })
}
const round = (v: number) => Math.round(v * 100) / 100

/** Nodo path nuevo a partir de un trazado en coordenadas del lienzo. */
export function addPath(doc: Doc, subs: Sub[], parent: string | null, props: Partial<TNode> = {}): { doc: Doc; id: string } {
  const id = newId(doc, props.name ?? 'trazado')
  let d = insertNode(doc, { ...defaults('path', id), parent, name: 'Trazado', path: '', ...props })
  d = setWorldSubs(d, id, subs)
  return { doc: d, id }
}

type M = [number, number, number, number, number, number]
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]

/** Lee el atributo transform (matrix, translate, scale, rotate, skew) como matriz. */
function parseTransform(t: string | null): M {
  let m: M = [1, 0, 0, 1, 0, 0]
  if (!t) return m
  for (const [, fn, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = args.split(/[\s,]+/).filter(Boolean).map(Number)
    let k: M = [1, 0, 0, 1, 0, 0]
    if (fn === 'matrix' && a.length === 6) k = a as M
    else if (fn === 'translate') k = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]
    else if (fn === 'scale') k = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]
    else if (fn === 'rotate') {
      const r = ((a[0] ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      k = [c, s, -s, c, 0, 0]
      if (a.length === 3) k = mul(mul([1, 0, 0, 1, a[1], a[2]], k), [1, 0, 0, 1, -a[1], -a[2]])
    } else if (fn === 'skewX') k = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0]
    else if (fn === 'skewY') k = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0]
    m = mul(m, k)
  }
  return m
}

const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'])

/** Color de SVG a hex (o transparent). Los que no se entienden (url(#degradado)) se dejan en gris. */
function color(v: string | null | undefined, fallback: string): string {
  if (!v) return fallback
  if (v === 'none' || v === 'transparent') return 'transparent'
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return v.toLowerCase()
  const m = v.match(/rgba?\(([^)]+)\)/)
  if (m) {
    const [r, g, b, a] = m[1].split(/[\s,/]+/).map(Number)
    const h = (x: number) => Math.round(x).toString(16).padStart(2, '0')
    return `#${h(r)}${h(g)}${h(b)}${a !== undefined && a < 1 ? h(a * 255) : ''}`
  }
  if (v === 'currentColor') return '#111111'
  const named: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', blue: '#0000ff', green: '#008000', gray: '#808080', grey: '#808080' }
  return named[v.toLowerCase()] ?? (v.startsWith('url(') ? '#9aa0a6' : fallback)
}

/**
 * SVG como capas editables: cada forma pasa a ser un trazado (con su color, borde y transformaciones ya aplicadas),
 * los <g> pasan a ser grupos y el conjunto queda en un grupo con el tamaño del SVG en el punto indicado.
 */
export function importSvg(doc: Doc, text: string, at: { x: number; y: number }, parent: string | null = null): { doc: Doc; id: string } | null {
  const xml = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = xml.querySelector('svg')
  if (!svg || xml.querySelector('parsererror')) return null
  const vb = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  const W = vb.length === 4 ? vb[2] : parseFloat(svg.getAttribute('width') ?? '100') || 100
  const H = vb.length === 4 ? vb[3] : parseFloat(svg.getAttribute('height') ?? '100') || 100
  // Escala para que algo enorme o diminuto entre a un tamaño razonable (lado mayor entre 24 y 640).
  const k = Math.max(24, Math.min(640, Math.max(W, H))) / Math.max(W, H)
  const base: M = mul([k, 0, 0, k, at.x, at.y], vb.length === 4 ? [1, 0, 0, 1, -vb[0], -vb[1]] : [1, 0, 0, 1, 0, 0])
  let d = doc
  const ids: string[] = []
  type Inh = { fill: string; stroke: string; sw: number }
  const walk = (el: Element, m: M, inh: Inh, out: string[]) => {
    const style = Object.fromEntries((el.getAttribute('style') ?? '').split(';').map((x) => x.split(':').map((y) => y.trim())).filter((x) => x.length === 2))
    const attr = (k: string) => style[k] ?? el.getAttribute(k)
    const here: Inh = { fill: color(attr('fill'), inh.fill), stroke: color(attr('stroke'), inh.stroke), sw: attr('stroke-width') ? parseFloat(attr('stroke-width')!) : inh.sw }
    const mm = mul(m, parseTransform(el.getAttribute('transform')))
    const tag = el.tagName.toLowerCase()
    if (tag === 'g' || tag === 'svg') {
      const kids: string[] = []
      for (const c of el.children) walk(c, mm, here, kids)
      if (tag === 'g' && kids.length > 1) {
        const r = wrap(d, kids, 'group')
        if (r) { d = updateNode(r.doc, r.id, { name: el.getAttribute('id') ?? 'Grupo' }); out.push(r.id); return }
      }
      out.push(...kids)
      return
    }
    if (!SHAPES.has(tag)) return
    const a: Record<string, string> = {}
    for (const at2 of el.attributes) a[at2.name] = at2.value
    const subs = transformSubs(parsePath(shapeToPath(tag, a)), mm)
    if (!subs.length) return
    const stroke = here.stroke !== 'transparent' && here.sw > 0
    const r = addPath(d, subs, parent, {
      name: el.getAttribute('id') ?? (tag === 'path' ? 'Trazado' : tag),
      fill: tag === 'line' || tag === 'polyline' ? (here.fill === '#000000' ? 'transparent' : here.fill) : here.fill,
      stroke: stroke ? here.stroke : '#000000', strokeWidth: stroke ? Math.round(here.sw * k * 100) / 100 : 0,
      fillRule: attr('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero',
      cap: (attr('stroke-linecap') as TNode['cap']) ?? 'butt', join: (attr('stroke-linejoin') as TNode['join']) ?? 'miter',
    })
    d = r.doc
    out.push(r.id)
  }
  walk(svg, base, { fill: '#000000', stroke: 'transparent', sw: 1 }, ids)
  if (!ids.length) return null
  if (ids.length === 1) return { doc: d, id: ids[0] }
  const g = wrap(d, ids, 'group')
  return g && { doc: updateNode(g.doc, g.id, { name: 'SVG' }), id: g.id }
}

import { commit, getState, select, setState, type PenPt } from './store.ts'
import { frameAt } from './doc.ts'

/** Termina el trazado de la pluma (abierto o cerrado) y lo crea como capa. */
export function finishPen(closed = false) {
  const s = getState()
  const pts = s.pen?.pts ?? []
  setState({ pen: null, tool: 'select' })
  if (pts.length < 2) return
  const seg = (a: PenPt, b: PenPt) => ({ c1: a.out ?? { x: a.x, y: a.y }, c2: b.in ?? { x: b.x, y: b.y }, to: { x: b.x, y: b.y }, line: !a.out && !b.in })
  const segs = pts.slice(1).map((p, i) => seg(pts[i], p))
  if (closed) segs.push(seg(pts[pts.length - 1], pts[0]))
  const sub: Sub = { start: { x: pts[0].x, y: pts[0].y }, segs, closed }
  const parent = frameAt(s.doc, pts[0].x, pts[0].y)
  const r = addPath(s.doc, [sub], parent, closed ? { fill: '#d9d9d9', strokeWidth: 1.5, stroke: '#111111' } : {})
  commit(r.doc)
  select([r.id])
}
