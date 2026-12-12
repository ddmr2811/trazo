import { expect, test } from 'vitest'
import { conceptos, enParalelo, ordenar, parecido, repetidos, validarConceptos, veredicto, type Concepto } from '../server/experimento.ts'
import { cajaAlfa, mascara } from '../server/recorte.ts'

const base = (o: Partial<Concepto> & { nombre: string }): Concepto => ({
  idea: 'Una radio de bolsillo que suena a barrio a las siete de la mañana',
  objeto: { que: 'una radio de bolsillo', prompt: 'a vintage pocket radio, studio shot on a flat background', capa: 'detras' },
  tipografia: { titular: 'Bricolage Grotesque', texto: 'Geist', porque: 'blanda y de oficio' },
  paleta: { fondo: '#f4f1ea', tinta: '#141414', acento: '#d9481b', fondoOscuro: '#101010', tintaOscuro: '#f2f2f2' },
  rompe: 'el titular se sale por el borde derecho',
  composicion: 'la palabra gigante detrás del objeto, que pisa la primera línea',
  ...o,
})
const A = base({ nombre: 'Radio de barrio' })
const B = base({ nombre: 'Viga de acero', idea: 'La estructura que aguanta la clínica: una viga con su ficha técnica', objeto: { que: 'una viga de acero con su ficha', prompt: 'a short steel i-beam, studio shot', capa: 'delante' }, tipografia: { titular: 'Funnel Display', texto: 'Instrument Sans', porque: 'industrial' }, paleta: { fondo: '#1b1d20', tinta: '#f3f1ec', acento: '#3fa7d6', fondoOscuro: '#0b0c0e', tintaOscuro: '#f3f1ec' }, composicion: 'ficha técnica a dos columnas con la viga cruzando en diagonal' })
const C = base({ nombre: 'Caja de setas', idea: 'Una caja de cartón con setas que crecen despacio', objeto: { que: 'una caja de cultivo de setas', prompt: 'a cardboard mushroom grow kit box', capa: 'delante' }, tipografia: { titular: 'Newsreader', texto: 'Literata', porque: 'editorial blanda' }, paleta: { fondo: '#e7d9f5', tinta: '#2a1238', acento: '#e0522b', fondoOscuro: '#1a0f22', tintaOscuro: '#efe6f7' }, composicion: 'portada de libro con el troquel de la caja abierto' })
const D = base({ nombre: 'Tocadiscos lento', idea: 'Girar a 33 vueltas: el ritmo de una sesión de fisioterapia', objeto: { que: 'un tocadiscos con su brazo', prompt: 'a turntable with tonearm, top view', capa: 'detras' }, tipografia: { titular: 'Schibsted Grotesk', texto: 'Host Grotesk', porque: 'técnica' }, paleta: { fondo: '#fafafa', tinta: '#111111', acento: '#7bd389', fondoOscuro: '#050505', tintaOscuro: '#fafafa' }, composicion: 'disco gigante cortado por el borde superior con la cifra encima' })

test('Esquema de conceptos: letras de Trazo, colores en #rrggbb y, si el encargo trae marca, la marca en la paleta', () => {
  expect(validarConceptos({ conceptos: [A, B] }, 'Clínica de ejemplo').ok).toHaveLength(2)
  const malos = validarConceptos({ conceptos: [{ ...A, tipografia: { ...A.tipografia, titular: 'Fraunces' } }, { ...B, paleta: { ...B.paleta, acento: 'rojo' } }, { ...C, objeto: { ...C.objeto, capa: 'encima' } }] }, 'x')
  expect(malos.ok).toEqual([])
  expect(malos.errores).toHaveLength(3)
  // Con marca (#6d28d9), solo vale el concepto que la usa.
  const conMarca = validarConceptos({ conceptos: [A, { ...B, paleta: { ...B.paleta, acento: '#6D28D9' } }] }, 'Su marca es violeta #6D28D9')
  expect(conMarca.ok.map((c) => c.nombre)).toEqual(['Viga de acero'])
})

test('Diversidad medida: dos conceptos casi iguales se marcan; cuatro distintos, no', () => {
  const casi = { ...A, nombre: 'Radio de calle', paleta: { ...A.paleta, acento: '#d14a20' } }
  expect(parecido(A, casi)).toBeGreaterThan(0.8)
  expect(parecido(A, B)).toBeLessThan(0.35)
  expect(repetidos([A, casi, B, C])).toEqual([1])
  expect(repetidos([A, B, C, D])).toEqual([])
})

test('Fase de concepto: los que se parecen o no valen se piden otra vez, sin repetir, hasta tener 4 distintos', async () => {
  const pedidos: string[] = []
  const respuestas = [
    { conceptos: [A, { ...A, nombre: 'Radio de calle' }, B, { ...C, tipografia: { ...C.tipografia, titular: 'Comic Sans' } }] },
    { conceptos: [C, D] },
  ]
  const r = await conceptos('Clínica Brisa, fisioterapia (ejemplo)', async (_s, u) => { pedidos.push(u); return JSON.stringify(respuestas[pedidos.length - 1]) })
  expect(r.conceptos.map((c) => c.nombre)).toEqual(['Radio de barrio', 'Viga de acero', 'Caja de setas', 'Tocadiscos lento'])
  expect(r.rondas).toBe(2)
  expect(pedidos[1]).toMatch(/Dame 2 conceptos/)
  expect(pedidos[1]).toContain('Radio de barrio')
  expect(repetidos(r.conceptos)).toEqual([])
})

