import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { cargar, guiar, parseBrujula, parseDesign } from '../server/brujula.ts'
import { tells } from '../server/tells.ts'
import { apply } from '../server/headless.ts'
import { emptyDoc } from '../src/doc.ts'

const EJEMPLO = new URL('../server/brujula.ejemplo.md', import.meta.url).pathname
const DIR = new URL('./fixtures/design-md', import.meta.url).pathname
const PROPIO = { acento: '#1D9BF0', letra: 'Hanken Grotesk', radio: '2' }

test('Lee la brújula: el mapa por tipo de encargo, las preferencias y el uso de cada idea', () => {
  const b = parseBrujula(readFileSync(EJEMPLO, 'utf8'))
  expect(b.mapa.personal).toEqual(['marca-a', 'marca-b'])
  expect(b.mapa.app).toEqual(['marca-c'])
  expect(b.mapa.place).toEqual(['marca-e'])
  expect(b.prefs).toHaveLength(3)
  expect(b.ideas.map((x) => [x.ref, x.uso])).toEqual([['ID-01', 'libre'], ['ID-02', 'inspiración'], ['ID-03', 'inspiración']])
})

test('DESIGN.md con frontmatter y en Markdown suelto: acento, letras (sin alternativas) y radio del botón', () => {
  const a = parseDesign('marca-a', readFileSync(`${DIR}/marca-a/DESIGN.md`, 'utf8'))
  expect([a.acento, a.letras, a.radio]).toEqual(['#3366ff', ['Marca Display', 'Geist'], 10])
  const c = parseDesign('marca-c', readFileSync(`${DIR}/marca-c/DESIGN.md`, 'utf8'))
  expect([c.acento, c.letras, c.radio]).toEqual(['#1f9d55', ['Marca Grotesk', 'IBM Plex Sans'], 6])
})

test('Solo lee DESIGN.md de dentro de su carpeta', () => {
  const b = cargar({ brujula: EJEMPLO, designDir: `${DIR}/marca-a` })!
  expect(b.design('../marca-c')).toBeNull()
  expect(b.design('..')).toBeNull()
})

test('Guía de un encargo: webs de su tipo, ideas afines y, de las «solo inspiración», nunca su fuente', () => {
  const g = guiar(cargar({ brujula: EJEMPLO, designDir: DIR })!, 'Mi web personal, oscura', 'personal', PROPIO)!
  // marca-b no existe en la carpeta: queda una web y entran dos ideas.
  expect(g.fuentes.map((f) => f.nombre)).toEqual(['marca-a', 'ID-01 Oscuros en escalera', 'ID-02 Trama de puntos'])
  expect(g.text).not.toContain('ejemplo.com/trama')
  expect(g.calco).toEqual([{ marca: 'marca-a', acento: '#3366ff', letras: ['Marca Display', 'Geist'], radio: 10 }])
  expect(g.pago).toContain('Marca Display')
  expect(g.pago).not.toContain('Geist')
})

test('Sin variables, no hay brújula', () => {
  expect(cargar({})).toBeNull()
})

const doc = async (radio: number, letra = 'Geist', src?: string) => (await apply({ ...emptyDoc(), name: 'x' }, [
  { op: 'create', id: 'web', type: 'frame', parent: null, props: { x: 0, y: 0, w: 1440, h: 900, fill: '#050507' } },
  { op: 'create', id: 'titulo', type: 'text', parent: 'web', props: { x: 60, y: 100, w: 800, h: 80, text: 'Hola', fontSize: 64, fontFamily: letra, fill: '#f2f3f5' } },
  { op: 'create', id: 'boton', type: 'frame', parent: 'web', props: { x: 60, y: 300, w: 200, h: 48, radius: radio, fill: '#3366ff' } },
  { op: 'create', id: 'boton-txt', type: 'text', parent: 'boton', props: { x: 20, y: 12, w: 160, h: 24, text: 'Escríbeme', fontSize: 16, fontFamily: letra, fill: '#ffffff' } },
  ...(src ? [{ op: 'create', id: 'foto', type: 'image', parent: 'web', props: { x: 600, y: 300, w: 400, h: 300, src } }] : []),
])).doc
const reglas = (d: Awaited<ReturnType<typeof doc>>) => {
  const g = guiar(cargar({ brujula: EJEMPLO, designDir: DIR })!, 'Mi web personal, oscura', 'personal', PROPIO)!
  return tells(d, '', { brujula: g }).map((t) => t.rule)
}

test('Anticalco: acento, letra y radio de una misma web a la vez fallan; cambiando uno, pasa', async () => {
  expect(reglas(await doc(10))).toContain('calco')
  expect(reglas(await doc(2))).not.toContain('calco')
  expect(reglas(await doc(10, 'Hanken Grotesk'))).not.toContain('calco')
})

test('Anticalco: la letra de marca de una web elegida falla (un documento importado la puede traer)', async () => {
  const d = await doc(2)
  d.nodes.titulo = { ...d.nodes.titulo, fontFamily: 'Marca Display' as never }
  expect(reglas(d)).toContain('letra-marca')
  expect(reglas(await doc(2))).not.toContain('letra-marca')
})

test('Anticalco: una imagen de una idea «solo inspiración» incrustada falla', async () => {
  expect(reglas(await doc(2, 'Geist', 'https://ejemplo.com/trama/fondo.png'))).toContain('inspiracion')
})

test('Encargo que enseña trabajos: entra el molde con su guía (mecanismo, receta y comprobaciones), sin la historia', () => {
  const dir = new URL('./fixtures/brujula-molde', import.meta.url).pathname
  const b = cargar({ brujula: `${dir}/BRUJULA.md` })!
  const g = guiar(b, 'Portfolio de un estudio con 5 trabajos', 'service', PROPIO)!
  expect(g.fuentes.map((f) => f.nombre)).toContain('MD-01 Molde de trabajos')
  expect(g.text).toContain('Cada trabajo con un objeto propio, nunca con la captura de su web.')
  expect(g.text).toContain('La misma luz en todas.')
  expect(g.text).toContain('¿Hay más de un color de acento? Fallo.')
  expect(g.text).not.toContain('once versiones rechazadas')
  // Sin trabajos en el encargo, el molde no manda.
  expect(guiar(b, 'Landing de una cafetería', 'service', PROPIO)?.fuentes.map((f) => f.nombre) ?? []).not.toContain('MD-01 Molde de trabajos')
})
