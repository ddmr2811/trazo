import { describe, expect, test } from 'vitest'
import { tells } from '../server/tells.ts'
import { apply } from '../server/headless.ts'
import { framesToReview } from '../server/revision.ts'
import { elegirEstilo } from '../server/estilos/index.ts'
import { applyOp, emptyDoc } from '../src/doc.ts'
import type { Doc, Op } from '../shared/ops.ts'

/** Un documento con un frame y un texto por cada cadena (sin pasar por la limpieza de apply). */
function docWith(texts: string[]): Doc {
  let d: Doc = { ...emptyDoc(), name: 'x' }
  d = applyOp(d, { op: 'create', id: 'f', type: 'frame', parent: null, props: { x: 0, y: 0, w: 1080, h: 1440, fill: '#05060A' } } as Op)
  texts.forEach((text, i) => { d = applyOp(d, { op: 'create', id: `t${i}`, type: 'text', parent: 'f', props: { x: 80, y: 80 + i * 120, w: 900, h: 60, text, fontSize: 40, fill: '#F2F3F5' } } as Op) })
  return d
}
const marks = (rule: string, texts: string[]) => tells(docWith(texts)).filter((t) => t.rule === rule).map((t) => t.id)

describe('reglas de texto en cualquier salida', () => {
  test('el nombre de Dani con tilde se marca; sin tilde, o «San Martín», no', () => {
    expect(marks('nombre-tilde', ['Soy Daniel Martín', 'DANI MARTÍN', 'Daniel Martin', 'Calle San Martín'])).toEqual(['t0', 't1'])
  })

  test('preguntas y exclamaciones en español sin ¿ o ¡ se marcan; con apertura, o en inglés, no', () => {
    expect(marks('apertura', ['Quieres probarlo?', 'Te respondo hoy. Escríbeme!', '¿Quieres probarlo?', '¿Qué te pasa?*', '¡Hecho!', 'Ready to ship?'])).toEqual(['t0', 't1'])
  })

  test('las comillas angulares se marcan; las rectas, no', () => {
    expect(marks('comillas', ['La marca «dm»', 'La marca "dm"'])).toEqual(['t0'])
  })

  test('lo que aplica Trazo sale con el nombre sin tilde y comillas rectas, sin tocar lo demás', async () => {
    const svg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='
    const { doc } = await apply({ ...emptyDoc(), name: 'x' }, [
      { op: 'create', id: 'f', type: 'frame', parent: null, props: { x: 0, y: 0, w: 400, h: 400 }, label: '«Portada» de Daniel Martín' },
      { op: 'create', id: 't', type: 'text', parent: 'f', props: { x: 0, y: 0, w: 300, h: 30, text: 'Soy «Dani Martín», de la calle San Martín' } },
      { op: 'create', id: 'i', type: 'image', parent: 'f', props: { x: 0, y: 40, w: 40, h: 40, src: svg } },
    ])
    expect((doc.nodes.t as { text: string }).text).toBe('Soy "Dani Martin", de la calle San Martín')
    expect((doc.nodes.i as { src: string }).src).toBe(svg)
  })
})

describe('«degradados japoneses» es la carpeta, no el estilo Apple', () => {
  test('nombrarlos no activa el estilo Apple; pedir «estilo Apple», sí', () => {
    expect(elegirEstilo(undefined, 'Hazme mi web personal con fondos de degradados japoneses')).toBeNull()
    expect(elegirEstilo(undefined, 'Hazme mi web en estilo Apple')?.id).toBe('apple')
  })

  test.skipIf(!process.env.TRAZO_CARPETAS)('y abren la carpeta degradados-japoneses', async () => {
    const { CARPETAS } = await import('../server/carpetas.ts')
    expect(CARPETAS.detectar('fondos de degradados japoneses').map((f) => f.id)).toEqual(['degradados-japoneses'])
  })
})

test('la revisión automática mira todos los frames nuevos del turno, no solo tres', () => {
  let d: Doc = { ...emptyDoc(), name: 'x' }
  const ids = ['c1', 'c2', 'c3', 'c4', 'c5']
  for (const [i, id] of ids.entries()) d = applyOp(d, { op: 'create', id, type: 'frame', parent: null, props: { x: i * 1160, y: 0, w: 1080, h: 1440 } } as Op)
  expect(framesToReview(d, ids)).toEqual(ids)
})
