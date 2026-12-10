// Auto layout (como flex) y grupos, calculados sobre el documento: devuelve otro documento con x, y, w, h
// ya puestos. Así pintar, exportar, ajustar y animar siguen trabajando con posiciones absolutas.
// Es idempotente y, si no cambia nada, devuelve el mismo objeto (el historial compara por identidad).
import type { Doc, TNode } from '../shared/ops.ts'
import { measure, wrap } from '../shared/components/measure.ts'

type Box = { x: number; y: number; w: number; h: number }

const isAuto = (n: TNode) => (n.type === 'frame' && (n.layout || n.group)) || n.sizeW === 'hug' || n.sizeH === 'hug'
// (los textos dentro de un auto layout cuentan por su padre, que ya es «auto»)

/** ¿Hay algo que calcular? (para no recorrer documentos que no usan auto layout). */
function needsLayout(doc: Doc) {
  for (const id in doc.nodes) if (isAuto(doc.nodes[id])) return true
  return false
}

const font = (n: TNode) => ({ size: n.fontSize, weight: n.fontWeight, family: n.fontFamily, letterSpacing: n.letterSpacing })

/** Tamaño de un texto que se ajusta al contenido. Con ancho fijo, solo crece el alto (las líneas se parten). */
function textSize(n: TNode, w: number): { w: number; h: number } {
  const lines = n.text.split('\n')
  const lh = n.fontSize * n.lineHeight
  if (n.sizeW === 'hug') {
    // Un enlace de fuera lleva la flecha ↗ pegada a su última palabra en la web (0,95 em): cabe en su caja.
    const arrow = n.web?.link?.startsWith('https://') ? Math.ceil(n.fontSize * 0.95) : 0
    const width = Math.ceil(Math.max(1, ...lines.map((l) => measure(l, font(n))))) + 1 + arrow
    return { w: width, h: Math.ceil(lines.length * lh) }
  }
  const count = lines.reduce((a, l) => a + wrap(l, Math.max(1, w), font(n)).length, 0)
  return { w, h: Math.ceil(count * lh) }
}

/** Reparte anchos en líneas de como mucho `max` (con su hueco); devuelve los índices de cada línea. */
function wrapLines(ws: number[], max: number, gap: number): number[][] {
  const lines: number[][] = [[]]
  let x = 0
  ws.forEach((w, i) => {
    const cur = lines[lines.length - 1]
    if (cur.length && x + gap + w > max) { lines.push([i]); x = w } else { x += (cur.length ? gap : 0) + w; cur.push(i) }
  })
  return lines.filter((l) => l.length)
}

