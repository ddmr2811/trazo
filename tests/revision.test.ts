import { expect, test } from 'vitest'
import { apply } from '../server/headless.ts'
import { reviewParts } from '../server/revision.ts'
import { emptyDoc } from '../src/doc.ts'

test('Revisión sin captura: la vista queda sin verificar y no se pide mirar una captura que no existe', async () => {
  // Trazo no está en esa dirección: la captura falla.
  process.env.TRAZO_URL = 'http://127.0.0.1:9'
  const { doc } = await apply({ ...emptyDoc(), name: 'Ejemplo' }, [
    { op: 'create', id: 'web', type: 'frame', parent: null, props: { x: 0, y: 0, w: 1440, h: 900, fill: '#ffffff' } },
    { op: 'create', id: 't', type: 'text', parent: 'web', props: { x: 60, y: 60, w: 600, h: 60, text: 'Pedir cita', fontSize: 48, fill: '#111111' } },
  ])
  const r = await reviewParts(doc, ['web'], 'Una portada')
  expect(r.sinCaptura).toEqual(['web'])
  expect(r.parts.some((p) => p.type === 'image_url')).toBe(false)
  const texto = r.parts.map((p) => (p.type === 'text' ? p.text : '')).join('\n')
  expect(texto).not.toMatch(/mira (las|la) captura/i)
  expect(texto).toMatch(/sin verificar/i)
}, 60_000)
