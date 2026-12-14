import { expect, test } from 'vitest'
import { OpLineParser, docSchema, type Op, type Props } from '../shared/ops.ts'
import { absPos, applyOp, emptyDoc, keepVariant, normalizeDoc, reparent, sortVariants } from '../src/doc.ts'

test('las operaciones llegan completas aunque el streaming corte las líneas por cualquier sitio y la última no lleve salto', () => {
  const text = [
    '```json',
    '{"op":"note","text":"Hago un botón"}',
    '{"op":"create","id":"btn","type":"frame","props":{"w":200,"h":48,"fill":"#2456F5"},"label":"Botón"}',
    '{"op":"update","id":"btn","props":{"radius":8},"label":"Esquinas"}',
  ].join('\n') // sin salto final tras la última operación
  for (const size of [1, 7, 64, text.length]) {
    const ops: Op[] = []
    const p = new OpLineParser((r) => r.ok && ops.push(r.op))
    for (let i = 0; i < text.length; i += size) p.push(text.slice(i, i + size))
    p.end()
    expect(ops.map((o) => o.op)).toEqual(['note', 'create', 'update'])
  }
})

test('meter un elemento en un frame no lo mueve de sitio en el lienzo', () => {
  let doc = emptyDoc()
  doc = applyOp(doc, { op: 'create', id: 'f', type: 'frame', props: { x: 100, y: 50, w: 400, h: 300 } })
  doc = applyOp(doc, { op: 'create', id: 'r', type: 'rect', props: { x: 180, y: 120, w: 40, h: 40 } })
  const before = absPos(doc, 'r')
  doc = reparent(doc, 'r', 'f')
  expect(doc.nodes.f.children).toContain('r')
  expect(absPos(doc, 'r')).toEqual(before)
})

test('un documento guardado por el editor pasa la validación del servidor (con nodos de todos los tipos)', async () => {
  const { docSchema } = await import('../shared/ops.ts')
  let doc = emptyDoc()
  doc = applyOp(doc, { op: 'create', id: 'f', type: 'frame', props: {} })
  for (const type of ['rect', 'ellipse', 'text', 'image'] as const) doc = applyOp(doc, { op: 'create', id: type, type, parent: 'f', props: {} })
  expect(docSchema.safeParse(doc).success).toBe(true)
})

test('la importación y el visor migran la antigua Doto sin cambiar el documento de origen', () => {
  const doc = applyOp(emptyDoc(), { op: 'create', id: 'titulo', type: 'text', props: { text: 'Título' } })
  const titulo = doc.nodes.titulo
  const antiguo = { ...doc, nodes: { titulo: { ...titulo, fontFamily: 'Doto Neutralpha' } } }
  expect(docSchema.parse(antiguo).nodes.titulo.fontFamily).toBe('Doto Trazo')
  expect(normalizeDoc(JSON.parse(JSON.stringify(antiguo))).nodes.titulo.fontFamily).toBe('Doto Trazo')
  expect(antiguo.nodes.titulo.fontFamily).toBe('Doto Neutralpha')
  expect(docSchema.safeParse({ ...doc, nodes: { titulo: { ...titulo, fontFamily: 'Doto desconocida' } } }).success).toBe(false)
})

test('quedarse con una variante de un frame anidado la pone en el sitio del original y quita lo demás', () => {
  const ops: Op[] = [
    { op: 'create', id: 'web', type: 'frame', props: { x: 0, y: 0, w: 1440, h: 2000 } },
    { op: 'create', id: 'antes', type: 'frame', parent: 'web', props: { x: 0, y: 0, w: 1440, h: 80 } },
    { op: 'create', id: 'cabecera', type: 'frame', parent: 'web', props: { name: 'Cabecera', x: 0, y: 80, w: 1440, h: 600 } },
    { op: 'create', id: 'despues', type: 'frame', parent: 'web', props: { x: 0, y: 680, w: 1440, h: 400 } },
    ...['A', 'B', 'C'].map((l, i): Op => ({ op: 'create', id: `v${l}`, type: 'frame', props: { x: 1600 + i * 1600, y: 80, w: 1440, h: 600, variant: { of: 'cabecera', label: l } } as Props })),
    { op: 'create', id: 'b-titulo', type: 'text', parent: 'vB', props: { x: 120, y: 200, text: 'Hola' } },
  ]
  const doc = ops.reduce(applyOp, emptyDoc())

  const kept = keepVariant(doc, 'vB')
  expect(kept.root).toEqual(['web'])
  expect(kept.nodes.web.children).toEqual(['antes', 'vB', 'despues'])
  expect(kept.nodes.vB).toMatchObject({ parent: 'web', x: 0, y: 80, name: 'Cabecera' })
  expect('variant' in kept.nodes.vB).toBe(false)
  expect(absPos(kept, 'b-titulo')).toEqual({ x: 120, y: 280 })
  expect(Object.keys(kept.nodes).sort()).toEqual(['antes', 'b-titulo', 'despues', 'vB', 'web'])
  expect(docSchema.safeParse(normalizeDoc(kept)).success).toBe(true)

  const original = keepVariant(doc, 'cabecera')
  expect(original.root).toEqual(['web'])
  expect(original.nodes.web.children).toEqual(['antes', 'cabecera', 'despues'])
  expect(original.nodes['b-titulo']).toBeUndefined()
})

test('ordenar variantes sin nada que mover devuelve el mismo documento (Detener sin variantes no deja un paso vacío)', () => {
  const solo = applyOp(emptyDoc(), { op: 'create', id: 'web', type: 'frame', props: { w: 1440, h: 800 } })
  expect(sortVariants(solo, 'web')).toBe(solo)
  const v = (doc: ReturnType<typeof emptyDoc>, l: string) => applyOp(doc, { op: 'create', id: `v${l}`, type: 'frame', props: { w: 10, h: 10, variant: { of: 'web', label: l } } as Props })
  const ordenado = ['A', 'B', 'C'].reduce(v, solo)
  expect(sortVariants(ordenado, 'web')).toBe(ordenado)
  expect(sortVariants(['C', 'A', 'B'].reduce(v, solo), 'web').root).toEqual(['web', 'vA', 'vB', 'vC'])
})

test('un degradado escrito solo con sus paradas, y con más de las que caben, se acepta (antes se perdía el frame entero)', () => {
  const ops: Op[] = []
  const p = new OpLineParser((r) => r.ok && ops.push(r.op))
  p.push('{"op":"create","id":"card","type":"frame","props":{"w":1080,"h":1440,"fill":"#05060A","fills":[{"type":"linear","angle":180,"stops":[{"color":"#2A1240","at":0},{"color":"#3B1A55","at":15},{"color":"#5A2478","at":30},{"color":"#7A2BA0","at":45},{"color":"#A8508A","at":60},{"color":"#C56A70","at":75},{"color":"#D9765C","at":100}]},{"type":"grain","amount":0.06}]}}\n')
  p.end()
  expect(ops).toHaveLength(1)
  const fills = (ops[0] as Op & { props: Props }).props.fills!
  expect(fills[0].from).toBe('#2A1240')
  expect(fills[0].stops!.map((x) => x.color)).toHaveLength(6)
  expect(fills[0].stops!.at(-1)!.color).toBe('#D9765C')
  expect(fills[1].type).toBe('grain')
})
