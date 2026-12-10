// Componentes del estilo «carta-restaurante» (docs/ESTILOS.md). La IA decide el reparto y el contenido;
// aquí se calcula la geometría: retícula, filas de plato con puntos medidos, numeración y listas de 17 como máximo.
import { z } from 'zod'
import type { Doc, DishData, TNode } from '../ops.ts'
import { measure, wrap, type FontSpec } from './measure.ts'
import type { Component, NodeSpec } from './index.ts'

export const PALETTE = { paper: '#FFF9E8', ink: '#302718', accent: '#783C2E', dots: '#867C67', soft: '#746B5B' }
export type Palette = typeof PALETTE

/** Ninguna lista pasa de aquí: si una sección tiene más, se parte en dos capítulos con el mismo título. */
export const MAX_ROWS = 17

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const paletteSchema = z.object({ paper: hex, ink: hex, accent: hex, dots: hex, soft: hex }).partial()
const price = z.number().min(0).max(100000).nullable()
const dishSchema = z.object({
  name: z.string().trim().min(1).max(120),
  price,
  price2: price.optional(),
  labels: z.tuple([z.string().max(30), z.string().max(30)]).optional(),
  sub: z.string().max(160).optional(),
})
const sectionSchema = z.object({ title: z.string().trim().min(1).max(60), items: z.array(dishSchema).min(1).max(120) })
const photo = z.string().max(4000).regex(/^(https:\/\/|data:image\/|foto:)/)
export const chapterSchema = z.object({
  sections: z.array(sectionSchema).min(1).max(5),
  photos: z.array(photo).max(3).default([]),
  photoFirst: z.boolean().default(false),
  palette: paletteSchema.optional(),
})
export type ChapterData = z.infer<typeof chapterSchema>
export const indexSchema = z.object({
  items: z.array(z.object({ label: z.string().trim().min(1).max(40), target: z.string().regex(/^[A-Za-z0-9_-]{1,48}$/) })).min(1).max(12),
  palette: paletteSchema.optional(),
})

const NAME: FontSpec = { size: 15, weight: 700, family: 'Geist', letterSpacing: 0.6 }
const PRICE: FontSpec = { size: 17, weight: 700, family: 'Geist' }
const SMALL: FontSpec = { size: 13, weight: 400, family: 'Geist' }
const LINK: FontSpec = { size: 14, weight: 400, family: 'Geist' }
const NAME_LH = 20
const PRICE_LH = 24
const SMALL_LH = 18
const GAP = 8
const MIN_DOTS = 24

const money = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
export const formatPrice = (p: number | null | undefined) => (p == null ? '—' : money.format(p).replace(/ /g, ' '))

/** Línea base aproximada de una línea de texto (proporción de Geist). */
const baseline = (top: number, lh: number, size: number) => top + lh / 2 + size * 0.35

/** Retícula: escritorio (2 columnas) o móvil (1), según el ancho de la página. */
export function grid(pageW: number) {
  const mobile = pageW < 768
  const w = mobile ? pageW : Math.min(pageW, 1268)
  const content = mobile ? Math.round(pageW * 0.89) : w - 128
  return {
    mobile,
    w,
    x: Math.round((pageW - w) / 2),
    padX: Math.round((w - content) / 2),
    content,
    col: mobile ? content : (content - 64) / 2,
    rowH: mobile ? 40 : 48,
    h2: mobile ? 28 : 32,
    h2Gap: mobile ? 16 : 24,
    sectionGap: mobile ? 32 : 40,
    top: mobile ? 16 : 24,
    bottom: mobile ? 40 : 64,
    between: 32,
  }
}

/**
 * Fila de plato: nombre (con su número) a la izquierda, precio anclado a la derecha y puntos que rellenan el hueco.
 * Si el nombre no cabe, pasa a la línea siguiente y los puntos siguen a la última línea; la fila crece.
 */