test('Paralelo: como mucho N a la vez, en orden y sin que un fallo tumbe a los demás', async () => {
  let activos = 0, pico = 0
  const r = await enParalelo([1, 2, 3, 4], 2, async (x) => {
    activos++; pico = Math.max(pico, activos)
    await new Promise((ok) => setTimeout(ok, 20 * (5 - x)))
    activos--
    if (x === 3) throw new Error('falla la 3')
    return x * 10
  })
  expect(pico).toBe(2)
  expect(r).toEqual([{ ok: true, valor: 10 }, { ok: true, valor: 20 }, { ok: false, error: 'falla la 3' }, { ok: true, valor: 40 }])
})

test('Crítico: con fallos de contraste AA no vale aunque sorprenda: se corrige una vez y, si sigue, se descarta y va al final', () => {
  const sorprende = { sorpresa: 10, oficio: 9, porque: 'muy original' }
  expect(veredicto('a', sorprende, 2, false).estado).toBe('corregir')
  expect(veredicto('a', sorprende, 2, true).estado).toBe('descartada')
  expect(veredicto('b', { sorpresa: 6, oficio: 5, porque: '' }, 0, false).estado).toBe('corregir')
  const vs = ordenar([veredicto('a', sorprende, 1, true), veredicto('b', { sorpresa: 6, oficio: 8, porque: '' }, 0, false), veredicto('c', { sorpresa: 8, oficio: 7, porque: '' }, 0, false)])
  expect(vs.map((v) => [v.frame, v.estado])).toEqual([['c', 'vale'], ['b', 'vale'], ['a', 'descartada']])
})

test('Recorte local: el fondo liso conectado al borde se vuelve transparente; el objeto (y lo de su color por dentro) no', () => {
  const w = 60, h = 40
  const rgb = new Uint8Array(w * h * 3).fill(230)
  for (let y = 10; y < 30; y++) for (let x = 20; x < 40; x++) { const i = (y * w + x) * 3; rgb[i] = 120; rgb[i + 1] = 60; rgb[i + 2] = 30 }
  // Su sombra gris en el suelo, a la derecha: también es fondo.
  for (let y = 26; y < 32; y++) for (let x = 40; x < 52; x++) rgb.fill(190, (y * w + x) * 3, (y * w + x) * 3 + 3)
  // Un hueco del color del fondo dentro del objeto: no se toca.
  for (let y = 18; y < 22; y++) for (let x = 28; x < 32; x++) rgb.fill(230, (y * w + x) * 3, (y * w + x) * 3 + 3)
  const a = mascara(rgb, w, h)
  expect(a[0]).toBe(0)
  expect(a[5 * w + 50]).toBe(0)
  expect(a[15 * w + 25]).toBe(255)
  expect(a[20 * w + 30]).toBe(255)
  expect(a[28 * w + 45]).toBe(0)
  expect(cajaAlfa(a, w, h, 0)).toEqual({ x: 20, y: 10, w: 20, h: 20 })
})

test('Con varias webs en el lienzo, cada escritorio se exporta con su móvil (por nombre o el de su derecha), no con el primero', async () => {
  const { applyOp, emptyDoc, movilDe } = await import('../src/doc.ts')
  let d = { ...emptyDoc(), name: 'x' }
  const f = (id: string, x: number, w: number, name: string, mobile = false) => { d = applyOp(d, { op: 'create', id, type: 'frame', parent: null, props: { x, y: 0, w, h: 900, name, ...(mobile && { web: { mobile: true } }) } } as never) }
  f('a', 0, 1440, 'A · Radio'); f('a-m', 1600, 390, 'A · Radio · móvil', true)
  f('b', 2400, 1440, 'B · Viga'); f('b-m', 4000, 390, 'otro nombre', true)
  expect([movilDe(d, 'a'), movilDe(d, 'b'), movilDe(d, 'a-m')]).toEqual(['a-m', 'b-m', undefined])
})

test('El objeto recortado se abre en el navegador aunque pese más de 32 KB (WebP con sus tamaños bien escritos)', async () => {
  const { quitarFondo } = await import('../server/recorte.ts')
  const { chromium } = await import('playwright')
  // Un objeto con mucho detalle (ruido) sobre fondo liso: el WebP pasa de 32 KB.
  const w = 700, h = 700
  const px = Buffer.alloc(w * h * 3, 230)
  let s = 7
  for (let y = 120; y < 580; y++) for (let x = 120; x < 580; x++) { s = (s * 1103515245 + 12345) >>> 0; const i = (y * w + x) * 3; px[i] = s & 255; px[i + 1] = (s >> 8) & 255; px[i + 2] = (s >> 16) & 255 }
  const ppm = Buffer.concat([Buffer.from(`P6\n${w} ${h}\n255\n`), px])
  const r = await quitarFondo(ppm)
  expect(r.webp.length).toBeGreaterThan(32 * 1024)
  expect(r.webp.readUInt32LE(4) + 8).toBe(r.webp.length)
  const b = await chromium.launch()
  try {
    const p = await b.newPage()
    const ancho = await p.evaluate((u) => new Promise<number>((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(-1); i.src = u }), `data:image/webp;base64,${r.webp.toString('base64')}`)
    expect(ancho).toBeGreaterThan(400)
  } finally { await b.close() }
}, 60_000)
