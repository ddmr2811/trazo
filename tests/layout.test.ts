import { expect, test } from 'vitest'
import type { Op } from '../shared/ops.ts'
import { applyOp, emptyDoc, normalizeDoc, updateNode } from '../src/doc.ts'
import { relayout } from '../src/layout.ts'
import { apply } from '../server/headless.ts'

const build = (ops: Op[]) => ops.reduce(applyOp, emptyDoc())

test('auto layout en fila: hueco, márgenes, un hijo que rellena y alineación centrada', () => {
  const d = build([
    { op: 'create', id: 'bar', type: 'frame', props: { w: 600, h: 100, layout: { dir: 'row', gap: 16, pad: [10, 20, 10, 20], align: 'center', justify: 'start' } } },
    { op: 'create', id: 'a', type: 'rect', parent: 'bar', props: { w: 100, h: 40 } },
    { op: 'create', id: 'b', type: 'rect', parent: 'bar', props: { w: 50, h: 60, sizeW: 'fill' } },
    { op: 'create', id: 'c', type: 'rect', parent: 'bar', props: { w: 80, h: 20 } },
  ])
  expect(d.nodes.a).toMatchObject({ x: 20, y: 30, w: 100, h: 40 })
  // 600 - 40 de márgenes - 180 fijos - 32 de huecos = 348 para el que rellena
  expect(d.nodes.b).toMatchObject({ x: 136, y: 20, w: 348, h: 60 })
  expect(d.nodes.c).toMatchObject({ x: 500, y: 40, w: 80, h: 20 })
})

test('columna que se ajusta al contenido, con «space-between» en el padre y un hijo que estira', () => {
  const d = build([
    { op: 'create', id: 'card', type: 'frame', props: { w: 300, h: 10, sizeH: 'hug', layout: { dir: 'column', gap: 8, pad: [24, 24, 24, 24], align: 'stretch', justify: 'start' } } },
    { op: 'create', id: 't', type: 'rect', parent: 'card', props: { w: 10, h: 30 } },
    { op: 'create', id: 'u', type: 'rect', parent: 'card', props: { w: 10, h: 50 } },
  ])
  expect(d.nodes.card.h).toBe(24 + 30 + 8 + 50 + 24)
  expect(d.nodes.u).toMatchObject({ x: 24, y: 24 + 30 + 8, w: 252 })
  const nav = build([
    { op: 'create', id: 'nav', type: 'frame', props: { w: 1000, h: 80, layout: { dir: 'row', gap: 0, pad: [0, 0, 0, 0], align: 'start', justify: 'between' } } },
    { op: 'create', id: 'l', type: 'rect', parent: 'nav', props: { w: 100, h: 20 } },
    { op: 'create', id: 'm', type: 'rect', parent: 'nav', props: { w: 100, h: 20 } },
    { op: 'create', id: 'r', type: 'rect', parent: 'nav', props: { w: 100, h: 20 } },
  ])
  expect([nav.nodes.l.x, nav.nodes.m.x, nav.nodes.r.x]).toEqual([0, 450, 900])
})

test('un grupo se ajusta a lo que contiene sin mover nada en el lienzo; sin cambios, el documento es el mismo objeto', () => {
  let d = build([
    { op: 'create', id: 'g', type: 'frame', props: { x: 100, y: 100, w: 1, h: 1, fill: 'transparent', clip: false } },
    { op: 'create', id: 'a', type: 'rect', parent: 'g', props: { x: 20, y: 30, w: 50, h: 50 } },
    { op: 'create', id: 'b', type: 'rect', parent: 'g', props: { x: 120, y: 60, w: 40, h: 40 } },
  ])
  d = relayout(updateNode(d, 'g', { group: true }))
  expect(d.nodes.g).toMatchObject({ x: 120, y: 130, w: 140, h: 70 })
  expect(d.nodes.a).toMatchObject({ x: 0, y: 0 })
  expect(d.nodes.b).toMatchObject({ x: 100, y: 30 })
  expect(relayout(d)).toBe(d)
})

test('los documentos de la versión 1 se abren como versión 2 sin perder nada', () => {
  const v1 = { format: 'trazo', version: 1, name: 'Viejo', root: ['f'], nodes: { f: { id: 'f', type: 'frame', name: 'F', parent: null, children: [], x: 0, y: 0, w: 10, h: 10, extra: 'se conserva' } } }
  const d = normalizeDoc(v1 as never)
  expect(d.version).toBe(2)
  expect((d.nodes.f as unknown as { extra: string }).extra).toBe('se conserva')
})

const row = (wrap: boolean) => [
  { op: 'create', id: 'pie', type: 'frame', parent: null, props: { x: 0, y: 0, w: 390, h: 200, fill: '#000000' } },
  { op: 'create', id: 'enlaces', type: 'frame', parent: 'pie', props: { x: 20, y: 20, w: 350, h: 20, sizeH: 'hug', clip: true, layout: { dir: 'row', gap: 16, pad: [0, 0, 0, 0], align: 'center', justify: 'start', ...(wrap && { wrap: true }) } } },
  ...['GitHub', 'Mi Arch', 'Lo principal', 'Tracker de IA', 'Precios'].map((t, i) => ({ op: 'create', id: `e${i}`, type: 'text', parent: 'enlaces', props: { text: t, fontSize: 13, sizeW: 'hug', ...(i < 2 && { web: { link: 'https://ejemplo.es' } }) } })),
]

test('Una fila de enlaces con wrap pasa a la línea siguiente en vez de salirse (pie móvil)', async () => {
  const { doc } = await apply({ ...emptyDoc(), name: 'x' }, row(true))
  const kids = doc.nodes.enlaces.children.map((c) => doc.nodes[c])
  // Nada se sale de los 350 de la fila, y la fila crece hasta su última línea.
  expect(Math.max(...kids.map((k) => k.x + k.w))).toBeLessThanOrEqual(350)
  expect(new Set(kids.map((k) => k.y)).size).toBeGreaterThan(1)
  expect(doc.nodes.enlaces.h).toBeGreaterThanOrEqual(Math.max(...kids.map((k) => k.y + k.h)))
  // Sin wrap, la misma fila se sale (era el «Precios» cortado).
  const sin = (await apply({ ...emptyDoc(), name: 'x' }, row(false))).doc
  expect(Math.max(...sin.nodes.enlaces.children.map((c) => sin.nodes[c].x + sin.nodes[c].w))).toBeGreaterThan(350)
})

test('Un enlace de fuera deja sitio a su flecha ↗ (no se parte «Mi Arch» en «Mi»)', async () => {
  const one = (link: boolean) => apply({ ...emptyDoc(), name: 'x' }, [
    { op: 'create', id: 'f', type: 'frame', parent: null, props: { x: 0, y: 0, w: 390, h: 40, layout: { dir: 'row', gap: 16, pad: [0, 0, 0, 0], align: 'center', justify: 'start' } } },
    { op: 'create', id: 't', type: 'text', parent: 'f', props: { text: 'Mi Arch', fontSize: 13, sizeW: 'hug', ...(link && { web: { link: 'https://ejemplo.es' } }) } },
  ])
  const [con, sin] = [(await one(true)).doc.nodes.t.w, (await one(false)).doc.nodes.t.w]
  expect(con - sin).toBeGreaterThanOrEqual(Math.ceil(13 * 0.95))
})