export function dishRow(id: string, parent: string, dish: DishData, w: number, mobile: boolean, pal: Palette, y: number): { nodes: NodeSpec[]; h: number } {
  const priceText = formatPrice(dish.price) + (dish.price2 !== undefined ? ` / ${formatPrice(dish.price2)}` : '')
  const pw = Math.ceil(measure(priceText, PRICE))
  const maxName = w - pw - GAP * 2 - MIN_DOTS
  const lines = wrap(`${dish.n}. ${dish.name}`, maxName, NAME)
  const nameW = Math.ceil(Math.max(...lines.map((l) => measure(l, NAME))))
  const lastW = Math.ceil(measure(lines[lines.length - 1], NAME))
  const padY = mobile ? 10 : 14
  const lastTop = padY + (lines.length - 1) * NAME_LH
  const base = baseline(lastTop, NAME_LH, NAME.size)
  const priceTop = Math.round(base - PRICE_LH / 2 - PRICE.size * 0.35)
  const subLines = dish.sub ? wrap(dish.sub, w - pw - GAP, SMALL) : []
  const subTop = padY + lines.length * NAME_LH
  const labelTop = priceTop + PRICE_LH
  const h = Math.max(mobile ? 40 : 48, subTop + subLines.length * SMALL_LH + padY, dish.labels ? labelTop + SMALL_LH + padY : 0)
  const dotsX = lastW + GAP
  const t = (k: string, props: Partial<Omit<TNode, 'parent'>>): NodeSpec => ({ id: `${id}-${k}`, type: 'text', parent: id, fontFamily: 'Geist', ...props })
  const nodes: NodeSpec[] = [
    { id, type: 'frame', parent, name: dish.name.slice(0, 80), x: 0, y, w, h, fill: 'transparent', clip: false, dish },
    t('n', { name: 'Plato', x: 0, y: padY, w: nameW + 4, h: lines.length * NAME_LH, text: lines.join('\n'), fontSize: NAME.size, fontWeight: NAME.weight, letterSpacing: NAME.letterSpacing, lineHeight: NAME_LH / NAME.size, fill: pal.ink }),
    { id: `${id}-d`, type: 'rect', parent: id, name: 'Puntos', x: dotsX, y: Math.round(base) - 2, w: Math.max(0, w - pw - GAP - dotsX), h: 2, fill: pal.dots, pattern: 'dots' },
    t('p', { name: 'Precio', x: w - pw - 4, y: priceTop, w: pw + 4, h: PRICE_LH, text: priceText, fontSize: PRICE.size, fontWeight: PRICE.weight, lineHeight: PRICE_LH / PRICE.size, align: 'right', fill: pal.accent }),
  ]
  if (subLines.length) nodes.push(t('s', { name: 'Subtítulo', x: 0, y: subTop, w: w - pw - GAP, h: subLines.length * SMALL_LH, text: subLines.join('\n'), fontSize: SMALL.size, lineHeight: SMALL_LH / SMALL.size, fill: pal.ink, opacity: 0.6 }))
  if (dish.labels) {
    const text = dish.labels.join(' / ')
    const lw = Math.ceil(measure(text, SMALL))
    nodes.push(t('l', { name: 'Raciones', x: w - lw - 4, y: labelTop, w: lw + 4, h: SMALL_LH, text, fontSize: SMALL.size, lineHeight: SMALL_LH / SMALL.size, align: 'right', fill: pal.soft }))
  }
  return { nodes, h }
}

/** Parte las secciones de más de 17 platos en capítulos seguidos con el mismo título. */
export function splitChapter(d: ChapterData): ChapterData[] {
  if (d.sections.every((s) => s.items.length <= MAX_ROWS)) return [d]
  const out: ChapterData['sections'][] = [[]]
  for (const s of d.sections) {
    if (s.items.length <= MAX_ROWS) {
      out[out.length - 1].push(s)
      continue
    }
    // Reparto equilibrado: 30 platos son 15 + 15, no 17 + 13.
    const parts = Math.ceil(s.items.length / MAX_ROWS)
    const size = Math.ceil(s.items.length / parts)
    for (let k = 0; k < parts; k++) {
      if (k > 0) out.push([])
      out[out.length - 1].push({ title: s.title, items: s.items.slice(k * size, (k + 1) * size) })
    }
  }
  // Las fotos se reparten entre las partes; una parte sin foto pone su lista en dos columnas.
  const per = Math.ceil(d.photos.length / out.length)
  return out.map((sections, k) => ({ ...d, sections, photos: d.photos.slice(k * per, (k + 1) * per) }))
}

/** Platos que ya hay en la página (para seguir la numeración). */
export function dishesIn(doc: Doc, root: string): string[] {
  const out: string[] = []
  const walk = (id: string) => {
    const n = doc.nodes[id]
    if (!n) return
    if (n.dish) out.push(id)
    else n.children.forEach(walk)
  }
  walk(root)
  return out
}

