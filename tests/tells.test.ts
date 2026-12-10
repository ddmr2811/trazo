import { expect, test } from 'vitest'
import { tells } from '../server/tells.ts'
import { apply } from '../server/headless.ts'
import { emptyDoc } from '../src/doc.ts'

const run = async (ops: object[], what = false) => tells((await apply({ ...emptyDoc(), name: 'x' }, ops)).doc).map((t) => `${t.rule} ${t.id}${what ? ' ' + t.what : ''}`)

test('EST-006: el radio de dentro no puede pasar del de fuera menos el hueco', async () => {
  const r = await run([
    { op: 'create', id: 'card', type: 'frame', parent: null, props: { x: 0, y: 0, w: 400, h: 300, radius: 24, fill: '#ffffff' } },
    { op: 'create', id: 'mal', type: 'frame', parent: 'card', props: { x: 8, y: 8, w: 160, h: 100, radius: 24, fill: '#eeeeee' } },
    { op: 'create', id: 'bien', type: 'frame', parent: 'card', props: { x: 232, y: 8, w: 160, h: 100, radius: 16, fill: '#eeeeee' } },
  ])
  expect(r).toContain('radio-no-concentrico mal')
  expect(r).not.toContain('radio-no-concentrico bien')
})

test('EST-005: la columna de etiquetas mide lo que la más larga', async () => {
  const form = (w: number) => [
    { op: 'create', id: 'form', type: 'frame', parent: null, props: { x: 0, y: 0, w: 600, h: 200, fill: '#ffffff' } },
    ...[['Nombre', 0], ['Correo electrónico de contacto', 60]].flatMap(([t, y], i) => [
      { op: 'create', id: `fila${i}`, type: 'frame', parent: 'form', props: { x: 0, y, w: 600, h: 48 } },
      { op: 'create', id: `et${i}`, type: 'text', parent: `fila${i}`, props: { x: 0, y: 0, w, h: w < 200 ? 44 : 21, text: t, fontSize: 15, lineHeight: 1.4 } },
      { op: 'create', id: `campo${i}`, type: 'frame', parent: `fila${i}`, props: { x: w + 12, y: 0, w: 300, h: 44, strokeWidth: 1, stroke: '#cccccc' } },
    ]),
  ]
  expect(await run(form(100))).toContain('etiquetas-estrechas et1')
  expect((await run(form(240))).filter((x) => x.startsWith('etiquetas'))).toEqual([])
})

test('Contraste en claro y en oscuro sobre una franja con degradado por modo (Asagi)', async () => {
  const stops = (cs: string[], at: number[]) => cs.map((color, i) => ({ color, at: at[i] }))
  const r = (await run([
    { op: 'var', id: 'texto-3', type: 'color', values: { light: '#5C5C61', dark: '#A1A1A6' } },
    { op: 'var', id: 'asagi-2', type: 'color', values: { light: '#3A4A4C', dark: '#BBBBC0' } },
    { op: 'create', id: 'franja', type: 'frame', parent: null, props: { x: 0, y: 0, w: 1440, h: 800, fill: '#FFFFFF', fills: [
      { type: 'linear', mode: 'light', angle: 180, from: '#FFFFFF', stops: stops(['#FFFFFF', '#E3EEE4', '#C4E3DC', '#97D2CE'], [0, 22, 55, 100]) },
      { type: 'linear', mode: 'dark', angle: 180, from: '#0E1A1F', stops: stops(['#0E1A1F', '#16323C', '#284A5C', '#2F5F69'], [0, 40, 75, 100]) },
    ] } },
    // Hacia abajo el oscuro se aclara (petróleo): el gris secundario normal ya no llega; el de Asagi, sí.
    { op: 'create', id: 'mal', type: 'text', parent: 'franja', props: { x: 200, y: 560, w: 400, h: 22, text: 'Mantenimiento opcional', fontSize: 15, bind: { fill: 'texto-3' } } },
    { op: 'create', id: 'bien', type: 'text', parent: 'franja', props: { x: 800, y: 560, w: 400, h: 22, text: 'Mantenimiento opcional', fontSize: 15, bind: { fill: 'asagi-2' } } },
    // Arriba, en el blanco del degradado claro (y el casi negro del oscuro), el mismo gris sí pasa.
    { op: 'create', id: 'arriba', type: 'text', parent: 'franja', props: { x: 200, y: 20, w: 400, h: 22, text: 'IVA incluido', fontSize: 15, bind: { fill: 'texto-3' } } },
  ], true))
  expect(r.filter((x) => x.startsWith('contraste mal')).some((x) => x.includes('oscuro'))).toBe(true) // en claro queda en el límite
  expect(r.some((x) => x.startsWith('contraste bien'))).toBe(false)
  expect(r.some((x) => x.startsWith('contraste arriba'))).toBe(false) // el mismo gris pasa donde el degradado aún es blanco (o casi negro)
})

test('Una página con botón de tema se mide en claro aunque arranque en oscuro (themeMode de la página)', async () => {
  const r = (await run([
    { op: 'var', id: 'fondo', type: 'color', values: { light: '#FFFFFF', dark: '#000000' } },
    { op: 'create', id: 'web', type: 'frame', parent: null, props: { x: 0, y: 0, w: 1440, h: 400, fill: '#000000', bind: { fill: 'fondo' }, themeMode: 'dark' } },
    { op: 'create', id: 'tema', type: 'frame', parent: 'web', props: { x: 1300, y: 10, w: 96, h: 32, fill: '#2C2C2E', web: { theme: true } } },
    // Blanco fijo: se lee en oscuro, pero en claro queda blanco sobre blanco.
    { op: 'create', id: 'fijo', type: 'text', parent: 'web', props: { x: 100, y: 100, w: 400, h: 22, text: 'Texto sin variable', fontSize: 16, fill: '#F5F5F7' } },
  ], true))
  expect(r.filter((x) => x.startsWith('contraste fijo'))).toEqual([expect.stringContaining('claro')])
})

test('Un hijo de una instancia se puede atar a una variable con su override (y cambia con el tema)', async () => {
  const { doc } = await apply({ ...emptyDoc(), name: 'x' }, [
    { op: 'var', id: 'tinta', type: 'color', values: { light: '#111111', dark: '#EEEEEE' } },
    { op: 'create', id: 'campo', type: 'frame', parent: null, props: { x: 0, y: 0, w: 300, h: 48, fill: '#ffffff', main: true } },
    { op: 'create', id: 'campo-ph', type: 'text', parent: 'campo', props: { x: 10, y: 10, w: 200, h: 20, text: 'Elige', fill: '#999999' } },
    { op: 'create', id: 'uno', type: 'frame', parent: null, props: { x: 0, y: 100, instanceOf: 'campo', overrides: { 'campo-ph': { fill: '#F5F5F7', bind: { fill: 'tinta' } } } } },
  ])
  const kid = Object.values(doc.nodes).find((n) => n.parent === 'uno' && n.type === 'text')!
  expect(kid.bind).toEqual({ fill: 'tinta' })
  expect(kid.fill).toBe('#111111') // el valor de la variable en el modo del documento, no el color fijo
})
