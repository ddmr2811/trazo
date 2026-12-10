import { expect, test } from 'vitest'
import { boundsOf, parsePath, shapeToPath, transformSubs, writePath } from '../shared/path.ts'

test('un «d» con relativos, H/V, curvas cortas y arcos se lee entero y en absoluto', () => {
  const subs = parsePath('m10 10h20v10l-5 5s-5 5-10 0z M40 0a10 10 0 1 0 20 0')
  expect(subs).toHaveLength(2)
  expect(subs[0].closed).toBe(true)
  expect(subs[0].segs.map((g) => [Math.round(g.to.x), Math.round(g.to.y)])).toEqual([[30, 10], [30, 20], [25, 25], [15, 25], [10, 10]])
  const b = boundsOf([subs[1]])
  expect(b.x).toBeCloseTo(40, 0)
  expect(b.w).toBeCloseTo(20, 0)
  expect(b.h).toBeGreaterThan(9)
})

test('escribir lo leído da el mismo dibujo, y transformar mueve y escala todos los puntos', () => {
  const d = shapeToPath('rect', { x: 0, y: 0, width: 10, height: 10, rx: 2 })
  const subs = parsePath(d)
  const again = parsePath(writePath(subs))
  const [a, b] = [boundsOf(again), boundsOf(subs)]
  for (const k of ['x', 'y', 'w', 'h'] as const) expect(a[k]).toBeCloseTo(b[k], 1)
  const moved = boundsOf(transformSubs(subs, [2, 0, 0, 2, 100, 50]))
  expect([moved.x, moved.y, moved.w, moved.h].map(Math.round)).toEqual([100, 50, 20, 20])
})
