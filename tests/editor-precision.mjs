// Cruces entre selección, menú contextual, Solo lienzo y barra de IA.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { defaults, emptyDoc, insertNode } from '../src/doc.ts'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(3500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/api/**', route => route.fulfill({ json: [] }))
  await page.goto(server.resolvedUrls.local[0] + '?debug')
  await page.locator('.canvas').waitFor()
  await page.setViewportSize({ width: 320, height: 568 })
  const prompt = page.locator('.prompt-bar')
  const mode = prompt.locator('.mode-pick > button')
  await mode.click()
  await prompt.getByRole('radio', { name: /Mejorar web/ }).click()
  await page.keyboard.press('Escape')
  assert.equal(await mode.getAttribute('aria-expanded'), 'false')
  const folders = prompt.locator('.folder-pick > button')
  await folders.click()
  await prompt.getByText('No hay carpetas disponibles').waitFor()
  await mode.click()
  assert.equal(await folders.getAttribute('aria-expanded'), 'false')
  await page.keyboard.press('Escape')
  await folders.click()
  await page.keyboard.press('Escape')
  assert.equal(await folders.getAttribute('aria-expanded'), 'false')
  assert.ok(await folders.evaluate(el => document.activeElement === el))
  await page.setViewportSize({ width: 1440, height: 900 })
  let doc = insertNode(emptyDoc(), { ...defaults('frame', 'page'), w: 600, h: 400, x: -40, y: 80 })
  doc = insertNode(doc, { ...defaults('rect', 'one'), parent: 'page', x: 40, y: 70, w: 180, h: 90 })
  doc = insertNode(doc, { ...defaults('rect', 'two'), parent: 'page', x: 256, y: 70, w: 90, h: 90 })
  await page.evaluate(doc => window.__trazo.setState({ doc }), doc)
  const button = name => page.getByRole('button', { name, exact: true })
  const one = page.locator('.world [data-node="one"]')
  const state = () => page.evaluate(async () => {
    const s = await window.__trazo.getState()
    return { doc: s.doc, selection: s.selection, past: s.past.length, future: s.future.length }
  })
  await button('Ajustar todo').click()
  await one.click()
  const original = await state()
  assert.deepEqual(original.selection, ['one'])
  await page.keyboard.down('Alt')
  await page.locator('.world [data-node="two"]').hover()
  const gap = page.locator('svg.overlay').getByText('36', { exact: true })
  await gap.waitFor()
  await page.keyboard.up('Alt')
  await gap.waitFor({ state: 'detached' })
  await one.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Mostrar márgenes al padre' }).click()
  const margins = page.locator('[data-margins] text')
  assert.deepEqual(await margins.allTextContents(), ['40', '380', '70', '240'])
  await button('Solo lienzo').click()
  await button('Ajustar todo').click()
  assert.deepEqual(await margins.allTextContents(), ['40', '380', '70', '240'])
  await one.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Ocultar márgenes al padre' }).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.sel-menu').count(), 0, 'Escape cierra el menú antes de salir de Solo lienzo')
  assert.ok(await button('Mostrar interfaz').isVisible())
  for (const key of ['/', 'Control+k']) {
    await page.keyboard.press(key)
    await page.waitForFunction(() => document.activeElement.matches('.prompt-bar textarea'))
    assert.ok(await page.locator('.topbar').isVisible())
    await page.keyboard.press('Escape')
    await button('Solo lienzo').click()
  }
  await button('Mostrar interfaz').click()
  await page.keyboard.press('Control+p')
  const search = page.locator('.palette input')
  await search.fill('Solo lienzo')
  await search.press('Enter')
  await button('Mostrar interfaz').waitFor()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Diseño y chat').click()
  await page.locator('.panel.right [role=tab]:focus').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.panel.right').waitFor({ state: 'hidden' })
  assert.deepEqual(await state(), original, 'Medir, abrir y cerrar controles conserva la selección y el historial')
  // La búsqueda debe dar prioridad al nombre exacto y mostrar la fila aunque Capas estuviera cerrado.
  await page.evaluate(async () => {
    const { doc } = await window.__trazo.getState()
    const next = structuredClone(doc)
    next.nodes.one.name = 'Caja de la portada'
    next.nodes.two.name = 'Portada'
    for (let i = 0; i < 80; i++) {
      const id = 'copia' + i
      next.nodes[id] = { ...next.nodes.one, id, name: id }
      next.nodes.page.children.push(id)
    }
    await window.__trazo.setState({ doc: next })
  })
  await page.keyboard.press('Control+f')
  await search.fill('portada')
  await search.press('Enter')
  assert.deepEqual((await state()).selection, ['two'])
  await button('Capas y recursos').click()
  await page.waitForFunction(() => {
    const row = document.querySelector('[data-layer="two"]')
    if (!row) return false
    const r = row.getBoundingClientRect()
    return row.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })
  assert.deepEqual(errors, [])
  console.log('OK · medir en el lienzo y recuperar controles y foco')
} finally {
  await browser.close()
  await server.close()
}
