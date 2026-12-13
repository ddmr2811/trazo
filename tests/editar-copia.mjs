// Tras pnpm run build, ejecutar con node tests/editar-copia.mjs.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { applyOp, emptyDoc } from '../src/doc.ts'

const original = applyOp({ ...emptyDoc(), name: 'Revista' }, { op: 'create', id: 'titulo', type: 'text', props: { text: 'Portada' } })
const borrador = JSON.stringify({ ...emptyDoc(), name: 'Mi trabajo' })
const chat = JSON.stringify({ sessions: [{ id: 's1', name: 'Anterior', turns: [] }], session: 's1' })
const browser = await chromium.launch()
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  const base = server.resolvedUrls.local[0]
  const visor = base + 'v/' + 'a'.repeat(20)
  const p = await browser.newPage()
  p.setDefaultTimeout(5000)
  const errores = []
  p.on('pageerror', (e) => errores.push(e.message))
  await p.route('**/api/**', (route) => {
    const url = new URL(route.request().url())
    assert.equal(route.request().method(), 'GET')
    if (url.pathname.startsWith('/api/compartido/')) {
      return url.pathname.endsWith('a') ? route.fulfill({ json: original }) : route.fulfill({ status: 404 })
    }
    return route.fulfill({ json: url.pathname === '/api/health' ? { proveedores: [] } : [] })
  })
  await p.goto(visor)
  const copiar = p.getByRole('button', { name: 'Editar una copia' })
  const nombre = p.getByRole('textbox', { name: 'Nombre del documento' })
  await copiar.waitFor()
  await p.evaluate(([doc, chat]) => {
    localStorage.setItem('trazo.doc', doc)
    localStorage.setItem('trazo.chat', chat)
  }, [borrador, chat])
  await copiar.click()
  await nombre.waitFor()
  const primera = p.url()
  assert.equal(await nombre.inputValue(), 'Copia de Revista')
  await p.getByRole('tab', { name: 'Diseño' }).waitFor()
  await p.locator('.prompt-bar').waitFor()
  await p.locator('[data-node="titulo"]').first().waitFor()
  await nombre.fill('Portada editada')
  await p.reload()
  assert.equal(await nombre.inputValue(), 'Portada editada')
  await p.goto(visor)
  await copiar.click()
  await nombre.waitFor()
  assert.notEqual(p.url(), primera)
  assert.equal(await nombre.inputValue(), 'Copia de Revista')
  await p.goto(primera)
  assert.equal(await nombre.inputValue(), 'Portada editada')
  await p.goto(visor.replace(/a$/, 'b'))
  await p.locator('.embed-name').filter({ hasText: /No se pudo/ }).waitFor()
  assert.equal(await copiar.count(), 0)
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('trazo.doc'), localStorage.getItem('trazo.chat')]), [borrador, chat])
  assert.deepEqual(errores, [])
  console.log('OK: editor, dos copias independientes, recarga, borrador y chat previos, enlace inexistente')
} finally {
  await server.close()
  await browser.close()
}