type Block = { kind: 'title'; text: string; h: number } | { kind: 'row'; dish: DishData; h: number }

function chapterNodes(id: string, parent: TNode, y: number, d: ChapterData, start: number, extraTop: number): { nodes: NodeSpec[]; h: number; count: number } {
  const g = grid(parent.w)
  const pal = { ...PALETTE, ...d.palette }
  const short = id.slice(0, 30)
  // Bloques de la lista: títulos de sección y filas, con su alto ya medido.
  let n = start
  const blocks: Block[] = []
  d.sections.forEach((s, k) => {
    blocks.push({ kind: 'title', text: s.title, h: (k ? g.sectionGap : 0) + Math.round(g.h2 * 1.25) + g.h2Gap })
    for (const it of s.items) {
      const dish: DishData = { n: n++, name: it.name, price: it.price, ...(it.price2 !== undefined && { price2: it.price2 }), ...(it.labels && { labels: it.labels }), ...(it.sub && { sub: it.sub }) }
      blocks.push({ kind: 'row', dish, h: dishRow('x', 'x', dish, g.col, g.mobile, pal, 0).h })
    }
  })
  const photos = d.photos
  // Columnas: con fotos, la lista va a la izquierda y las fotos a la derecha; sin fotos, la lista se reparte en dos.
  const cols: Block[][] = [blocks]
  if (!g.mobile && !photos.length) {
    const total = blocks.reduce((a, b) => a + b.h, 0)
    let acc = 0
    let cut = blocks.length
    for (let i = 0; i < blocks.length; i++) {
      if (acc >= total / 2 && blocks[i - 1]?.kind !== 'title') { cut = i; break }
      acc += blocks[i].h
    }
    if (cut < blocks.length) cols.splice(0, 1, blocks.slice(0, cut), blocks.slice(cut))
  }
  const top = g.top + extraTop
  const nodes: NodeSpec[] = [{ id, type: 'frame', parent: parent.id, name: d.sections.map((s) => s.title).join(' · ').slice(0, 80), x: g.x, y, w: g.w, h: 0, fill: pal.paper, clip: true }]
  const photoW = g.mobile ? g.content : g.col
  const photoH = Math.round(photoW * 1.25)
  // Debajo de la grande: con 2 fotos, una apaisada a todo el ancho; con 3, dos verticales a medio ancho.
  const smallW = photos.length === 2 ? photoW : Math.floor((photoW - 16) / 2)
  const smallH = photos.length === 2 ? Math.round(photoW * 0.625) : Math.round(smallW * 1.25)
  const photosH = !photos.length ? 0 : photoH + (photos.length > 1 ? 16 + smallH : 0)
  // En móvil, «foto primero» sube las fotos por encima de la lista.
  const photosTop = g.mobile ? (d.photoFirst ? top : 0) : top
  const listTop = g.mobile && d.photoFirst && photos.length ? top + photosH + 32 : top
  let listH = 0
  cols.forEach((col, c) => {
    const cid = `${short}-l${c + 1}`
    const colX = g.padX + c * (g.col + 64)
    const kids: NodeSpec[] = []
    let yy = 0
    col.forEach((b, i) => {
      if (b.kind === 'title') {
        const gapTop = i === 0 ? 0 : g.sectionGap
        kids.push({ id: `${cid}-t${i}`, type: 'text', parent: cid, name: b.text, x: 0, y: yy + gapTop, w: g.col, h: Math.round(g.h2 * 1.25), text: b.text, fontFamily: 'Newsreader', fontSize: g.h2, fontWeight: 700, lineHeight: 1.25, fill: pal.ink })
        yy += gapTop + Math.round(g.h2 * 1.25) + g.h2Gap
      } else {
        const r = dishRow(`${cid}-r${i}`, cid, b.dish, g.col, g.mobile, pal, yy)
        kids.push(...r.nodes)
        yy += r.h
      }
    })
    nodes.push({ id: cid, type: 'frame', parent: id, name: 'Lista', x: colX, y: listTop, w: g.col, h: yy, fill: 'transparent', clip: false }, ...kids)
    listH = Math.max(listH, yy)
  })
  if (photos.length) {
    const fid = `${short}-fotos`
    const fx = g.mobile ? g.padX : g.padX + g.col + 64
    const fy = g.mobile ? (d.photoFirst ? photosTop : listTop + listH + 32) : top
    nodes.push({ id: fid, type: 'frame', parent: id, name: 'Fotos', x: fx, y: fy, w: photoW, h: photosH, fill: 'transparent', clip: false })
    photos.forEach((src, k) => {
      const big = k === 0
      nodes.push({ id: `${fid}-${k + 1}`, type: 'image', parent: fid, name: `Foto ${k + 1}`, src, radius: 2,
        x: big ? 0 : (k - 1) * (smallW + 16), y: big ? 0 : photoH + 16, w: big ? photoW : smallW, h: big ? photoH : smallH })
    })
  }
  const body = g.mobile ? listH + (photos.length ? photosH + 32 : 0) : Math.max(listH, photosH)
  const h = top + body + g.bottom
  nodes[0].h = h
  return { nodes, h, count: n - start }
}

