import { expect, test } from 'vitest'
import { elegirInteriores, inspiracionIn, resumir, robotsPermite, webDeFuente, type Pagina, type Tarjeta } from '../server/por-dentro.ts'

const ROBOTS = `User-agent: *
Allow: /
Disallow: /referencias/
Disallow: /*.pdf$

User-agent: Trazo
Disallow: /privado/
Allow: /privado/abierto/
`

test('robots.txt: el grupo propio manda sobre «*», gana la regla más larga y vale «$»', () => {
  expect(robotsPermite(ROBOTS, '/cifra/')).toBe(true)
  // El grupo de Trazo sustituye al de «*»: /referencias/ ya no está prohibido para él…
  expect(robotsPermite(ROBOTS, '/referencias/x')).toBe(true)
  expect(robotsPermite(ROBOTS, '/privado/x')).toBe(false)
  expect(robotsPermite(ROBOTS, '/privado/abierto/x')).toBe(true)
  // …y para otro agente vale el de «*», con sus comodines.
  expect(robotsPermite(ROBOTS, '/referencias/x', 'otro-bot')).toBe(false)
  expect(robotsPermite(ROBOTS, '/guia.pdf', 'otro-bot')).toBe(false)
  expect(robotsPermite(ROBOTS, '/guia.pdf?v=2', 'otro-bot')).toBe(true)
  expect(robotsPermite('User-agent: *\nDisallow: /\n', '/cualquier/')).toBe(false)
  expect(robotsPermite('', '/cualquier/')).toBe(true)
})

// Una web de estudio: la lista de trabajos en cajas iguales (imagen + logotipo) y, en cada trabajo, el mismo orden de
// capítulos con la web del cliente al final, en un navegador.
const caja = (href: string, extra: Partial<Tarjeta> = {}): Tarjeta => ({ href, w: 346, h: 259, radio: 12, grandes: 1, logos: 1, captura: false, ...extra })
const CAPS = ['Idea', 'Símbolo', 'Color', 'Letra', 'Producto', 'Aplicaciones']
const trabajo = (slug: string, letra: string): Pagina => ({
  url: `https://estudio.example/${slug}/`,
  titulo: slug,
  alto: 12000,
  letra,
  cabecera: { w: 1320, h: 820, radio: 24, medios: 1, logos: 1 },
  etiquetas: [{ texto: 'Escríbenos', y: 11800 }, ...CAPS.map((t, i) => ({ texto: t, y: 900 + i * 1800 })), { texto: `Solo de ${slug}`, y: 3000 }],
  tramos: CAPS.map((t, i) => ({ y0: 900 + i * 1800, y1: 2700 + i * 1800, titulo: t, captura: t === 'Producto', marco: t === 'Producto' ? 'navegador' : 'ninguno' })),
  tarjetas: [],
})
const SLUGS = ['cuervo', 'cifra', 'dragon', 'conserje', 'sobremesa']
const portada = (tarjetas: Tarjeta[]): Pagina => ({
  url: 'https://estudio.example/',
  titulo: 'Estudio',
  alto: 9000,
  letra: 'Outfit',
  cabecera: null,
  etiquetas: [{ texto: 'Escríbenos', y: 8800 }],
  tramos: [{ y0: 0, y1: 1400, titulo: 'inicio', captura: false, marco: 'ninguno' }, { y0: 1400, y1: 4000, titulo: 'Trabajos', captura: false, marco: 'ninguno' }],
  tarjetas,
})

