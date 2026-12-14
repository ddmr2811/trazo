// Tras pnpm run build, ejecutar con node tests/editor-navegar.mjs (usa /tmp/pulso422.json si existe).
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { applyOp, duplicate, emptyDoc, updateNode } from '../src/doc.ts'

// Documento real (Pulso) o, sin él, uno equivalente: un frame con un botón anidado.
function pulso() {
  if (existsSync('/tmp/pulso422.json')) return JSON.parse(readFileSync('/tmp/pulso422.json', 'utf8'))
  let d = { ...emptyDoc(), name: 'Pulso' }
  const create = (id, type, props) => (d = applyOp(d, { op: 'create', id, type, props }))
  create('variante-b-9v', 'frame', { name: 'Pulso', x: 0, y: 0, w: 1440, h: 864, fill: '#2456f5' })
  create('b-onda', 'rect', { name: 'Onda', parent: 'variante-b-9v', x: 348, y: 132, w: 732, h: 600 })
  create('b-boton', 'frame', { name: 'Botón', parent: 'variante-b-9v', x: 1152, y: 722, w: 231, h: 69 })
  create('b-entradas', 'text', { name: 'Entradas', parent: 'b-boton', x: 28, y: 20, w: 146, h: 26, text: 'Entradas' })
  create('b-flecha', 'rect', { name: 'Flecha', parent: 'b-boton', x: 175, y: 22, w: 25, h: 25 })
  return d
}
const base = pulso()
// Tres frames en fila para navegar entre ellos.
let tres = base
for (const [k, name] of [[1, 'Interior'], [2, 'Cierre']]) {
  const r = duplicate(tres, 'variante-b-9v')
  tres = updateNode(r.doc, r.id, { name, x: 1600 * k, y: 0 })
}

const browser = await chromium.launch()
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const url = server.resolvedUrls.local[0] + '?debug'
const errores = []
// SOLO=2,3 ejecuta solo esos bloques (útil para comprobar una regresión concreta).
const solo = process.env.SOLO?.split(',').map(Number)
const toca = (n) => !solo || solo.includes(n)

