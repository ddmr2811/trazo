// Los rechazos de Dani al enseñar trabajos (guía MOLDE-TRABAJOS, apartado 4) como comprobaciones sobre la web pintada.
// Cada regla: una página mala que la incumple a propósito y una buena que no; con TRAZO_MOLDE_DIR (la carpeta de las
// propuestas reales v8, v11 y v12), también esas: v8 y v11 fallan y la v12, la elegida, pasa a 2560, 1440 y 390.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { medirHtml } from '../server/molde.ts'

const ANCHOS = [2560, 1440, 390]
const NOMBRES = ['Taller Norte', 'Clínica Brisa', 'Café Lumbre', 'Hostal Faro', 'Librería Cauce']

/** Un SVG como imagen (data URL). */
const svg = (body: string, w = 1200, h = 600) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`).toString('base64')}`
/** Una foto de estudio del juego: fondo casi negro y un objeto gris suave (mismo tono en todas). */
const objeto = (i: number) => svg(`<defs><radialGradient id="g" cx="0.35" cy="0.3" r="0.9"><stop offset="0" stop-color="#2a2b2d"/><stop offset="1" stop-color="#08090b"/></radialGradient></defs><rect width="1200" height="600" fill="url(#g)"/><ellipse cx="${800 + i * 10}" cy="320" rx="${150 + i * 8}" ry="${110 - i * 6}" fill="#3a3b3d"/>`)
/** Una captura de web inventada: barra, bloques y líneas de texto alineadas. */
const captura = (fondo: string) => svg(`<rect width="1200" height="600" fill="${fondo}"/><rect width="1200" height="64" fill="#1d2433"/>${[0, 1, 2, 3, 4, 5, 6].map((k) => `<rect x="80" y="${120 + k * 56}" width="${700 - k * 40}" height="18" fill="#5b6475"/>`).join('')}<rect x="840" y="120" width="280" height="380" fill="#e1e6ef"/>`)

const pagina = (lista: string, css = '') => `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#050607;color:#f2f2f2;font:16px/1.5 system-ui}
a{color:inherit}
main{max-width:2080px;margin:0 auto;padding:40px}
h1{font-size:44px}
.lista{display:grid;grid-template-columns:repeat(2,1fr);gap:24px}
.trabajo{position:relative}
.trabajo img,.marcador{display:block;width:100%;aspect-ratio:2/1;object-fit:cover;background:#0b0c0e}
.placa{position:absolute;left:0;bottom:64px;margin:0;padding:10px 18px;background:#050607;font-size:28px}
.datos{display:flex;gap:24px;justify-content:space-between;margin-top:12px}
.datos b{color:#2f8cff}
.boton{background:#f2f2f2;color:#050607;padding:8px 14px;border-radius:4px}
@media (max-width:760px){.lista{grid-template-columns:1fr}.datos{flex-wrap:wrap}}
${css}</style></head><body><header><nav><a href="/">Estudio</a></nav></header><main><h1>Trabajos</h1><section class="lista">${lista}</section></main><footer><p>Pie</p></footer></body></html>`
const trabajo = (i: number, imagen: string, extra = '') => `<article class="trabajo"${extra}>${imagen}<h2 class="placa">${NOMBRES[i]}</h2><div class="datos"><span>Web y reservas</span><span>Cliente</span><span><b>${12 + i}</b> reservas a la semana</span><a class="boton" href="/casos/${i}/">Ver el caso</a></div></article>`
const lista = (f: (i: number) => string) => NOMBRES.map((_, i) => f(i)).join('')

const fallosDe = async (html: string) => (await medirHtml({ html }, ANCHOS)).map((r) => ({ ancho: r.ancho, items: r.medida.items.length, reglas: r.fallos.map((f) => f.rule) }))
const reglas = async (html: string) => new Set((await fallosDe(html)).flatMap((r) => r.reglas))

test('Una lista con el molde (misma caja, un objeto por trabajo, un acento) pasa a 2560, 1440 y 390', async () => {
  for (const html of [pagina(lista((i) => trabajo(i, `<img src="${objeto(i)}" alt="">`))), pagina(lista((i) => trabajo(i, '<div class="marcador"></div>')))]) {
    const r = await fallosDe(html)
    expect(r.map((x) => x.items)).toEqual([5, 5, 5])
    expect(r.flatMap((x) => x.reglas)).toEqual([])
  }
}, 60_000)

test('Captura de web en la lista: por los píxeles, aunque la imagen no diga lo que es', async () => {
  expect(await reglas(pagina(lista((i) => trabajo(i, `<img src="${captura('#0b0c0e')}" alt="">`))))).toContain('molde-captura')
}, 60_000)

