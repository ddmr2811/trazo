import { expect, test } from 'vitest'
import type { Op } from '../shared/ops.ts'
import { applyOp, emptyDoc } from '../src/doc.ts'
import { derivedId, switchVariant } from '../src/components.ts'
import { syncDesign } from '../src/components.ts'

const btn: Op[] = [
  { op: 'create', id: 'btn', type: 'frame', props: { w: 160, h: 48, fill: '#2456f5', main: true, layout: { dir: 'row', gap: 0, pad: [12, 24, 12, 24], align: 'center', justify: 'center' }, sizeW: 'hug' } },
  { op: 'create', id: 'btn-txt', type: 'text', parent: 'btn', props: { text: 'Reservar', fontSize: 16, fill: '#ffffff', sizeW: 'hug', sizeH: 'hug' } },
]

test('una instancia copia el componente, guarda sus cambios como overrides y sigue los cambios del principal', () => {
  let d = [...btn, { op: 'create', id: 'b1', type: 'frame', props: { x: 300, y: 0, instanceOf: 'btn', overrides: { 'btn-txt': { text: 'Pedir cita' } } } } as Op].reduce(applyOp, emptyDoc())
  const t = derivedId('b1', 'btn-txt')
  expect(d.nodes[t]).toMatchObject({ text: 'Pedir cita', ref: 'btn-txt', parent: 'b1', fill: '#ffffff' })
  expect(d.nodes.b1.fill).toBe('#2456f5')
  // Editar el hijo de la instancia (como haría la IA o el panel) se convierte en override.
  d = applyOp(d, { op: 'update', id: t, props: { fill: '#000000' } })
  expect(d.nodes.b1.overrides?.['btn-txt']).toEqual({ text: 'Pedir cita', fill: '#000000' })
  // Cambiar el principal llega a la instancia, salvo lo que la instancia cambió.
  d = applyOp(d, { op: 'update', id: 'btn', props: { fill: '#783c2e', radius: 8 } })
  d = applyOp(d, { op: 'update', id: 'btn-txt', props: { fontSize: 18, text: 'Reservar mesa' } })
  expect(d.nodes.b1).toMatchObject({ fill: '#783c2e', radius: 8 })
  expect(d.nodes[t]).toMatchObject({ text: 'Pedir cita', fill: '#000000', fontSize: 18 })
  // El auto layout de la instancia se ajusta al texto propio (más corto que el del principal).
  expect(d.nodes.b1.w).toBeLessThan(d.nodes.btn.w)
  // Recalcular un documento ya calculado lo deja igual (mismo objeto): si no, deshacer y repetir se rompen.
  expect(syncDesign(null, d)).toBe(d)
  // Borrar un hijo de la instancia lo oculta.
  d = applyOp(d, { op: 'delete', id: t })
  expect(d.nodes[t]).toMatchObject({ hidden: true })
})

test('variables con modo claro y oscuro, y un frame en oscuro al lado del claro', () => {
  let d = [
    { op: 'var', id: 'fondo', type: 'color', name: 'Fondo', values: { light: '#ffffff', dark: '#111111' } },
    { op: 'create', id: 'claro', type: 'frame', props: { w: 100, h: 100, bind: { fill: 'fondo' } } },
    { op: 'create', id: 'oscuro', type: 'frame', props: { x: 200, w: 100, h: 100, bind: { fill: 'fondo' }, themeMode: 'dark' } },
  ].reduce((a, o) => applyOp(a, o as Op), emptyDoc())
  expect([d.nodes.claro.fill, d.nodes.oscuro.fill]).toEqual(['#ffffff', '#111111'])
  d = applyOp(d, { op: 'var', id: 'fondo', type: 'color', values: { light: '#fff9e8' } })
  expect(d.nodes.claro.fill).toBe('#fff9e8')
  d = syncDesign(null, { ...d, mode: 'dark' })
  expect(d.nodes.claro.fill).toBe('#111111')
  // Cambiar a mano una propiedad atada la desata.
  d = applyOp(d, { op: 'update', id: 'oscuro', props: { fill: '#ff0000' } })
  expect(d.nodes.oscuro.bind).toEqual({})
  expect(d.nodes.oscuro.fill).toBe('#ff0000')
  expect(syncDesign(null, d)).toBe(d)
})

