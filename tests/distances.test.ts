import { expect, test } from 'vitest'
import { defaults, emptyDoc, insertNode, updateNode } from '../src/doc.ts'
import { distances } from '../src/canvas/measure.ts'

const frame = insertNode(emptyDoc(), { ...defaults('frame', 'f'), x: -40, y: 80, w: 200, h: 120 })
const a = insertNode(frame, { ...defaults('rect', 'a'), parent: 'f', x: 0, y: 20, w: 50, h: 30 })
const doc = insertNode(a, { ...defaults('rect', 'b'), parent: 'f', x: 62.5, y: 40, w: 40, h: 25 })

test('el hueco es simétrico y está centrado en el tramo común', () => {
  const gap = [{ x: 10, y: 125, dx: 12.5, dy: 0 }]
  expect(distances(doc, 'a', 'b')).toEqual(gap)
  expect(distances(doc, 'b', 'a')).toEqual(gap)
  expect(distances(updateNode(doc, 'b', { x: 50 }), 'a', 'b')).toEqual([])
})

test('dos huecos en diagonal y ninguno por solapamiento', () => {
  expect(distances(updateNode(doc, 'b', { y: 60 }), 'a', 'b')).toEqual([
    { x: 10, y: 130, dx: 12.5, dy: 0 },
    { x: 22.5, y: 130, dx: 0, dy: 10 },
  ])
  expect(distances(updateNode(doc, 'b', { x: 45 }), 'a', 'b')).toEqual([])
})

test('márgenes en coordenadas del padre, incluido el borde coincidente', () => {
  expect(distances(doc, 'a', 'f').map(d => d.dx + d.dy)).toEqual([0, 150, 20, 70])
  expect(distances(updateNode(doc, 'a', { x: -1 }), 'a', 'f')).toEqual([])
})

test('una transformación en la capa o en un ancestro invalida las cotas', () => {
  expect(distances(updateNode(doc, 'f', { rotation: 30 }), 'a', 'b')).toEqual([])
  expect(distances(updateNode(doc, 'a', { rotation: 45 }), 'a', 'f')).toEqual([])
})
