// Tras pnpm run build, ejecutar con node tests/editor-inspector.mjs. Inspector, atajos de la barra y hoja móvil (#444).
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { applyOp, emptyDoc } from '../src/doc.ts'

let doc = { ...emptyDoc(), name: 'Pulso' }
const create = (id, type, props) => (doc = applyOp(doc, { op: 'create', id, type, props }))
create('portada', 'frame', { name: 'Portada', x: 0, y: 0, w: 1440, h: 864, fill: '#2456f5' })
create('onda', 'rect', { name: 'Onda', parent: 'portada', x: 348, y: 132, w: 400, h: 300, fill: '#f4f1ea' })
create('titulo', 'text', { name: 'Título', parent: 'portada', x: 40, y: 40, w: 300, h: 60, text: 'PULSO' })

const browser = await chromium.launch()
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const url = server.resolvedUrls.local[0] + '?debug'
const errores = []

async function open({ width = 1440, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } })
  const p = await ctx.newPage()
  p.setDefaultTimeout(4000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.route('**/api/**', (r) => r.fulfill({ json: r.request().url().includes('/api/health') ? { proveedores: [] } : [] }))
  await p.goto(url)
  await p.evaluate((d) => { localStorage.setItem('trazo.doc', d); localStorage.removeItem('trazo.inspector.plegadas') }, JSON.stringify(doc))
  await p.reload()
  await p.locator('.world [data-node]').first().waitFor()
  return p
}
const select = (p, id) => p.evaluate((i) => window.__trazo.setState({ selection: [i] }), id)
const node = (p, id) => p.evaluate(async (i) => (await window.__trazo.getState()).doc.nodes[i], id)
const sel = (p) => p.evaluate(async () => (await window.__trazo.getState()).selection)
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const section = (p, name) => p.locator('.props section', { has: p.locator('.section-title', { hasText: new RegExp(`^${name}$`) }) })

