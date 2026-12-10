// Transformaciones del editor (puras): agrupar, envolver en frame, desagrupar, alinear, distribuir,
// voltear, escalar con todo lo de dentro y añadir auto layout. Las usan los atajos, la paleta y el panel.
import { absBounds, absPos, defaults, insertNode, isAncestor, newId, removeNode, reparent, updateNode, type Doc, type TNode } from './doc.ts'
import type { Layout } from '../shared/ops.ts'

const siblings = (d: Doc, parent: string | null) => (parent ? d.nodes[parent].children : d.root)

/** Los de más arriba de la selección (sin los que ya van dentro de otro seleccionado), en orden de capas. */
export function topLevel(d: Doc, ids: string[]) {
  const tops = ids.filter((id) => d.nodes[id] && !ids.some((o) => o !== id && isAncestor(d, o, id)))
  const order = (id: string) => siblings(d, d.nodes[id].parent).indexOf(id)
  return tops.sort((a, b) => order(a) - order(b))
}

/** Mete la selección en un grupo (Ctrl+G) o en un frame (Ctrl+Alt+G), sin mover nada en el lienzo. */
export function wrap(d: Doc, ids: string[], kind: 'group' | 'frame'): { doc: Doc; id: string } | null {
  const tops = topLevel(d, ids)
  if (!tops.length) return null
  const parent = d.nodes[tops[tops.length - 1]].parent
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  for (const id of tops) {
    const b = absBounds(d, id)
    x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h)
  }
  const pa = parent ? absPos(d, parent) : { x: 0, y: 0 }
  const id = newId(d, kind === 'group' ? 'grupo' : 'frame')
  const index = siblings(d, parent).indexOf(tops[tops.length - 1]) + 1
  const node: TNode = {
    ...defaults('frame', id), name: kind === 'group' ? 'Grupo' : 'Frame', parent,
    x: x1 - pa.x, y: y1 - pa.y, w: x2 - x1, h: y2 - y1, fill: 'transparent', clip: false, ...(kind === 'group' && { group: true }),
  }
  let out = insertNode(d, node, index)
  for (const c of tops) out = reparent(out, c, id, undefined, true)
  return { doc: out, id }
}

/** Saca lo que hay dentro de un grupo o frame a su padre, donde estaba, y lo quita (Ctrl+Shift+G). */
export function ungroup(d: Doc, id: string): { doc: Doc; ids: string[] } {
  const g = d.nodes[id]
  if (!g || g.type !== 'frame' || !g.children.length) return { doc: d, ids: [id] }
  const kids = [...g.children]
  let index = siblings(d, g.parent).indexOf(id)
  let out = d
  for (const c of kids) out = reparent(out, c, g.parent, index++, true)
  return { doc: removeNode(out, id), ids: kids }
}

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom'

/** Alinea la selección entre sí; con un solo elemento, dentro de su frame. */
export function align(d: Doc, ids: string[], mode: AlignMode): Doc {
  const tops = topLevel(d, ids)
  if (!tops.length) return d
  const box = tops.length === 1
    ? (d.nodes[tops[0]].parent ? absBounds(d, d.nodes[tops[0]].parent!) : null)
    : tops.map((i) => absBounds(d, i)).reduce((a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x), h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y) }))
  if (!box) return d
  for (const id of tops) {
    const b = absBounds(d, id)
    const n = d.nodes[id]
    const dx = mode === 'left' ? box.x - b.x : mode === 'right' ? box.x + box.w - b.x - b.w : mode === 'hcenter' ? box.x + (box.w - b.w) / 2 - b.x : 0
    const dy = mode === 'top' ? box.y - b.y : mode === 'bottom' ? box.y + box.h - b.y - b.h : mode === 'vcenter' ? box.y + (box.h - b.h) / 2 - b.y : 0
    d = updateNode(d, id, { x: Math.round(n.x + dx), y: Math.round(n.y + dy) })
  }
  return d
}

