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
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Diseño y chat').click()
  await page.locator('.panel.right [role=tab]:focus').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.panel.right').waitFor({ state: 'hidden' })
  assert.deepEqual(await state(), original, 'Medir, abrir y cerrar controles conserva la selección y el historial')
  assert.deepEqual(errors, [])
  console.log('OK · medir en el lienzo y recuperar controles y foco')
} finally {
  await browser.close()
  await server.close()
}
