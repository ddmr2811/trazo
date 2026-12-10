// El símbolo «hecho a mano»: el trazado que dibuja la IA se centra en su caja de 100 × 100 y se vuelve a trazar con un
// temblor suave y lento, como recortado con tijera o hecho con una mancha de tinta. Es un trazado nuevo (no un filtro),
// así que el lienzo, el PNG, el PDF, el HTML y el React lo ven igual, y se lee lo mismo a 180 que a 29 px.
import { boundsOf, parsePath, transformSubs, writePath, type Pt, type Sub } from '../shared/path.ts'

const cubic = (p0: Pt, c1: Pt, c2: Pt, p: Pt, t: number): Pt => {
  const u = 1 - t
  return { x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p.x, y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p.y }
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/** Puntos a lo largo de un subtrazado, uno cada `step` unidades más o menos. */
function sample(s: Sub, step: number): Pt[] {
  const pts: Pt[] = [s.start]
  let prev = s.start
  for (const g of s.segs) {
    const len = dist(prev, g.c1) + dist(g.c1, g.c2) + dist(g.c2, g.to)
    const n = Math.max(1, Math.round(len / step))
    for (let i = 1; i <= n; i++) pts.push(cubic(prev, g.c1, g.c2, g.to, i / n))
    prev = g.to
  }
  if (s.closed && pts.length > 2 && dist(pts[0], pts[pts.length - 1]) < step / 2) pts.pop()
  return pts
}

/** Generador repetible (el mismo símbolo sale igual cada vez). */
function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

/** Catmull-Rom cerrado a curvas cúbicas. */
function smooth(pts: Pt[], closed: boolean): Sub {
  const n = pts.length
  const at = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]
  const segs: Sub['segs'] = []
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
    segs.push({ c1: { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2: { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }, to: p2 })
  }
  return { start: pts[0], segs, closed }
}

/** Centra el trazado en 100 × 100 (con margen de 6) y lo retraza con temblor de mano. `amount` en unidades de la caja. */
export function handDrawn(d: string, seed = 7, amount = 0.9): string {
  let subs = parsePath(d).filter((s) => s.segs.length)
  if (!subs.length) return d
  const b = boundsOf(subs)
  const k = 88 / Math.max(b.w, b.h)
  subs = transformSubs(subs, [k, 0, 0, k, 6 + (88 - b.w * k) / 2 - b.x * k, 6 + (88 - b.h * k) / 2 - b.y * k])
  const r = rng(seed)
  const out = subs.map((s) => {
    const pts = sample(s, 2.2)
    if (pts.length < 4) return s
    // Dos ondas lentas y una muy fina, a lo largo del contorno, empujando hacia fuera o hacia dentro.
    const waves = [[r() * 6.28, 0.035 + r() * 0.02, 1], [r() * 6.28, 0.09 + r() * 0.04, 0.45], [r() * 6.28, 0.5 + r() * 0.3, 0.12]]
    let acc = 0
    const moved = pts.map((p, i) => {
      const a = pts[(i - 1 + pts.length) % pts.length], c = pts[(i + 1) % pts.length]
      if (i) acc += dist(pts[i - 1], p)
      const tx = c.x - a.x, ty = c.y - a.y, l = Math.hypot(tx, ty) || 1
      const off = amount * waves.reduce((sum, [ph, f, w]) => sum + w * Math.sin(ph + acc * f * 6.28), 0) / 1.57
      return { x: p.x + (-ty / l) * off, y: p.y + (tx / l) * off }
    })
    // Menos puntos para el «d» final (uno de cada dos): sigue siendo suave y pesa la mitad.
    return smooth(moved.filter((_, i) => i % 2 === 0), s.closed)
  })
  return writePath(out)
}
