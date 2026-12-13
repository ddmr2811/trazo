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
  const context = await browser.newContext()
  const p = await context.newPage()
  p.setDefaultTimeout(5000)
  const errores = []
  p.on('pageerror', (e) => errores.push(e.message))
  await p.route('**/api/**', (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET') {
      errores.push('Método no permitido ' + route.request().method())
      return route.abort()
    }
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

  // Una copia previa con chat y cuota de localStorage agotada de verdad.
  const legacy = 'c'.repeat(32)
  const antigua = base + 'copia/' + legacy
  const chatCopia = chat.replace('Anterior', 'Conversación antigua')
  const literal = JSON.stringify({ ...original, name: 'Anterior', extra: 'x'.repeat(100_000) })
  const lleno = await p.evaluate(([id, doc, chat]) => {
    localStorage.setItem('trazo.doc.' + id, doc)
    localStorage.setItem('trazo.chat.' + id, chat)
    let blocks = 0
    try {
      while (blocks < 120) localStorage.setItem('otra-app.' + blocks++, 'a'.repeat(50_000))
    } catch (e) { return e.name }
  }, [legacy, literal, chatCopia])
  assert.equal(lleno, 'QuotaExceededError')
  // Simular el aborto al confirmar, después de haber encolado todas las escrituras.
  await p.addInitScript(() => {
    const commit = IDBTransaction.prototype.commit
    IDBTransaction.prototype.commit = function () {
      if (sessionStorage.getItem('abortar')) this.abort()
      else commit.call(this)
    }
  })
  const mensajes = []
  let confirmar = false
  p.on('dialog', async (d) => {
    mensajes.push(d.message())
    if (confirmar && d.type() === 'confirm') await d.accept()
    else await d.dismiss()
  })
  await p.evaluate(() => sessionStorage.setItem('abortar', '1'))
  await p.goto(base)
  await nombre.waitFor()
  assert.match(mensajes.pop(), /trasladar/)
  assert.deepEqual(await p.evaluate((id) => [localStorage['trazo.doc.' + id], localStorage['trazo.chat.' + id]], legacy), [literal, chatCopia])
  await p.goto(visor)
  const sinEspacio = p.waitForEvent('dialog')
  await copiar.click()
  await sinEspacio
  assert.match(mensajes.pop(), /guardar la copia/)
  assert.equal(p.url(), visor)
  await p.evaluate(() => sessionStorage.removeItem('abortar'))
  await p.goto(antigua + '?debug')
  assert.equal(await nombre.inputValue(), 'Anterior')
  assert.equal(await p.evaluate(async () => (await window.__trazo.getState()).doc.extra.length), 100_000)
  assert.deepEqual(await p.evaluate((id) => ['trazo.doc.', 'trazo.chat.'].map((k) => localStorage.getItem(k + id)), legacy), [null, null])
  await p.getByRole('tab', { name: 'Chat' }).click()
  assert.equal(await p.getByLabel('Sesión', { exact: true }).locator('option:checked').innerText(), 'Conversación antigua')
  await p.getByRole('button', { name: 'Nueva', exact: true }).click()
  await p.reload()
  await p.getByRole('tab', { name: 'Chat' }).click()
  assert.equal(await p.getByLabel('Sesión', { exact: true }).locator('option:checked').innerText(), 'Sesión 2')
  console.log('OK: cuota agotada, aborto sin pérdida, migración de documento y chat, misma URL, nueva sesión tras recargar')

  // Más de 5 MB en tres copias con imágenes. El borrador y su chat siguen en su sitio.
  const grande = applyOp(original, { op: 'create', id: 'foto', type: 'image', props: {
    src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYIIA' + 'A'.repeat(1_850_000),
  } })
  await p.route('**/api/compartido/' + 'a'.repeat(20), (route) => route.fulfill({ json: grande }))
  const urls = []
  for (let i = 0; i < 3; i++) {
    await p.goto(visor)
    await copiar.click()
    await nombre.waitFor()
    urls.push(p.url())
  }
  let bytes = 0
  for (const url of urls) {
    await p.goto(url + '?debug')
    await nombre.waitFor()
    bytes += await p.evaluate(async () => (await window.__trazo.getState()).doc.nodes.foto.src.length)
  }
  assert.ok(bytes > 5 * 1024 * 1024)
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('trazo.')).sort()), ['trazo.chat', 'trazo.doc'])
  assert.deepEqual(await p.evaluate(() => [localStorage['trazo.doc'], localStorage['trazo.chat'], localStorage['otra-app.0'].length]), [borrador, chat, 50_000])
  const menu = p.getByRole('button', { name: 'Copias locales' })
  await menu.click()
  await p.getByText('Volver al borrador principal').click()
  await p.waitForURL(base)
  await nombre.fill('Borrador nuevo')
  await p.waitForFunction(() => JSON.parse(localStorage['trazo.doc']).name === 'Borrador nuevo')
  assert.equal(await p.evaluate(() => localStorage['trazo.chat']), chat)
  console.log('OK:', bytes, 'caracteres de imágenes recuperados, autoguardado del borrador y chat principal intactos')

  await menu.click()
  const lista = p.getByRole('dialog', { name: 'Copias locales' })
  await lista.getByText('Anterior', { exact: true }).click()
  await p.waitForURL(antigua)
  await nombre.waitFor()
  await p.evaluate(() => sessionStorage.setItem('abortar', '1'))
  const fallo = p.waitForEvent('dialog')
  await nombre.fill('Cambio fallido')
  await menu.click()
  await p.getByText('Volver al borrador principal').click()
  await fallo
  assert.match(mensajes.pop(), /Ctrl\+S/)
  assert.equal(p.url(), antigua)
  await p.evaluate(() => sessionStorage.removeItem('abortar'))
  await p.reload()
  assert.equal(await nombre.inputValue(), 'Cambio fallido') // reintento al salir, ya sin fallo
  await nombre.fill('Para borrar')
  await p.reload()
  assert.equal(await nombre.inputValue(), 'Para borrar')
  const otra = await context.newPage()
  otra.setDefaultTimeout(5000)
  otra.on('pageerror', (e) => errores.push(e.message))
  await otra.route('**/api/**', (route) => route.fulfill({ json: [] }))
  await otra.goto(antigua)
  const otroNombre = otra.getByLabel('Nombre del documento')
  await otroNombre.waitFor()
  await nombre.fill('Versión nueva')
  await p.reload()
  assert.equal(await nombre.inputValue(), 'Versión nueva')
  const conflicto = otra.waitForEvent('dialog')
  otra.once('dialog', (d) => d.dismiss())
  await otroNombre.fill('Versión obsoleta')
  assert.match((await conflicto).message(), /Ctrl\+S/)
  await otra.reload()
  assert.equal(await otroNombre.inputValue(), 'Versión nueva')
  await p.goto(base)
  await menu.click()
  const borrar = p.getByRole('button', { name: 'Eliminar copia Versión nueva' })
  await borrar.click()
  assert.match(mensajes.pop(), /chat/)
  assert.equal(await borrar.count(), 1)
  confirmar = true
  await borrar.click()
  await borrar.waitFor({ state: 'detached' })
  assert.match(mensajes.pop(), /chat/)
  const aviso = otra.waitForEvent('dialog')
  otra.once('dialog', (d) => d.dismiss())
  await otroNombre.fill('Pestaña desactualizada')
  assert.match((await aviso).message(), /Ctrl\+S/)
  await otra.close()
  await p.goto(antigua)
  await p.getByText(/no está disponible en este navegador/).waitFor()
  assert.equal(await nombre.count(), 0)
  await p.getByText('Volver al editor').click()
  assert.equal(await nombre.inputValue(), 'Borrador nuevo')
  await menu.click()
  await lista.getByText('Portada editada').waitFor()
  assert.equal(await lista.locator('.copy-row').count(), 5)
  assert.deepEqual(mensajes, [])
  assert.deepEqual(errores, [])
  console.log('OK: fallo de guardado, reintento, lista, cancelar y confirmar borrado, otra pestaña y URL ausente')
} finally {
  await server.close()
  await browser.close()
}