try {
  // 1 · Plegar una sección: aria-expanded, resumen con sus valores y persistencia tras recargar.
  {
    const p = await open()
    await select(p, 'titulo')
    const texto = section(p, 'Texto')
    const toggle = texto.locator('.section-toggle')
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    assert.ok(await texto.getByRole('combobox', { name: 'Fuente' }).isVisible(), 'Campos visibles desplegada')
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    assert.equal(await texto.getByRole('combobox', { name: 'Fuente' }).count(), 0, 'Plegada no deja campos')
    assert.match(await texto.locator('.section-sum').innerText(), /·/, 'Resumen de valores plegada')
    await p.reload()
    await p.locator('.world [data-node]').first().waitFor()
    await select(p, 'titulo')
    assert.equal(await section(p, 'Texto').locator('.section-toggle').getAttribute('aria-expanded'), 'false', 'Plegado recordado')
    await section(p, 'Texto').locator('.section-toggle').press('Enter')
    assert.equal(await section(p, 'Texto').locator('.section-toggle').getAttribute('aria-expanded'), 'true', 'Se despliega con teclado')
    assert.deepEqual(await sel(p), ['titulo'], 'Intro sobre la cabecera no cambia la selección')
    await p.context().close()
    console.log('Sección plegable OK')
  }

  // 2 · Acciones +/− de cabecera y nombre de la capa.
  {
    const p = await open()
    await select(p, 'onda')
    await btn(p, 'Añadir sombra').click()
    assert.ok((await node(p, 'onda')).shadow, 'Sombra añadida')
    await btn(p, 'Quitar sombra').click()
    assert.ok(!(await node(p, 'onda')).shadow, 'Sombra quitada')
    await btn(p, 'Añadir borde').click()
    assert.equal((await node(p, 'onda')).strokeWidth, 1, 'Borde de 1 px')
    await btn(p, 'Quitar borde').click()
    assert.equal((await node(p, 'onda')).strokeWidth, 0, 'Borde quitado')
    const nombre = p.getByRole('textbox', { name: 'Nombre de la capa' })
    await nombre.fill('Onda grande')
    await nombre.press('Enter')
    assert.equal((await node(p, 'onda')).name, 'Onda grande', 'Renombrar con Intro')
    await nombre.fill('Descartado')
    await nombre.press('Escape')
    assert.equal((await node(p, 'onda')).name, 'Onda grande', 'Esc no guarda')
    assert.equal(await nombre.inputValue(), 'Onda grande', 'Esc restaura el campo')
    assert.deepEqual(await sel(p), ['onda'], 'Esc en el nombre no suelta la selección')
    await nombre.fill('A'.repeat(101))
    await nombre.press('Enter')
    assert.equal((await node(p, 'onda')).name, 'A'.repeat(80))
    await p.evaluate(() => localStorage.setItem('trazo.inspector.plegadas', '{}'))
    await p.reload()
    await p.locator('.world [data-node]').first().waitFor()
    await p.context().close()
    console.log('Acciones de sección y nombre OK')
  }

  // 3 · Intro sobre un botón con un frame seleccionado no baja a sus hijos; el foco con teclado enseña el atajo.
  {
    const p = await open()
    await select(p, 'portada')
    const alinear = btn(p, 'Alinear a la izquierda')
    await p.keyboard.press('Shift')
    await alinear.focus()
    const tip = p.locator('.tip')
    await tip.waitFor()
    assert.match(await tip.innerText(), /Alinear a la izquierda/)
    assert.ok(await tip.locator('kbd').count(), 'El tooltip enseña el atajo')
    await alinear.press('Enter')
    assert.deepEqual(await sel(p), ['portada'], 'Intro pulsa el botón sin seleccionar los hijos')
    await btn(p, 'Voltear en horizontal').focus()
    assert.match(await tip.innerText(), /Voltear en horizontal\s*Mayús\+H/)
    await p.keyboard.press('Escape')
    assert.equal(await tip.count(), 0, 'Una tecla oculta el tooltip')
    await p.context().close()
    console.log('Intro en botones y tooltips de teclado OK')
  }

  // Un clic deja el foco en el botón. Espacio + arrastre debe mover la cámara, nunca el marco.
  {
    const p = await open()
    await select(p, 'portada')
    const snapshot = () => p.evaluate(async () => {
      const { camera, doc, selection, past, future } = await window.__trazo.getState()
      return { camera, edit: { doc, selection, past, future } }
    })
    for (const name of ['Mover', 'Alinear a la izquierda', 'Voltear en horizontal']) {
      const control = btn(p, name)
      await control.click()
      assert.ok(await control.evaluate(el => document.activeElement === el))
      const box = await p.locator('.world [data-node="portada"]').boundingBox()
      const x = Math.round(box.x + box.width * .7), y = Math.round(box.y + box.height * .6)
      const before = await snapshot()
      await p.mouse.move(x, y)
      await p.keyboard.down('Space')
      await p.mouse.down()
      await p.mouse.move(x + 36, y + 22, { steps: 4 })
      await p.mouse.up()
      await p.keyboard.up('Space')
      const after = await snapshot()
      assert.deepEqual(after.edit, before.edit, name + ' → Espacio + arrastre conserva documento e historial')
      assert.equal(after.camera.z, before.camera.z)
      // Los cuatro incrementos de un arrastre sobre una cámara fraccionaria acumulan redondeo.
      assert.ok(Math.abs(after.camera.x - before.camera.x - 36) < 1e-9)
      assert.ok(Math.abs(after.camera.y - before.camera.y - 22) < 1e-9)
    }
    await btn(p, 'Mover').focus()
    await p.keyboard.press('Tab')
    assert.ok(await btn(p, 'Mano').evaluate(el => document.activeElement === el))
    await p.keyboard.press('Space')
    assert.equal(await btn(p, 'Mano').getAttribute('aria-pressed'), 'true')
    await p.context().close()
    console.log('Espacio tras clic y activación desde teclado OK')
  }

  // Un botón deshabilitado recibe pointerdown pero no el foco. Al volver con Tab manda el teclado.
  {
    const p = await open()
    const redo = btn(p, 'Rehacer')
    assert.ok(await redo.isDisabled())
    const box = await redo.boundingBox()
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await p.keyboard.press('Control+a')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('ArrowRight')
    const moved = await node(p, 'portada')
    await p.keyboard.press('Control+z')
    assert.equal((await node(p, 'portada')).x, moved.x - 1)
    assert.ok(await redo.isEnabled())
    await btn(p, 'Deshacer').focus()
    await p.keyboard.press('Tab')
    assert.ok(await redo.evaluate(el => el === document.activeElement))
    await p.keyboard.press('Space')
    assert.deepEqual(await node(p, 'portada'), moved)
    assert.ok(await redo.isDisabled())
    await p.context().close()
    console.log('Rehacer con Tab y Espacio tras un clic deshabilitado OK')
  }

  // Tras pulsar con ratón, un toque de Espacio prepara la mano sin repetir el último clic.
  {
    const p = await open()
    await select(p, 'portada')
    const edit = () => p.evaluate(async () => {
      const { doc, selection, past, future } = await window.__trazo.getState()
      return { doc, selection, past, future, left: document.querySelector('.app').dataset.left }
    })
    await btn(p, 'Voltear en horizontal').click()
    for (const name of ['Voltear en horizontal', 'Deshacer', 'Capas y recursos']) {
      const button = btn(p, name)
      await button.click()
      const before = await edit()
      await p.mouse.move(600, 400)
      await p.keyboard.press('Space')
      assert.deepEqual(await edit(), before, 'Espacio no debe repetir ' + name)
    }
    await p.context().close()
  }

  // El clic en el lienzo cambia de selección antes del blur nativo del inspector.
  {
    const p = await open()
    for (const dest of ['vacío', 'otra capa']) {
      await select(p, 'onda')
      const field = p.getByRole('textbox', { name: 'Nombre de la capa' })
      await field.fill('Renombrada')
      if (dest === 'vacío') await p.locator('.canvas').click({ position: { x: 8, y: 500 } })
      else await p.locator('.world [data-node="titulo"]').click()
      assert.equal((await node(p, 'onda')).name, 'Renombrada', 'Renombrar y pulsar en ' + dest)
      assert.deepEqual(await sel(p), dest === 'vacío' ? [] : ['titulo'])
      await p.keyboard.press('Control+z')
      assert.equal((await node(p, 'onda')).name, 'Onda')
    }
    for (const [name, shortcut] of [['Mover', 'V'], ['Mano', 'H'], ['Iconos', 'Shift+I'], ['Petición a IA', '/'], ['Deshacer', 'Control+Z Meta+Z'], ['Rehacer', 'Control+Shift+Z Meta+Shift+Z']]) {
      assert.equal(await btn(p, name).getAttribute('aria-keyshortcuts'), shortcut)
    }
    await p.context().close()
    console.log('Foco de ratón, renombrado y atajos accesibles OK')
  }

  // 4 · Móvil: la hoja de Archivo conserva exportar, compartir y el nombre del documento.
  {
    const p = await open({ width: 390, height: 844 })
    assert.equal(await p.getByLabel('Nombre del documento').count(), 1, 'Un solo campo de nombre con la hoja cerrada')
    await btn(p, 'Archivo').click()
    for (const name of ['Exportar', 'Compartir', 'Abrir', 'Guardar', 'Copias locales', 'Presentar']) {
      const b = btn(p, name)
      assert.ok(await b.isVisible(), `${name} visible en la hoja`)
      assert.ok((await b.boundingBox()).height >= 44, `${name} con 44 px táctiles`)
    }
    const nombre = p.getByRole('textbox', { name: 'Nombre del documento' })
    assert.equal(await p.getByLabel('Nombre del documento').count(), 1, 'La hoja reutiliza el nombre del documento')
    await nombre.fill('A'.repeat(220))
    assert.equal(await nombre.inputValue(), 'A'.repeat(200))
    await nombre.fill('Pulso móvil')
    await nombre.press('Enter')
    assert.equal((await p.evaluate(async () => (await window.__trazo.getState()).doc.name)), 'Pulso móvil')
    await p.keyboard.press('Escape')
    assert.ok(await btn(p, 'Exportar').isHidden(), 'Esc cierra la hoja')
    await btn(p, 'Archivo').click()
    await p.setViewportSize({ width: 1280, height: 844 })
    await p.waitForTimeout(100)
    assert.equal(await p.getByLabel('Nombre del documento').count(), 1, 'Al ensanchar no quedan dos campos de nombre')
    await p.context().close()
    console.log('Hoja móvil OK')
  }

  assert.deepEqual(errores, [], 'Sin errores de página')
} finally {
  await browser.close()
  await server.close()
}