export function relayout(doc: Doc): Doc {
  if (!needsLayout(doc)) return doc
  const nodes = { ...doc.nodes }
  let changed = false
  const set = (id: string, b: Partial<Box>) => {
    const n = nodes[id]
    const next = { ...n }
    let diff = false
    for (const k of ['x', 'y', 'w', 'h'] as const) {
      const v = b[k]
      if (v !== undefined && Math.abs(v - n[k]) > 0.01) {
        next[k] = Math.round(v * 100) / 100
        diff = true
      }
    }
    if (diff) {
      nodes[id] = next
      changed = true
    }
  }
  const kids = (n: TNode) => n.children.filter((c) => nodes[c] && !nodes[c].hidden)

  /** Un texto dentro de un auto layout ajusta su alto salvo que se diga lo contrario (como en Figma). */
  const autoH = (n: TNode) => n.sizeH === 'hug' || (n.sizeH === undefined && !!n.parent && !!nodes[n.parent]?.layout)
  /** Tamaño propio (sin contar «fill», que lo decide el padre). */
  const intrinsic = (id: string): { w: number; h: number } => {
    const n = nodes[id]
    let w = n.w
    let h = n.h
    if (n.type === 'text' && (n.sizeW === 'hug' || autoH(n))) ({ w, h } = textSize({ ...n, sizeH: autoH(n) ? 'hug' : n.sizeH }, n.w))
    else if (n.type === 'frame' && n.layout) {
      const L = n.layout
      const sizes = kids(n).map(intrinsic)
      const row = L.dir === 'row'
      const main = sizes.reduce((a, s) => a + (row ? s.w : s.h), 0) + L.gap * Math.max(0, sizes.length - 1)
      const cross = Math.max(0, ...sizes.map((s) => (row ? s.h : s.w)))
      const [pt, pr, pb, pl] = L.pad
      if (n.sizeW === 'hug') w = (row ? main : cross) + pl + pr
      if (n.sizeH === 'hug') h = (row ? cross : main) + pt + pb
      // Fila con salto de línea y ancho dado: su alto es el de sus líneas.
      if (row && L.wrap && n.sizeW !== 'hug' && n.sizeH === 'hug') h = wrapLines(sizes.map((s) => s.w), n.w - pl - pr, L.gap).reduce((a, ln, i) => a + Math.max(...ln.map((k) => sizes[k].h)) + (i ? L.gap : 0), 0) + pt + pb
    }
    return { w, h }
  }

  const place = (id: string) => {
    const n = nodes[id]
    if (n.type !== 'frame') {
      if (n.type === 'text' && autoH(n) && n.sizeW !== 'hug') set(id, { h: textSize(n, n.w).h })
      return
    }
    const list = kids(n)
    if (n.layout) {
      const L = n.layout
      const row = L.dir === 'row'
      const own = intrinsic(id)
      set(id, { w: n.sizeW === 'hug' ? own.w : undefined, h: n.sizeH === 'hug' ? own.h : undefined })
      const F = nodes[id]
      const [pt, pr, pb, pl] = L.pad
      const innerMain = (row ? F.w - pl - pr : F.h - pt - pb)
      const innerCross = (row ? F.h - pt - pb : F.w - pl - pr)
      const mainFill = (c: TNode) => (row ? c.sizeW : c.sizeH) === 'fill'
      const crossFill = (c: TNode) => (row ? c.sizeH : c.sizeW) === 'fill' || L.align === 'stretch'
      const sizes = list.map(intrinsic)
      if (row && L.wrap) {
        // Fila con salto: cada línea con lo que quepa, colocada según justify; las líneas, una debajo de otra.
        let y = pt
        for (const ln of wrapLines(sizes.map((s) => s.w), innerMain, L.gap)) {
          const lineH = Math.max(...ln.map((k) => sizes[k].h))
          const used = ln.reduce((a, k) => a + sizes[k].w, 0) + L.gap * (ln.length - 1)
          let x = pl + (L.justify === 'center' ? (innerMain - used) / 2 : L.justify === 'end' ? innerMain - used : 0)
          for (const k of ln) {
            const off = L.align === 'center' ? (lineH - sizes[k].h) / 2 : L.align === 'end' ? lineH - sizes[k].h : 0
            set(list[k], { x, y: y + off, w: sizes[k].w, h: sizes[k].h })
            x += sizes[k].w + L.gap
          }
          y += lineH + L.gap
        }
        list.forEach(place)
        return
      }
      const fixedMain = list.reduce((a, c, i) => a + (mainFill(nodes[c]) ? 0 : row ? sizes[i].w : sizes[i].h), 0)
      const fills = list.filter((c) => mainFill(nodes[c])).length
      const gaps = L.gap * Math.max(0, list.length - 1)
      const free = Math.max(0, innerMain - fixedMain - gaps)
      const each = fills ? free / fills : 0
      const mains = list.map((c, i) => (mainFill(nodes[c]) ? each : row ? sizes[i].w : sizes[i].h))
      const used = mains.reduce((a, m) => a + m, 0) + gaps
      const spare = Math.max(0, innerMain - used)
      let pos = L.justify === 'center' ? spare / 2 : L.justify === 'end' ? spare : 0
      const step = L.justify === 'between' && list.length > 1 ? L.gap + spare / (list.length - 1) : L.gap
      list.forEach((c, i) => {
        const cn = nodes[c]
        const m = mains[i]
        const cs = crossFill(cn) ? innerCross : row ? sizes[i].h : sizes[i].w
        const off = crossFill(cn) || L.align === 'start' ? 0 : L.align === 'center' ? (innerCross - cs) / 2 : innerCross - cs
        if (row) set(c, { x: pl + pos, y: pt + off, w: m, h: cs })
        else set(c, { x: pl + off, y: pt + pos, w: cs, h: m })
        pos += m + step
      })
    }
    list.forEach(place)
    if (n.group && list.length) {
      // Grupo: su caja es la de lo que contiene; se mueve él y los hijos quedan donde estaban.
      const bs = list.map((c) => nodes[c])
      const x1 = Math.min(...bs.map((b) => b.x)), y1 = Math.min(...bs.map((b) => b.y))
      const x2 = Math.max(...bs.map((b) => b.x + b.w)), y2 = Math.max(...bs.map((b) => b.y + b.h))
      if (Math.abs(x1) > 0.01 || Math.abs(y1) > 0.01) list.forEach((c) => set(c, { x: nodes[c].x - x1, y: nodes[c].y - y1 }))
      const G = nodes[id]
      set(id, { x: G.x + x1, y: G.y + y1, w: x2 - x1, h: y2 - y1 })
    }
  }

  // Primero lo de dentro de los grupos (un grupo depende de sus hijos), y siempre desde arriba.
  for (const id of doc.root) place(id)
  // Un grupo dentro de un auto layout cambia de tamaño después: una segunda pasada lo asienta.
  if (changed) for (const id of doc.root) place(id)
  return changed ? { ...doc, nodes } : doc
}