const isChapter = (n?: TNode) => n?.component === 'carta-capitulo'

export const chapter: Component = {
  label: 'Capítulo',
  schema: chapterSchema,
  build({ doc, id, parent, y, data, start }) {
    const d = chapterSchema.parse(data)
    const prev = doc.nodes[parent.children[parent.children.length - 1]]
    let n = start ?? dishesIn(doc, parent.id).length + 1
    let yy = y
    const out: NodeSpec[] = []
    splitChapter(d).forEach((part, k) => {
      const cid = k ? `${id.slice(0, 44)}-${k + 1}` : id
      const r = chapterNodes(cid, parent, yy, part, n, isChapter(prev) || k ? grid(parent.w).between : 0)
      r.nodes[0].component = 'carta-capitulo'
      r.nodes[0].data = part
      if (k) r.nodes[0].name = `${part.sections[0].title} (sigue)`.slice(0, 80)
      out.push(...r.nodes)
      yy += r.h
      n += r.count
    })
    return out
  },
  after: renumber,
}

/** Numeración correlativa por toda la carta: rehace los capítulos cuya numeración ya no cuadra. */
export function renumber(doc: Doc, page: string, rebuild: (doc: Doc, id: string, start: number) => Doc): Doc {
  let n = 1
  const chapters: string[] = []
  const walk = (id: string) => {
    const x = doc.nodes[id]
    if (!x) return
    if (isChapter(x)) chapters.push(id)
    else x.children.forEach(walk)
  }
  walk(page)
  for (const c of chapters) {
    const rows = dishesIn(doc, c)
    if (rows.length && doc.nodes[rows[0]].dish!.n !== n) doc = rebuild(doc, c, n)
    n += rows.length
  }
  return doc
}

export const index: Component = {
  label: 'Índice',
  schema: indexSchema,
  build({ id, parent, y, data }) {
    const d = indexSchema.parse(data)
    const g = grid(parent.w)
    const pal = { ...PALETTE, ...d.palette }
    const widths = d.items.map((it) => Math.ceil(measure(it.label, LINK)))
    const sum = widths.reduce((a, b) => a + b, 0)
    // El hueco se estrecha antes de pasar a desplazamiento horizontal (en el móvil siempre se desplaza).
    const room = g.w - g.padX * 2
    const gap = g.mobile ? 24 : ([32, 24, 16].find((x) => sum + x * (d.items.length - 1) <= room) ?? 16)
    const total = sum + gap * (d.items.length - 1)
    const fits = total <= room
    let x = fits && !g.mobile ? Math.round((g.w - total) / 2) : g.padX
    const nodes: NodeSpec[] = [
      { id, type: 'frame', parent: parent.id, name: 'Índice', x: g.x, y, w: g.w, h: 56, fill: pal.paper, clip: true, component: 'carta-indice', data: d, web: { sticky: true, ...(!fits && { scrollX: true }) } },
      { id: `${id.slice(0, 40)}-linea`, type: 'rect', parent: id, name: 'Filete', x: 0, y: 55, w: g.w, h: 1, fill: pal.soft, opacity: 0.25 },
    ]
    d.items.forEach((it, k) => {
      // 44 px de alto para que se pueda tocar en el móvil.
      nodes.push({ id: `${id.slice(0, 40)}-${k + 1}`, type: 'text', parent: id, name: it.label, x, y: 6, w: widths[k] + 2, h: 44, text: it.label, fontFamily: 'Geist', fontSize: LINK.size, lineHeight: 44 / LINK.size, fill: pal.soft, web: { link: `#${it.target}` } })
      x += widths[k] + gap
    })
    return nodes
  },
}