test('Más de un acento: un color por proyecto', async () => {
  const colores = ['#2f8cff', '#21b07a', '#e0663a', '#9b5cf6', '#2f8cff']
  expect(await reglas(pagina(lista((i) => trabajo(i, '<div class="marcador"></div>', ` style="--a:${colores[i]}"`)), '.datos b{color:var(--a)}'))).toContain('molde-acentos')
}, 60_000)

test('Filas iguales de solo texto y cifra (tabla) y franja vacía a 2560', async () => {
  const fila = (i: number) => `<article class="fila"><div><h2>${NOMBRES[i]}</h2><p>Web y reservas.</p></div><p class="cifra">${12 + i}</p><a class="boton" href="/casos/${i}/">Ver el caso</a></article>`
  const r = await fallosDe(pagina(NOMBRES.map((_, i) => fila(i)).join(''), '.lista{display:block}.fila{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #333;padding:24px 0}.fila h2{margin:0}.cifra{font-size:72px;color:#2f8cff;margin:0}@media (max-width:760px){.fila{display:block}}'))
  expect(r.every((x) => x.reglas.includes('molde-tabla'))).toBe(true)
  expect(r.find((x) => x.ancho === 2560)!.reglas).toContain('molde-franja')
}, 60_000)

test('Filas de tres tarjetas en la lista', async () => {
  expect(await reglas(pagina(lista((i) => trabajo(i, '<div class="marcador"></div>')), '.lista{grid-template-columns:repeat(3,1fr)}'))).toContain('molde-tres')
}, 60_000)

test('Tarjetas dentro de tarjetas', async () => {
  const anidada = (i: number) => trabajo(i, '<div class="marcador"></div>').replace('<div class="datos">', '<div class="datos caja">')
  expect(await reglas(pagina(lista(anidada), '.trabajo{background:#111317;border-radius:12px;padding:16px}.caja{background:#1c1f25;border-radius:8px;padding:16px}'))).toContain('molde-anidadas')
}, 60_000)

test('El juego de imágenes con luz distinta no parece de la misma sesión', async () => {
  const fondos = ['#08090b', '#08090b', '#d8d4cc', '#08090b', '#5a5d63']
  const foto = (i: number) => svg(`<rect width="1200" height="600" fill="${fondos[i]}"/><ellipse cx="800" cy="320" rx="150" ry="110" fill="#3a3b3d"/>`)
  expect(await reglas(pagina(lista((i) => trabajo(i, `<img src="${foto(i)}" alt="">`))))).toContain('molde-juego')
}, 60_000)

const DIR = process.env.TRAZO_MOLDE_DIR ?? ''
describe.skipIf(!DIR || !existsSync(join(DIR, 'trabajos-v12-objetos.html')))('propuestas reales de /trabajos/ (TRAZO_MOLDE_DIR)', () => {
  const de = async (f: string) => (await medirHtml({ url: `file://${join(DIR, f)}` }, ANCHOS)).map((r) => ({ ancho: r.ancho, items: r.medida.items.length, reglas: r.fallos.map((x) => x.rule) }))
  test('v8, la rejilla de capturas: captura, acentos, filas de tres y juego desigual', async () => {
    const r = await de('trabajos-v8-rejilla.html')
    for (const x of r) expect(x.reglas).toEqual(expect.arrayContaining(['molde-captura', 'molde-acentos', 'molde-juego']))
    expect(r.find((x) => x.ancho === 1440)!.reglas).toContain('molde-tres')
  }, 120_000)
  test('v11, cifra gigante por fila: tabla en los tres anchos y franja vacía a 2560', async () => {
    const r = await de('trabajos-v11-tramos.html')
    for (const x of r) expect(x.reglas).toContain('molde-tabla')
    expect(r.find((x) => x.ancho === 2560)!.reglas).toContain('molde-franja')
  }, 120_000)
  test('v12, la elegida: pasa todo a 2560, 1440 y 390', async () => {
    const r = await de('trabajos-v12-objetos.html')
    expect(r.map((x) => x.items)).toEqual([5, 5, 5])
    expect(r.flatMap((x) => x.reglas)).toEqual([])
  }, 120_000)
})

test('El molde manda cuando el encargo enseña trabajos, no cuando dice que no los haya', async () => {
  const { ensenaTrabajos } = await import('../server/molde.ts')
  expect(ensenaTrabajos('Portfolio de un estudio con 5 trabajos')).toBe(true)
  expect(ensenaTrabajos('Mi web personal con tres planes y contacto. Sin trabajos de clientes.')).toBe(false)
})