async function open(doc, { width = 1440, height = 900, touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch })
  const p = await ctx.newPage()
  p.setDefaultTimeout(4000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.route('**/api/**', (r) => r.fulfill({ json: r.request().url().includes('/api/health') ? { proveedores: [] } : [] }))
  await p.goto(url)
  await p.evaluate((d) => localStorage.setItem('trazo.doc', d), JSON.stringify(doc))
  await p.reload()
  await p.locator('.world [data-node]').first().waitFor()
  await p.waitForTimeout(150)
  return p
}
const state = (p) => p.evaluate(async () => {
  const s = await window.__trazo.getState()
  return { doc: JSON.stringify(s.doc), past: s.past.length, sel: s.selection, cam: s.camera }
})
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const focused = (p) => p.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent)
/** Desfase del centro del frame respecto al centro del lienzo, en píxeles de pantalla. */
async function offset(p, id = 'variante-b-9v') {
  const c = await p.locator('.canvas').boundingBox()
  const f = await p.locator(`.world [data-node="${id}"]`).first().boundingBox()
  return { x: f.x + f.width / 2 - (c.x + c.width / 2), y: f.y + f.height / 2 - (c.y + c.height / 2) }
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} frente a ${b}`)

try {
  // 1 · A 1024: Capas abierta, inspector plegado y a un clic. El centro real se conserva al abrirlo.
  if (toca(1)) {
    const p = await open(base, { width: 1024, height: 768 })
    assert.ok(await p.locator('.panel.left').isVisible(), 'Capas abierta a 1024')
    assert.ok(await p.locator('.panel.right').isHidden(), 'Inspector plegado a 1024')
    const o0 = await offset(p)
    await btn(p, 'Diseño y chat').click()
    assert.ok(await p.locator('.panel.right').isVisible(), 'Inspector abierto con un clic')
    const o1 = await offset(p)
    near(o1.x, o0.x, 1.5, 'Centro al abrir el inspector'); near(o1.y, o0.y, 1.5, 'Centro vertical')
    await p.context().close()
    console.log('1024: paneles por defecto y centro al abrir OK')
  }

  // 2 · P2 #422: redimensionar la ventana y luego plegar un panel no desplaza la obra.
  if (toca(2)) {
    const p = await open(base, { width: 1440, height: 900 })
    const o0 = await offset(p)
    await p.setViewportSize({ width: 1100, height: 900 })
    await p.waitForTimeout(100)
    near((await offset(p)).x, o0.x, 1.5, 'Centro tras redimensionar')
    await btn(p, 'Capas y recursos').click()
    await p.waitForTimeout(100)
    const o1 = await offset(p)
    near(o1.x, o0.x, 1.5, 'Centro tras redimensionar y plegar'); near(o1.y, o0.y, 1.5, 'Centro vertical tras plegar')
    await btn(p, 'Capas y recursos').click()
    await p.setViewportSize({ width: 1300, height: 760 })
    await p.waitForTimeout(100)
    const o2 = await offset(p)
    near(o2.x, o0.x, 1.5, 'Centro tras ensanchar'); near(o2.y, o0.y, 1.5, 'Centro tras cambiar el alto')
    await p.context().close()
    console.log('Centro real tras resize y plegado OK')
  }

  // 3 · Pellizco con dos dedos: zoom centrado entre ellos, sin tocar el documento ni el historial.
  if (toca(3)) {
    const p = await open(base, { width: 1024, height: 768, touch: true })
    const cdp = await p.context().newCDPSession(p)
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
    const onda = await p.locator('.world [data-node="b-onda"]').first().boundingBox()
    const a = { x: Math.round(onda.x + onda.width * 0.4), y: Math.round(onda.y + onda.height * 0.5) }
    const before = await state(p)
    const canvas = await p.locator('.canvas').boundingBox()
    // El primer dedo empieza a arrastrar la capa; al llegar el segundo, el arrastre se deshace.
    await touch('touchStart', [{ x: a.x, y: a.y, id: 1 }])
    await touch('touchMove', [{ x: a.x + 30, y: a.y + 10, id: 1 }])
    assert.ok((await state(p)).doc !== before.doc, 'El primer dedo mueve la capa')
    const b = { x: a.x + 120, y: a.y + 40 }
    await touch('touchStart', [{ x: a.x + 30, y: a.y + 10, id: 1 }, { x: b.x, y: b.y, id: 2 }])
    const mid0 = { x: (a.x + 30 + b.x) / 2, y: (a.y + 10 + b.y) / 2 }
    const mid1 = { x: mid0.x - 20, y: mid0.y + 15 }
    const half = { x: (b.x - a.x - 30) / 2, y: (b.y - a.y - 10) / 2 }
    for (const k of [1.2, 1.5, 2]) {
      await touch('touchMove', [{ x: mid1.x - half.x * k, y: mid1.y - half.y * k, id: 1 }, { x: mid1.x + half.x * k, y: mid1.y + half.y * k, id: 2 }])
    }
    const during = await state(p)
    await touch('touchEnd', [])
    const after = await state(p)
    assert.ok(after.doc === before.doc, 'El pellizco no cambia el documento')
    assert.equal(after.past, before.past, 'Ni crea historial')
    assert.deepEqual(after.sel, before.sel, 'Ni cambia la selección')
    near(after.cam.z / before.cam.z, 2, 0.02, 'Zoom proporcional a la separación de los dedos')
    // El punto del lienzo que estaba entre los dedos sigue entre los dedos.
    const wx = (mid0.x - canvas.x - before.cam.x) / before.cam.z, wy = (mid0.y - canvas.y - before.cam.y) / before.cam.z
    near(wx * during.cam.z + during.cam.x + canvas.x, mid1.x, 1, 'Ancla horizontal del pellizco')
    near(wy * during.cam.z + during.cam.y + canvas.y, mid1.y, 1, 'Ancla vertical del pellizco')
    // Un toque cancelado por el sistema a mitad de arrastre deja todo como estaba.
    const o = await p.locator('.world [data-node="b-onda"]').first().boundingBox()
    const c = { x: Math.round(o.x + o.width / 2), y: Math.round(o.y + o.height / 2) }
    await touch('touchStart', [{ x: c.x, y: c.y, id: 3 }])
    await touch('touchMove', [{ x: c.x + 40, y: c.y + 20, id: 3 }])
    await touch('touchCancel', [])
    const cancelled = await state(p)
    assert.ok(cancelled.doc === before.doc, 'touchcancel deshace el arrastre')
    assert.equal(cancelled.past, before.past, 'touchcancel no deja historial')
    // Un paso de IA puede llegar entre dedos. El pellizco no debe revertirlo.
    await p.evaluate(() => window.__trazo.setState({ aiBusy: true }))
    await touch('touchStart', [{ ...a, id: 4 }])
    await p.evaluate(async () => {
      const { doc } = await window.__trazo.getState()
      await window.__trazo.setState({ doc: { ...doc, name: 'Paso en curso' } })
    })
    await touch('touchStart', [{ ...a, id: 4 }, { ...b, id: 5 }])
    await touch('touchEnd', [])
    assert.equal(JSON.parse((await state(p)).doc).name, 'Paso en curso', 'Conservar el paso recibido entre dedos')
    await p.context().close()
    console.log('Pellizco centrado y cancelación táctil OK')
  }

  // 4 · Pánico con ratón: Escape a mitad de arrastre lo deshace sin historial.
  if (toca(4)) {
    const p = await open(base, { width: 1440, height: 900 })
    const o = await p.locator('.world [data-node="b-onda"]').first().boundingBox()
    const before = await state(p)
    await p.mouse.move(o.x + o.width / 2, o.y + o.height / 2)
    await p.mouse.down()
    await p.mouse.move(o.x + o.width / 2 + 80, o.y + o.height / 2 + 30, { steps: 4 })
    assert.ok((await state(p)).doc !== before.doc, 'El gesto llega a mover la capa')
    await p.keyboard.press('Escape')
    await p.mouse.up()
    const after = await state(p)
    assert.ok(after.doc === before.doc, 'Escape deshace el arrastre')
    assert.equal(after.past, before.past, 'Escape no deja historial')
    assert.deepEqual(after.sel, before.sel, 'Escape devuelve la selección de antes')
    await p.context().close()
    console.log('Escape durante arrastre OK')
  }

  // 5 · Navegar entre frames con botones y teclado sin perder la selección; ajustar todo.
  if (toca(5)) {
    const p = await open(tres, { width: 1440, height: 900 })
    const count = p.locator('.view-count')
    await count.waitFor()
    assert.equal(await count.textContent(), '2/3', 'Ajustar todo deja el frame central como actual')
    // Un cambio de ancho durante el viaje no debe quedar anulado por el siguiente fotograma.
    await p.keyboard.press('n')
    await btn(p, 'Capas y recursos').click()
    await p.waitForTimeout(350)
    near((await offset(p, tres.root.find(id => tres.nodes[id].name === 'Cierre'))).x, 0, 1, 'Frame centrado al plegar durante el viaje')
    await btn(p, 'Capas y recursos').click()
    await p.keyboard.press('Control+f')
    await p.keyboard.type('Flecha')
    await p.keyboard.press('Enter')
    const sel = (await state(p)).sel
    assert.equal(sel.length, 1)
    await p.waitForFunction(() => document.querySelector('.view-count')?.textContent === '1/3')
    await p.keyboard.press('n')
    await p.waitForFunction(() => document.querySelector('.view-count')?.textContent === '2/3')
    await p.keyboard.press('n')
    await p.waitForFunction(() => document.querySelector('.view-count')?.textContent === '3/3')
    assert.ok(await btn(p, 'Frame siguiente').isDisabled(), 'Sin siguiente en el último')
    await p.keyboard.press('Shift+N')
    await p.waitForFunction(() => document.querySelector('.view-count')?.textContent === '2/3')
    await btn(p, 'Frame anterior').click()
    await p.waitForFunction(() => document.querySelector('.view-count')?.textContent === '1/3')
    assert.ok(await btn(p, 'Frame anterior').isDisabled(), 'Sin anterior en el primero')
    assert.match(await p.locator('.view-name').textContent(), /Pulso/)
    assert.deepEqual((await state(p)).sel, sel, 'La selección se conserva al navegar')
    await btn(p, 'Ajustar todo').click()
    await p.waitForTimeout(400)
    const c = await p.locator('.canvas').boundingBox()
    for (const f of await p.locator('.world > [data-node]').all()) {
      const b = await f.boundingBox()
      assert.ok(b.x >= c.x && b.x + b.width <= c.x + c.width, 'Ajustar todo enseña todos los frames')
    }
    // Dos filas: el centro de la pantalla completa queda sobre el segundo frame,
    // aunque la vista útil por encima de la petición esté centrada en el primero.
    const rows = { ...tres, root: tres.root.slice(0, 2) }
    const stacked = updateNode(updateNode(rows, rows.root[0], { h: 400 }), rows.root[1], { x: 0, y: 464, h: 400 })
    await p.setViewportSize({ width: 390, height: 844 })
    await p.evaluate((d) => localStorage.setItem('trazo.doc', d), JSON.stringify(stacked))
    await p.reload()
    await p.locator('.view-count').waitFor()
    await p.keyboard.press('Control+f')
    await p.locator('.palette input').fill('Pulso')
    await p.keyboard.press('Enter')
    await p.waitForFunction(() => document.querySelector('.view-count')?.textContent === '1/2')
    await btn(p, 'Frame siguiente').click()
    await p.waitForFunction(() => document.querySelector('.view-count')?.textContent === '2/2')
    // Con un solo frame no hay anterior ni siguiente.
    await p.evaluate((d) => localStorage.setItem('trazo.doc', d), JSON.stringify(base))
    await p.reload()
    await btn(p, 'Ajustar todo').waitFor()
    assert.equal(await btn(p, 'Frame siguiente').count(), 0)
    await p.context().close()
    // El modo de pantalla completa usa otra ventana y su propio contador.
    const presentation = await open(tres)
    await presentation.keyboard.press('Control+Alt+Enter')
    await presentation.locator('.slide-bar').waitFor()
    await presentation.keyboard.press('n')
    assert.equal(await presentation.locator('.slide-bar span').textContent(), '2 / 3')
    await presentation.keyboard.press('Shift+n')
    assert.equal(await presentation.locator('.slide-bar span').textContent(), '1 / 3')
    await presentation.keyboard.press('Escape')
    await presentation.locator('.slide-bar').waitFor({ state: 'hidden' })
    await presentation.context().close()
    console.log('Navegación entre frames OK')
  }

  // 6 · Árbol de capas: plegado, búsqueda, teclado, selección desde fuera y acciones contextuales.
  if (toca(6)) {
    const p = await open(base, { width: 1440, height: 900 })
    const row = (name) => p.getByRole('treeitem', { name, exact: true })
    assert.equal(await row('Pulso').getAttribute('aria-expanded'), 'true')
    const original = await state(p)
    await row('Onda').click()
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('Shift+ArrowRight')
    assert.deepEqual((await state(p)).sel, ['b-onda'])
    await row('Pulso').click()
    await p.keyboard.press('ArrowLeft')
    await p.keyboard.press('ArrowLeft')
    await p.keyboard.press('Shift+ArrowLeft')
    assert.equal(await row('Pulso').getAttribute('aria-expanded'), 'false')
    const afterArrows = await state(p)
    assert.equal(afterArrows.past, original.past, 'Las flechas en los extremos del árbol no crean historial')
    assert.ok(afterArrows.doc === original.doc, 'Navegar por Capas no mueve objetos')
    await p.keyboard.press('ArrowRight')
    assert.equal(await row('Botón').getAttribute('aria-expanded'), 'false')
    assert.equal(await row('Flecha').count(), 0, 'Lo anidado empieza plegado')
    const search = p.getByRole('searchbox', { name: 'Buscar capas' })
    await search.fill('flech')
    await row('Flecha').waitFor()
    assert.equal(await p.getByRole('treeitem').count(), 3, 'Coincidencia con su camino')
    await p.locator('.layer-search .sr-only').filter({ hasText: '1 capa' }).waitFor()
    await search.press('Escape')
    assert.equal(await search.inputValue(), '')
    assert.equal(await row('Flecha').count(), 0)
    // Seleccionar desde fuera del árbol despliega el camino y marca la fila.
    await search.blur()
    await p.keyboard.press('Control+f')
    await p.keyboard.type('Flecha')
    await p.keyboard.press('Enter')
    await row('Flecha').waitFor()
    assert.equal(await row('Flecha').getAttribute('aria-selected'), 'true')
    assert.ok(await row('Flecha').isVisible())
    // Teclado: izquierda sube al padre, izquierda pliega, derecha despliega, abajo baja.
    await row('Flecha').click()
    await p.keyboard.press('ArrowLeft')
    assert.deepEqual((await state(p)).sel, ['b-boton'])
    assert.equal(await focused(p), 'Botón')
    await p.keyboard.press('ArrowLeft')
    assert.equal(await row('Botón').getAttribute('aria-expanded'), 'false')
    await p.keyboard.press('ArrowRight')
    assert.equal(await row('Botón').getAttribute('aria-expanded'), 'true')
    await p.keyboard.press('ArrowDown')
    assert.deepEqual((await state(p)).sel, ['b-flecha'])
    // Menú de la selección: subir al padre, duplicar y editar con IA.
    await row('Flecha').click({ button: 'right' })
    const menu = p.getByRole('menu')
    await menu.waitFor()
    assert.equal(await focused(p), 'Encuadrar')
    await p.keyboard.press('Escape')
    assert.equal(await menu.count(), 0)
    assert.equal(await focused(p), 'Flecha', 'El foco vuelve a la fila')
    await p.keyboard.press('Shift+F10')
    await p.getByRole('menuitem', { name: /Seleccionar el padre/ }).click()
    assert.deepEqual((await state(p)).sel, ['b-boton'])
    const past = (await state(p)).past
    await row('Botón').click({ button: 'right' })
    await p.getByRole('menuitem', { name: /Duplicar/ }).click()
    assert.equal((await state(p)).past, past + 1)
    assert.equal(await p.getByRole('treeitem', { name: 'Botón', exact: true }).count(), 2)
    await btn(p, 'Petición a IA').click()
    assert.ok(await p.locator('.prompt-bar').isHidden())
    await p.getByRole('treeitem', { name: 'Botón', exact: true }).first().click({ button: 'right' })
    await p.getByRole('menuitem', { name: /Editar con IA/ }).click()
    await p.waitForFunction(() => document.activeElement?.matches('.prompt-bar textarea'))
    // Clic derecho en el lienzo: también abre las acciones de lo que hay debajo.
    await p.locator('.prompt-bar textarea').blur()
    await p.keyboard.press('Shift+Digit1')
    const o = await p.locator('.world [data-node="b-onda"]').first().boundingBox()
    await p.mouse.click(o.x + o.width / 2, o.y + o.height / 2, { button: 'right' })
    await menu.waitFor()
    assert.match(await menu.getAttribute('aria-label'), /Onda/)
    await p.keyboard.press('Escape')
    await p.context().close()
    console.log('Árbol de capas y acciones OK')
  }

  // 7 · Comando de paleta «Pedir a Claude» con la barra plegada; Escape en Imagen.
  if (toca(7)) {
    const p = await open(base, { width: 1024, height: 768 })
    await btn(p, 'Petición a IA').click()
    assert.ok(await p.locator('.prompt-bar').isHidden())
    await p.keyboard.press('Control+p')
    await p.keyboard.type('Pedir a Claude')
    await p.keyboard.press('Enter')
    await p.waitForFunction(() => document.activeElement?.matches('.prompt-bar textarea'))
    assert.ok(await p.locator('.prompt-bar').isVisible())
    await btn(p, 'Imagen').click()
    const input = p.getByRole('textbox', { name: 'URL de la imagen' })
    await input.waitFor()
    assert.equal(await focused(p), 'URL de la imagen')
    await p.keyboard.press('Escape')
    assert.equal(await input.count(), 0, 'Escape cierra Imagen desde su campo')
    assert.equal(await focused(p), 'Imagen')
    await p.context().close()
    console.log('Paleta «Pedir a Claude» y Escape en Imagen OK')
  }

  // 8 · Cajones en pantallas estrechas: el foco entra al abrir y vuelve al botón al cerrar.
  for (const width of toca(8) ? [768, 390] : []) {
    const p = await open(base, { width, height: 800 })
    await p.evaluate(() => window.__trazo.setState({ selection: ['b-onda'] }))
    const y = async () => JSON.parse((await state(p)).doc).nodes['b-onda'].y
    const before = await state(p)
    await btn(p, 'Capas y recursos').click()
    await p.waitForFunction(() => document.activeElement?.matches('.panel.left [role=tab]'))
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('ArrowRight')
    assert.ok((await state(p)).doc === before.doc, 'Las flechas en las pestañas no mueven la selección')
    assert.equal((await state(p)).past, before.past, 'Las flechas en las pestañas no crean historial')
    const search = p.getByRole('searchbox', { name: 'Buscar capas' })
    await search.fill('a')
    await search.press('Escape')
    assert.equal(await search.inputValue(), '')
    assert.ok(await p.locator('.panel.left').isVisible())
    await p.keyboard.press('Escape')
    assert.ok(await p.locator('.panel.left').isHidden())
    assert.equal(await focused(p), 'Capas y recursos')
    await p.locator('.canvas').click({ position: { x: 5, y: 5 } })
    await p.evaluate(() => window.__trazo.setState({ selection: ['b-onda'] }))
    const y0 = await y()
    await p.keyboard.press('ArrowDown')
    assert.equal(await y(), y0 + 1, 'Con el foco en el lienzo, ↓ sigue moviendo la selección')
    assert.equal((await state(p)).past, before.past + 1)
    await btn(p, 'Diseño y chat').click()
    await p.waitForFunction(() => document.activeElement?.matches('.panel.right [role=tab]'))
    await p.locator('.drawer-back').click({ position: { x: 5, y: 5 } })
    assert.ok(await p.locator('.panel.right').isHidden())
    assert.equal(await focused(p), 'Diseño y chat')
    await p.context().close()
    console.log(width, 'foco de cajones OK')
  }
  assert.deepEqual(errores, [])
} finally {
  await browser.close()
  await server.close()
}
