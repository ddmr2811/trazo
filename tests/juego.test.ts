import { expect, test } from 'vitest'
import { cajaObjeto, horizonte, igualar, mediana, OBJETIVO, ventana } from '../server/juego.ts'

const W = 200, H = 100
/** Fondo casi negro con un objeto claro (rectángulo) y, si se pide, una mesa: la mitad de abajo algo más clara. */
function foto(fondo: number, opts: { mesa?: boolean; objeto?: [number, number, number, number] } = {}) {
  const g = new Uint8Array(W * H).fill(fondo)
  if (opts.mesa) for (let y = H / 2; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = fondo + 30
  const [x0, y0, x1, y1] = opts.objeto ?? [120, 30, 170, 80]
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g[y * W + x] = 200
  return g
}
const luz = (rgb: Uint8Array) => { const g = new Uint8Array(rgb.length / 3); for (let i = 0; i < g.length; i++) g[i] = Math.round(0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2]); return g }

test('Igualar lleva fotos de luz muy distinta a la misma mediana de luz final (la del juego)', () => {
  const finales = [10, 40, 90].map((f, i) => mediana(luz(igualar(foto(f), i + 1))))
  for (const m of finales) expect(Math.abs(m - OBJETIVO)).toBeLessThan(0.012)
})

test('Horizonte: una mesa a lo ancho se detecta; un objeto suelto sobre fondo liso, no', () => {
  expect(horizonte(foto(12, { mesa: true }), W, H)).toBe(true)
  expect(horizonte(foto(12), W, H)).toBe(false)
})

test('La ventana 2:1 enseña el objeto entero: crece si el objeto es más alto que media imagen', () => {
  // Una botella: ocupa del 10 % al 90 % del alto.
  const alta = ventana(cajaObjeto(foto(12, { objeto: [130, 10, 150, 90] }), W, H))
  expect(alta.y).toBeLessThanOrEqual(0.1)
  expect(alta.y + alta.alto).toBeGreaterThanOrEqual(0.9)
  // Un objeto bajo: media imagen, centrada en él y sin salirse.
  const baja = ventana(cajaObjeto(foto(12, { objeto: [120, 70, 170, 95] }), W, H))
  expect(baja.alto).toBe(0.5)
  expect(baja.y).toBeLessThanOrEqual(0.7)
  expect(baja.y + baja.alto).toBeLessThanOrEqual(1)
  expect(baja.y + baja.alto).toBeGreaterThanOrEqual(0.95)
})
