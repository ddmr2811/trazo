import { expect, test } from 'vitest'
import { borraContenido, borrables, soloQuita, sistemaDe } from '../server/pasadas.ts'
import { apply } from '../server/headless.ts'
import { emptyDoc } from '../src/doc.ts'
import type { Op } from '../shared/ops.ts'

test('Pasada de resta: quitar, mover y cambiar pasa; crear cualquier cosa, no', () => {
  const pasa = (op: object) => soloQuita(op as Op)
  expect([{ op: 'delete', id: 'a' }, { op: 'update', id: 'a', props: {} }, { op: 'move', id: 'a' }, { op: 'note', text: 'x' }].every(pasa)).toBe(true)
  expect([{ op: 'create' }, { op: 'var' }, { op: 'page' }, { op: 'brand' }, { op: 'component' }].some(pasa)).toBe(false)
})

test('Sistema cerrado: el resumen lleva las variables, letras, colores y radios del documento', async () => {
  const { doc } = await apply({ ...emptyDoc(), name: 'x' }, [
    { op: 'var', id: 'tinta', type: 'color', values: { light: '#101114', dark: '#f2f3f5' } },
    { op: 'create', id: 'web', type: 'frame', parent: null, props: { x: 0, y: 0, w: 1440, h: 900, fill: '#f4f3ef' } },
    { op: 'create', id: 'boton', type: 'frame', parent: 'web', props: { x: 60, y: 60, w: 200, h: 48, radius: 4, fill: '#c2410c' } },
    { op: 'create', id: 't', type: 'text', parent: 'boton', props: { x: 16, y: 12, w: 160, h: 24, text: 'Pedir cita', fontSize: 16, fontFamily: 'Geist', fill: '#ffffff' } },
  ])
  const s = sistemaDe(doc)
  for (const x of ['tinta', '#101114', 'Geist', '#c2410c', '#f4f3ef', '4']) expect(s).toContain(x)
})

test('Pasada de resta: borra los adornos (la ceja, la insignia) pero nunca la web, la tarjeta de cristal ni el botón', async () => {
  // La demo ficticia del taller, con el sobrediseño puesto a propósito.
  const { doc } = await apply({ ...emptyDoc(), name: 'Taller Ficticio (ejemplo)' }, [
    { op: 'create', id: 'web', type: 'frame', parent: null, props: { x: 0, y: 0, w: 1440, h: 900, fill: '#0e0f13', fills: [{ type: 'linear', angle: 135, from: '#1b1f4a', to: '#6d28d9' }] } },
    { op: 'create', id: 'aviso', type: 'text', parent: 'web', props: { x: 120, y: 96, w: 600, h: 22, text: 'Ejemplo ficticio', fontSize: 14, fill: '#f2f3f5' } },
    { op: 'create', id: 'ceja', type: 'text', parent: 'web', props: { x: 120, y: 200, w: 400, h: 20, text: 'NUESTRO TALLER', fontSize: 13, letterSpacing: 3, fill: '#c4b5fd' } },
    { op: 'create', id: 'titulo', type: 'text', parent: 'web', props: { x: 120, y: 236, w: 900, h: 160, text: 'Arreglamos bicis', fontSize: 72, fill: '#ffffff' } },
    { op: 'create', id: 'tarjeta', type: 'frame', parent: 'web', props: { x: 120, y: 460, w: 560, h: 220, radius: 24, fill: '#ffffff26', stroke: '#ffffff40', strokeWidth: 1, shadow: { x: 0, y: 0, blur: 80, color: '#8b5cf6aa' } } },
    { op: 'create', id: 'tarjeta-t', type: 'text', parent: 'tarjeta', props: { x: 32, y: 32, w: 496, h: 90, text: 'Frenos y cambios en el día.', fontSize: 22, fill: '#ffffff' } },
    { op: 'create', id: 'insignia', type: 'frame', parent: 'tarjeta', props: { x: 32, y: 150, w: 110, h: 32, radius: 16, fill: '#f59e0b' } },
    { op: 'create', id: 'insignia-t', type: 'text', parent: 'insignia', props: { x: 0, y: 6, w: 110, h: 20, text: 'Popular', fontSize: 14, fill: '#111111' } },
    { op: 'create', id: 'boton', type: 'frame', parent: 'web', props: { x: 120, y: 740, w: 240, h: 56, radius: 28, fill: '#ffffff', shadow: { x: 0, y: 8, blur: 40, color: '#a78bfaff' } } },
    { op: 'create', id: 'boton-t', type: 'text', parent: 'boton', props: { x: 0, y: 16, w: 240, h: 24, text: 'Pedir cita', fontSize: 17, fill: '#0e0f13' } },
  ])
  const marcados = borrables(doc, '')
  const borra = (id: string) => borraContenido(doc, { op: 'delete', id } as Op, marcados)
  expect([borra('ceja'), borra('insignia')]).toEqual([null, null])
  // Llevan degradado, cristal, halo o pastilla: se arreglan con un update, no se borran con su texto.
  expect([borra('web'), borra('tarjeta'), borra('boton'), borra('aviso')].map((x) => x !== null)).toEqual([true, true, true, true])
})