test('Resumen de un estudio: la misma caja con imagen y logotipo, sin capturas en la lista y el producto tarde y en un marco', () => {
  const r = resumir(portada([...SLUGS.map((s) => caja(`https://estudio.example/${s}/`)), caja('https://estudio.example/contacto/', { w: 600, h: 140, grandes: 0, logos: 0 })]), SLUGS.map((s, i) => trabajo(s, ['Bricolage', 'Fraunces', 'Syne', 'Lora', 'Onest'][i])))
  expect(r.hechos.lista).toMatchObject({ n: 5, conImagen: 5, conLogo: 5, w: 346, h: 259 })
  expect(r.hechos.cabecera).toMatchObject({ iguales: 5, de: 5 })
  expect(r.hechos.capturasPortada?.lista).toEqual({ de: 5, con: 0 })
  expect(r.hechos.producto).toMatchObject({ paginas: 5, de: 5, enMarco: 5, marco: 'navegador' })
  expect(r.hechos.producto!.posicion).toBeGreaterThan(0.5)
  // Los capítulos comunes, en su orden; ni lo propio de un trabajo ni lo que también está en la portada (el pie).
  expect(r.hechos.repetidas).toEqual(CAPS)
  expect(r.hechos.letras).toBe(5)
})

test('Resumen: si los trabajos de la lista son capturas de su web, lo dice', () => {
  const r = resumir(portada(SLUGS.map((s) => caja(`https://estudio.example/${s}/`, { captura: true }))), SLUGS.map((s) => trabajo(s, 'Inter')))
  expect(r.hechos.capturasPortada?.lista).toEqual({ de: 5, con: 5 })
})

test('Resumen sin modelo de visión: no afirma nada sobre capturas ni producto', () => {
  const sin = <T extends { captura?: boolean }>(xs: T[]) => xs.map(({ captura: _c, ...x }) => x as T)
  const p = portada(sin(SLUGS.map((s) => caja(`https://estudio.example/${s}/`))))
  const r = resumir({ ...p, tramos: sin(p.tramos) }, SLUGS.map((s) => { const t = trabajo(s, 'Inter'); return { ...t, tramos: sin(t.tramos) } }))
  expect(r.hechos.capturasPortada).toBeNull()
  expect(r.hechos.producto).toBeNull()
})

test('Páginas interiores: solo las de la lista de trabajos, del mismo dominio y sin la portada', () => {
  const p = portada([
    ...SLUGS.map((s) => caja(`https://estudio.example/${s}/#arriba`)),
    caja('https://estudio.example/blog/', { w: 600, h: 140 }),
    caja('https://otro.example/caso/'),
    caja('https://estudio.example/'),
  ])
  expect(elegirInteriores(p, 4)).toEqual(SLUGS.slice(0, 4).map((s) => `https://estudio.example/${s}/`))
})

test('Páginas interiores: lo que robots.txt no deja o es una ruta sensible se descarta antes de recortar', () => {
  const p = portada([...['admin', '.git', ...SLUGS].map((s) => caja(`https://estudio.example/${s}/`)), caja('https://estudio.example/copia.sql')])
  const permite = (u: string) => robotsPermite('User-agent: *\nDisallow: /cuervo/\nDisallow: /cifra/\n', new URL(u).pathname)
  expect(elegirInteriores(p, 2, permite)).toEqual(['https://estudio.example/dragon/', 'https://estudio.example/conserje/'])
})

test('robots.txt: un User-agent vacío no es un grupo propio de Trazo', () => {
  expect(robotsPermite('User-agent: *\nDisallow: /\n\nUser-agent:\nDisallow:\n', '/x')).toBe(false)
})

test('Webs que se abren por dentro: la fuente de la Brújula si es una web, y la URL que el encargo da como inspiración', () => {
  expect(webDeFuente('ascii-magic.com')).toBe('https://ascii-magic.com/')
  expect(webDeFuente('uberdesigner.ai/t/dither-cards')).toBe('https://uberdesigner.ai/t/dither-cards')
  for (const no of ['x.com/alguien/status/1', 'github.com/a/b', '`referencias/taste/quarra/`', 'referencias/brujula-trazo/MOLDE.md']) expect(webDeFuente(no)).toBeNull()
  expect(inspiracionIn('Portfolio de un estudio, como https://estudio.example/ pero en verde.')).toBe('https://estudio.example/')
  expect(inspiracionIn('Inspírate en https://estudio.example/trabajos')).toBe('https://estudio.example/trabajos')
  expect(inspiracionIn('Mejora https://estudio.example/')).toBeNull()
})
