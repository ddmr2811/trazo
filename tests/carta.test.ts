import { expect, test } from 'vitest'
import { docSchema, type Op } from '../shared/ops.ts'
import { dishRow, dishesIn, PALETTE } from '../shared/components/carta.ts'
import { measure } from '../shared/components/measure.ts'
import { applyOp, emptyDoc, normalizeDoc, type Doc } from '../src/doc.ts'

const dishes = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ name: `Plato ${from + i + 1}`, price: 5 + (i % 7) }))
const page = (w = 1440): Op => ({ op: 'create', id: 'pagina', type: 'frame', props: { w, h: 900, fill: '#271d10' } })
const chapter = (id: string, sections: { title: string; items: { name: string; price: number | null }[] }[], photos = ['https://x.test/a.jpg']): Op =>
  ({ op: 'component', component: 'carta-capitulo', id, parent: 'pagina', data: { sections, photos } })
const chapters = (d: Doc) => d.nodes.pagina.children.filter((c) => d.nodes[c].component === 'carta-capitulo')

test('una carta de 140 platos: listas de 17 como máximo, numeración correlativa y capítulos apilados sin solaparse', () => {
  // 9 capítulos de 12 platos y uno con una sección de 32, que se parte en dos con el mismo título.
  const ops: Op[] = [page(), { op: 'component', component: 'carta-indice', id: 'indice', parent: 'pagina', data: { items: [{ label: 'Para compartir', target: 'cap-1' }] } }]
  for (let i = 1; i <= 9; i++) ops.push(chapter(`cap-${i}`, [{ title: `Sección ${i}`, items: dishes(12, (i - 1) * 12) }]))
  ops.push(chapter('cap-10', [{ title: 'Vinos', items: dishes(32, 108) }], []))
  const d = ops.reduce(applyOp, emptyDoc())

  const caps = chapters(d)
  expect(caps).toHaveLength(11)
  expect(d.nodes['cap-10-2'].name).toBe('Vinos (sigue)')
  for (const c of caps) for (const s of (d.nodes[c].data as { sections: { items: unknown[] }[] }).sections) expect(s.items.length).toBeLessThanOrEqual(17)
  const ns = dishesIn(d, 'pagina').map((id) => d.nodes[id].dish!.n)
  expect(ns).toEqual(Array.from({ length: 140 }, (_, i) => i + 1))
  for (let i = 1; i < caps.length; i++) expect(d.nodes[caps[i]].y).toBe(d.nodes[caps[i - 1]].y + d.nodes[caps[i - 1]].h)
  expect(d.nodes.pagina.h).toBe(d.nodes[caps[10]].y + d.nodes[caps[10]].h)
  expect(docSchema.safeParse(normalizeDoc(d)).success).toBe(true)
})

test('al cambiar un capítulo del medio, los de debajo se desplazan y la numeración sigue sin huecos', () => {
  let d = [page(), chapter('a', [{ title: 'A', items: dishes(5) }]), chapter('b', [{ title: 'B', items: dishes(5) }]), chapter('c', [{ title: 'C', items: dishes(5) }])].reduce(applyOp, emptyDoc())
  d = applyOp(d, chapter('b', [{ title: 'B', items: dishes(14) }]))
  expect(dishesIn(d, 'pagina').map((id) => d.nodes[id].dish!.n)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1))
  expect(d.nodes.c.y).toBe(d.nodes.b.y + d.nodes.b.h)
  expect(chapters(d)).toEqual(['a', 'b', 'c'])
  d = applyOp(d, { op: 'delete', id: 'a' })
  expect(dishesIn(d, 'pagina').map((id) => d.nodes[id].dish!.n)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1))
})

test('el precio queda pegado a la derecha y los puntos entre nombre y precio, con nombres de 8 y de 60 caracteres, en escritorio y a 390', () => {
  const NAME = { size: 15, weight: 700, family: 'Geist', letterSpacing: 0.6 }
  const names = ['Croqueta', 'Chuletón de vaca rubia gallega madurado cuarenta días al past']
  for (const [w, mobile] of [[538, false], [346, true]] as const) {
    for (const name of names) {
      const { nodes, h } = dishRow('r', 'l', { n: 140, name, price: 34.5, price2: 64 }, w, mobile, PALETTE, 0)
      const [, txt, dots, price] = nodes
      const last = txt.text!.split('\n').at(-1)!
      expect(txt.text!.replaceAll('\n', ' ')).toBe(`140. ${name}`)
      expect(price.x! + price.w!).toBe(w) // anclado al borde derecho
      expect(dots.x!).toBeGreaterThan(measure(last, NAME)) // los puntos empiezan después del nombre
      expect(dots.x! + dots.w!).toBeLessThan(w - (price.w! - 4)) // y acaban antes del precio
      expect(dots.w!).toBeGreaterThanOrEqual(24)
      for (const l of txt.text!.split('\n')) expect(measure(l, NAME)).toBeLessThanOrEqual(w - (price.w! - 4) - 40) // ninguna línea llega al precio
      expect(txt.y! + txt.h!).toBeLessThanOrEqual(h)
    }
  }
})