/** Reparte el espacio entre 3 o más elementos para que los huecos sean iguales. */
export function distribute(d: Doc, ids: string[], axis: 'x' | 'y'): Doc {
  const tops = topLevel(d, ids)
  if (tops.length < 3) return d
  const k = axis === 'x' ? 'w' : 'h'
  const items = tops.map((id) => ({ id, b: absBounds(d, id) })).sort((a, b) => a.b[axis] - b.b[axis])
  const first = items[0].b, last = items[items.length - 1].b
  const total = items.reduce((a, i) => a + i.b[k], 0)
  const gap = (last[axis] + last[k] - first[axis] - total) / (items.length - 1)
  let pos = first[axis]
  for (const { id, b } of items) {
    d = updateNode(d, id, { [axis]: Math.round(d.nodes[id][axis] + pos - b[axis]) })
    pos += b[k] + gap
  }
  return d
}

export function flip(d: Doc, ids: string[], axis: 'x' | 'y'): Doc {
  for (const id of topLevel(d, ids)) d = updateNode(d, id, axis === 'x' ? { flipX: !d.nodes[id].flipX } : { flipY: !d.nodes[id].flipY })
  return d
}

/** Escala proporcional (herramienta K): el nodo y todo lo de dentro, con textos, bordes, radios, sombras y márgenes. */
export function scaleNode(d: Doc, id: string, f: number, top = true): Doc {
  const n = d.nodes[id]
  const r = (v: number) => Math.round(v * f * 100) / 100
  const p: Partial<TNode> = {
    w: Math.max(1, r(n.w)), h: Math.max(1, r(n.h)), radius: r(n.radius), strokeWidth: r(n.strokeWidth),
    fontSize: Math.max(4, r(n.fontSize)), letterSpacing: r(n.letterSpacing),
    shadow: n.shadow && { ...n.shadow, x: r(n.shadow.x), y: r(n.shadow.y), blur: r(n.shadow.blur) },
  }
  if (!top) Object.assign(p, { x: r(n.x), y: r(n.y) })
  if (n.layout) p.layout = { ...n.layout, gap: r(n.layout.gap), pad: n.layout.pad.map(r) as Layout['pad'] }
  d = updateNode(d, id, p)
  for (const c of n.children) d = scaleNode(d, c, f, false)
  return d
}

/**
 * Mayús+A: un frame sin auto layout lo gana (dirección, hueco y márgenes deducidos de cómo están sus hijos);
 * una selección de varios se envuelve en un frame con auto layout que se ajusta al contenido.
 */
export function addAutoLayout(d: Doc, ids: string[]): { doc: Doc; id: string } | null {
  let id = ids.length === 1 && d.nodes[ids[0]]?.type === 'frame' && !d.nodes[ids[0]].layout ? ids[0] : null
  let hug = false
  if (!id) {
    const w = wrap(d, ids, 'frame')
    if (!w) return null
    d = w.doc
    id = w.id
    hug = true
  }
  const f = d.nodes[id]
  const kids = f.children.map((c) => d.nodes[c])
  const spanX = kids.length ? Math.max(...kids.map((k) => k.x + k.w)) - Math.min(...kids.map((k) => k.x)) : 0
  const spanY = kids.length ? Math.max(...kids.map((k) => k.y + k.h)) - Math.min(...kids.map((k) => k.y)) : 0
  const dir = spanX >= spanY ? 'row' : 'column'
  const row = dir === 'row'
  const sorted = [...kids].sort((a, b) => (row ? a.x - b.x : a.y - b.y))
  const gaps = sorted.slice(1).map((k, i) => (row ? k.x - sorted[i].x - sorted[i].w : k.y - sorted[i].y - sorted[i].h)).filter((g) => g >= 0)
  const gap = gaps.length ? Math.round(gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] / 4) * 4 : 16
  const minX = kids.length ? Math.max(0, Math.min(...kids.map((k) => k.x))) : 16
  const minY = kids.length ? Math.max(0, Math.min(...kids.map((k) => k.y))) : 16
  const pad: Layout['pad'] = hug ? [0, 0, 0, 0] : [minY, minX, minY, minX]
  d = { ...d, nodes: { ...d.nodes, [id]: { ...d.nodes[id], children: sorted.map((k) => k.id) } } }
  d = updateNode(d, id, { layout: { dir, gap, pad, align: 'start', justify: 'start' }, ...(hug && { sizeW: 'hug', sizeH: 'hug' }) })
  return { doc: d, id }
}
