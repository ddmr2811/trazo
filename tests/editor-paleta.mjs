// Tras pesado pnpm run build, ejecutar con pesado node tests/editor-paleta.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { applyOp, emptyDoc, gotoPage } from '../src/doc.ts'

let doc = emptyDoc()
for (let n = 0; n < 30; n++) {
  doc = applyOp(doc, { op: 'create', id: 'item-' + n, type: 'rect', props: { name: 'Botón ' + n, x: n * 120 } })
}
const browser = await chromium.launch()
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  for (const [width, height] of [[320, 568], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height } })
    page.setDefaultTimeout(4000)
    await page.route('**/api/**', r => r.fulfill({ json: r.request().url().includes('/api/health') ? { proveedores: [] } : [] }))
    await page.addInitScript(d => localStorage.setItem('trazo.doc', JSON.stringify(d)), doc)
    await page.goto(server.resolvedUrls.local[0] + '?debug')
    await page.locator('.world [data-node]').first().waitFor()
    const state = () => page.evaluate(async () => {
      const { doc, selection, past } = await window.__trazo.getState()
      return { doc, selection, history: past.length }
    })
    const before = await state()
    const press = key => page.keyboard.press(key)
    await press('Control+p')
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    for (let n = 0; n < 16; n++) await press('ArrowDown')
    const capture = async name => {
      if (process.env.CAPTURAS) await page.screenshot({ path: process.env.CAPTURAS + '-' + width + '-' + name + '.png' })
    }
    await capture('comandos')
    const visible = () => dialog.evaluate(el => {
      const list = el.querySelector('ul').getBoundingClientRect()
      const row = el.querySelector('li.on').getBoundingClientRect()
      return row.top >= list.top && row.bottom <= list.bottom && row.bottom <= innerHeight
    })
    assert.ok(await visible(), 'Comando activo fuera de vista')
    const input = dialog.getByRole('combobox')
    const active = dialog.getByRole('option', { selected: true })
    const list = dialog.getByRole('listbox')
    assert.equal(await input.getAttribute('aria-controls'), await list.getAttribute('id'))
    for (let n = 0; n < 16; n++) await press('ArrowUp')
    assert.ok(await visible())
    await list.getByRole('option').nth(2).hover()
    await input.fill('alinear')
    assert.equal(await active.getAttribute('id'), await list.getByRole('option').first().getAttribute('id'))
    await input.fill('zzzxyz')
    await press('ArrowDown')
    await press('Enter')
    assert.equal(await input.getAttribute('aria-activedescendant'), null)
    await capture('vacio')
    await input.fill('buscar capas')
    await press('Enter')
    await page.getByRole('dialog', { name: 'Buscar capas' }).waitFor()
    await press('Escape')
    await press('Control+f')
    await input.fill('boton')
    for (let n = 0; n < 21; n++) await press('ArrowDown')
    assert.ok(await visible())
    assert.equal(await input.getAttribute('aria-activedescendant'), await active.getAttribute('id'))
    assert.equal(await active.innerText(), 'Botón 21')
    assert.ok(await input.evaluate(el => el === document.activeElement))
    await capture('capas')
    await press('Enter')
    assert.deepEqual(await state(), { ...before, selection: ['item-21'] })
    // Limitar la búsqueda a la página activa antes de recortar la lista.
    let multi = gotoPage(before.doc, 'otros', 'Otros')
    for (let i = 0; i < 301; i++) {
      multi = applyOp(multi, { op: 'create', id: 'foreign-' + i, type: 'rect', props: { name: 'Otro botón ' + i } })
    }
    multi = gotoPage(multi, 'pagina-1')
    multi = applyOp(multi, { op: 'create', id: 'local', type: 'rect', props: { name: 'Otro botón local' } })
    await page.evaluate(doc => window.__trazo.setState({ doc, selection: [] }), multi)
    const snapshot = await state()
    await press('Control+f')
    await input.fill('Otro botón')
    assert.deepEqual(await list.getByRole('option').allTextContents(), ['Otro botón local'])
    await input.fill('Otro botón 12')
    assert.equal(await list.getByRole('option').count(), 0)
    await press('Enter')
    assert.ok(await dialog.isVisible())
    await press('Escape')
    assert.deepEqual(await state(), snapshot)
    if (width < 980) await page.getByRole('button', { name: 'Capas y recursos' }).click()
    const layers = page.getByPlaceholder('Buscar capas')
    await layers.fill('Otro botón')
    await page.locator('[data-layer="local"]').waitFor()
    assert.equal(await page.locator('.panel.left [aria-live]').innerText(), '1 capa')
    await layers.fill('Otro botón 12')
    assert.equal(await page.locator('.panel.left [aria-live]').innerText(), 'Nada coincide')
    assert.equal(await page.locator('#layer-tree [data-layer]').count(), 0)
    assert.deepEqual(await state(), snapshot)
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
