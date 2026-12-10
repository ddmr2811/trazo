import { absBounds, type Doc } from '../doc.ts'
import type { Guide, Rect } from '../store.ts'

/** Cajas con las que se puede alinear: hermanos, el frame padre y los frames de nivel superior. */
export function snapTargets(doc: Doc, moving: string[]): Rect[] {
  const skip = new Set<string>()
  const mark = (id: string) => {
    skip.add(id)
    doc.nodes[id]?.children.forEach(mark)
  }
  moving.forEach(mark)
  const ids = new Set<string>(doc.root)
  for (const m of moving) {
    const p = doc.nodes[m]?.parent
    if (p) {
      ids.add(p)
      doc.nodes[p].children.forEach((c) => ids.add(c))
    }
  }
  return [...ids].filter((id) => !skip.has(id) && doc.nodes[id] && !doc.nodes[id].hidden).map((id) => absBounds(doc, id))
}

const xs = (r: Rect) => [r.x, r.x + r.w / 2, r.x + r.w]
const ys = (r: Rect) => [r.y, r.y + r.h / 2, r.y + r.h]

/** Ajusta una caja que se mueve. Devuelve el desplazamiento corrector y las guías. */
export function snapMove(box: Rect, targets: Rect[], threshold: number) {
  let bx = { d: Infinity, v: 0 }
  let by = { d: Infinity, v: 0 }
  for (const t of targets) {
    for (const a of xs(box)) for (const b of xs(t)) if (Math.abs(b - a) < Math.abs(bx.d) && Math.abs(b - a) <= threshold) bx = { d: b - a, v: b }
    for (const a of ys(box)) for (const b of ys(t)) if (Math.abs(b - a) < Math.abs(by.d) && Math.abs(b - a) <= threshold) by = { d: b - a, v: b }
  }
  const dx = Number.isFinite(bx.d) ? bx.d : 0
  const dy = Number.isFinite(by.d) ? by.d : 0
  const snapped = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h }
  return { dx, dy, guides: guidesFor(snapped, targets, Number.isFinite(bx.d), Number.isFinite(by.d)) }
}

/** Ajusta un borde suelto (redimensionar). */
export function snapEdge(v: number, axis: 'x' | 'y', targets: Rect[], threshold: number) {
  let best = { d: Infinity, v }
  for (const t of targets) for (const b of axis === 'x' ? xs(t) : ys(t)) if (Math.abs(b - v) < Math.abs(best.d) && Math.abs(b - v) <= threshold) best = { d: b - v, v: b }
  return best.v
}

export function guidesFor(box: Rect, targets: Rect[], doX = true, doY = true): Guide[] {
  const out: Guide[] = []
  const eps = 0.5
  for (const t of targets) {
    if (doX) for (const a of xs(box)) if (xs(t).some((b) => Math.abs(a - b) < eps))
      out.push({ axis: 'x', at: a, from: Math.min(box.y, t.y), to: Math.max(box.y + box.h, t.y + t.h) })
    if (doY) for (const a of ys(box)) if (ys(t).some((b) => Math.abs(a - b) < eps))
      out.push({ axis: 'y', at: a, from: Math.min(box.x, t.x), to: Math.max(box.x + box.w, t.x + t.w) })
  }
  return out
}