test('cambiar de variante conserva los textos propios por nombre de capa, y un slot guarda el contenido de cada instancia', () => {
  let d = [
    { op: 'create', id: 'set', type: 'frame', props: { w: 400, h: 100, set: true } },
    { op: 'create', id: 'prim', type: 'frame', parent: 'set', props: { w: 160, h: 48, fill: '#2456f5', main: true, variantProps: { Tipo: 'Primario' } } },
    { op: 'create', id: 'prim-t', type: 'text', parent: 'prim', props: { name: 'Etiqueta', text: 'Botón' } },
    { op: 'create', id: 'sec', type: 'frame', parent: 'set', props: { x: 200, w: 160, h: 48, fill: '#ffffff', main: true, variantProps: { Tipo: 'Secundario' } } },
    { op: 'create', id: 'sec-t', type: 'text', parent: 'sec', props: { name: 'Etiqueta', text: 'Botón' } },
    { op: 'create', id: 'i', type: 'frame', props: { y: 200, instanceOf: 'prim', overrides: { 'prim-t': { text: 'Llamar' } } } },
  ].reduce((a, o) => applyOp(a, o as Op), emptyDoc())
  d = syncDesign(null, switchVariant(d, 'i', 'sec'))
  expect(d.nodes.i.fill).toBe('#ffffff')
  expect(d.nodes[derivedId('i', 'sec-t')].text).toBe('Llamar')

  let s = [
    { op: 'create', id: 'card', type: 'frame', props: { w: 300, h: 200, main: true } },
    { op: 'create', id: 'body', type: 'frame', parent: 'card', props: { w: 300, h: 150, slot: true } },
    { op: 'create', id: 'c1', type: 'frame', props: { y: 300, instanceOf: 'card' } },
  ].reduce((a, o) => applyOp(a, o as Op), emptyDoc())
  s = applyOp(s, { op: 'create', id: 'mio', type: 'text', parent: derivedId('c1', 'body'), props: { text: 'Contenido propio' } })
  s = applyOp(s, { op: 'update', id: 'card', props: { fill: '#eeeeee' } })
  expect(s.nodes.mio.parent).toBe(derivedId('c1', 'body'))
  expect(s.nodes[derivedId('c1', 'body')].children).toContain('mio')
})

test('una instancia que contiene instancias (sección con tarjetas) se recalcula sin cambiar nada', () => {
  const d = [
    { op: 'create', id: 'card', type: 'frame', props: { w: 200, h: 100, main: true, layout: { dir: 'column', gap: 8, pad: [8, 8, 8, 8], align: 'stretch', justify: 'start' }, sizeH: 'hug' } },
    { op: 'create', id: 'card-t', type: 'text', parent: 'card', props: { text: 'Tarjeta', sizeH: 'hug' } },
    { op: 'create', id: 'sec', type: 'frame', props: { y: 300, w: 700, h: 200, main: true, layout: { dir: 'row', gap: 16, pad: [16, 16, 16, 16], align: 'start', justify: 'start' } } },
    { op: 'create', id: 'c1', type: 'frame', parent: 'sec', props: { instanceOf: 'card', overrides: { 'card-t': { text: 'Uno' } } } },
    { op: 'create', id: 'c2', type: 'frame', parent: 'sec', props: { instanceOf: 'card', overrides: { 'card-t': { text: 'Dos' } } } },
    { op: 'create', id: 'oscura', type: 'frame', props: { y: 600, instanceOf: 'sec', themeMode: 'dark' } },
  ].reduce((a, o) => applyOp(a, o as Op), emptyDoc())
  expect(d.nodes[derivedId(derivedId('oscura', 'c2'), 'card-t')].text).toBe('Dos')
  expect(syncDesign(null, d)).toBe(d)
})
