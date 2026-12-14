import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { docSchema } from '../shared/ops.ts'
import { defaults, emptyDoc, gotoPage, insertNode } from '../src/doc.ts'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch()
const errors = []
async function open(width, query = '') {
  const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width < 600, reducedMotion: 'reduce' })
  page.on('pageerror', e => errors.push(e.stack))
  page.setDefaultTimeout(3500)
  await page.route('**/api/**', r => r.fulfill({ json: r.request().url().endsWith('/config') ? { embedOrigins: [] } : r.request().url().includes('/health') ? { proveedores: [] } : [] }))
  await page.goto(server.resolvedUrls.local[0] + '?debug' + query)
  await page.locator('.canvas').waitFor()
  return page
}
const state = p => p.evaluate(() => window.__trazo.getState())
const button = (p, name) => p.getByRole('button', { name, exact: true })
async function frame(p, w, h, count) {
  await p.waitForFunction(async n => (await window.__trazo.getState()).doc.root.length === n, count)
  const s = await state(p)
  const id = s.doc.root.at(-1)
  assert.deepEqual(s.selection, [id])
  assert.equal(s.past.length, count)
  const node = s.doc.nodes[id]
  assert.deepEqual([node.type, node.w, node.h], ['frame', w, h])
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())))
  const box = await p.locator(`.world [data-node="${id}"]`).first().boundingBox()
  const canvas = await p.locator('.canvas').boundingBox()
  const nav = await p.locator('.view-nav').boundingBox()
  assert.ok(box.y - nav.y - nav.height >= 30, 'El título y las cotas del marco quedan fuera de la navegación')
  assert.ok(Math.abs(box.x + box.width / 2 - canvas.x - canvas.width / 2) < 2)
  assert.ok(box.y >= canvas.y && box.y + box.height <= (await p.locator('.prompt-bar').boundingBox()).y)
  return node
}
try {
  const p = await open(1440)
  const picker = p.locator('.studio-picker')
  await picker.getByRole('button', { name: /^Web/ }).click()
  const first = await frame(p, 1440, 1024, 1)
  await p.keyboard.press('f')
  await p.getByLabel('Ancho en píxeles').fill('512')
  await p.getByLabel('Alto en píxeles').fill('768')
  await button(p, 'Crear marco').click()
  const second = await frame(p, 512, 768, 2)
  assert.ok(second.x > first.x + first.w)
  await p.keyboard.press('Control+z')
  assert.deepEqual((await state(p)).doc.root, [first.id])
  await p.keyboard.press('Control+Shift+z')
  assert.deepEqual((await state(p)).doc.nodes[second.id], second)
  await p.keyboard.press('Control+z')
  assert.deepEqual((await state(p)).doc.root, [first.id])
  await button(p, 'Diseño y chat').click()
  const prompt = p.locator('.prompt-bar textarea')
  await prompt.fill('Borrador intacto')
  await p.keyboard.press('Control+Backslash')
  assert.ok(await prompt.isVisible())
  await prompt.blur()
  await p.keyboard.press('Control+Backslash')
  await p.locator('.topbar').waitFor({ state: 'hidden' })
  assert.equal(await p.locator('.panel:visible, .prompt-bar:visible').count(), 0)
  const zoom = (await state(p)).camera.z
  await button(p, 'Ajustar todo').click()
  assert.ok((await state(p)).camera.z > zoom)
  await p.keyboard.press('Control+a')
  await p.keyboard.press('ArrowRight')
  assert.equal((await state(p)).doc.nodes[first.id].x, first.x + 1)
  await p.keyboard.press('Escape')
  await prompt.waitFor()
  assert.deepEqual((await state(p)).selection, [first.id])
  assert.equal(await prompt.inputValue(), 'Borrador intacto')
  assert.ok(await p.locator('.panel.left').isVisible() && await p.locator('.panel.right').isHidden())
  await p.evaluate(() => window.__trazo.setState({ aiBusy: true }))
  await p.keyboard.press('Control+Backslash')
  assert.ok(await p.locator('.topbar').isVisible())
  await p.evaluate(async () => {
    const { embed } = await window.__trazo.getState()
    await window.__trazo.setState({ aiBusy: false, embed: { ...embed, readOnly: true }, tool: 'frame' })
  })
  await p.keyboard.press('Control+Backslash')
  assert.equal(await p.locator('.studio-picker, .studio-toggle').count(), 0)
  assert.ok(await p.locator('.topbar').isVisible())
  await p.close()

  const m = await open(360)
  await button(m, 'Cerrar formatos').tap()
  await button(m, 'Solo lienzo').tap()
  await button(m, 'Mostrar interfaz').tap()
  assert.ok(await m.locator('.studio-picker').isHidden())
  await m.keyboard.press('f')
  await m.locator('.studio-picker').getByRole('button', { name: /^Móvil/ }).tap()
  await frame(m, 390, 844, 1)
  await button(m, 'Solo lienzo').tap()
  await button(m, 'Mostrar interfaz').tap()
  assert.ok(await m.locator('.topbar').isVisible())
  await m.keyboard.press('Control+z')
  assert.equal((await state(m)).doc.root.length, 0)
  await m.keyboard.press('f')
  await m.mouse.move(40, 390)
  await m.mouse.down()
  await m.mouse.move(190, 490, { steps: 4 })
  await m.mouse.up()
  assert.equal((await state(m)).doc.root.length, 1)
  const existing = (await state(m)).doc
  const id = existing.root[0]
  existing.nodes[id].rotation = 90
  existing.nodes[id].h = 1200
  await m.evaluate(doc => window.__trazo.setState({ doc }), existing)
  await m.keyboard.press('f')
  await m.locator('.studio-picker').getByRole('button', { name: /^Cartel/ }).tap()
  const poster = await frame(m, 1080, 1620, 2)
  assert.ok(poster.x > existing.nodes[id].x + (existing.nodes[id].w + 1200) / 2)
  await m.close()
  // Otra página puede tener contenido lejano. No debe desplazar el marco ni invalidar el archivo.
  const pages = await open(1024)
  let doc = insertNode(emptyDoc(), { ...defaults('frame', 'far'), x: 100000, y: -4000 })
  doc = gotoPage(doc, 'segunda')
  doc = insertNode(doc, { ...defaults('frame', 'local'), x: 0, y: 120, w: 600 })
  await pages.evaluate(doc => window.__trazo.setState({ doc }), doc)
  const add = async () => {
    await pages.keyboard.press('f')
    await pages.locator('.studio-picker').getByRole('button', { name: /^Web/ }).click()
    const { doc, selection } = await state(pages)
    docSchema.parse(doc)
    return doc.nodes[selection[0]]
  }
  const local = await add()
  assert.deepEqual([local.x, local.y], [696, 120])
  await pages.evaluate(doc => window.__trazo.setState({ doc, selection: [] }), gotoPage(doc, 'pagina-1'))
  const next = await add()
  assert.ok(next.x + next.w < 100000 || next.y >= -3700)
  await pages.close()
  const embed = await open(1024, '&incrustado=1')
  await embed.keyboard.press('Control+Backslash')
  assert.equal(await embed.locator('.studio-picker, .studio-toggle').count(), 0)
  assert.ok(await embed.locator('.topbar').isVisible())
  assert.deepEqual(errors, [])
  console.log('OK · Marcos y Solo lienzo')
} finally {
  await browser.close()
  await server.close()
}
