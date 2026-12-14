// Tras pnpm run build, ejecutar con node tests/variantes-detener.mjs.
// P1 #438: Variantes → Detener mientras se eligen direcciones colgaba la pestaña (drain sin fin).
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { applyOp, emptyDoc } from '../src/doc.ts'

// Si la pestaña se cuelga, la prueba falla en vez de quedarse esperando.
const watchdog = setTimeout(() => { console.error('FALLO: la prueba superó 90 s (¿pestaña colgada?)'); process.exit(1) }, 90_000)

let base = { ...emptyDoc(), name: 'Pulso' }
const create = (id, type, props) => (base = applyOp(base, { op: 'create', id, type, props }))
create('variante-b-9v', 'frame', { name: 'Pulso', x: 0, y: 0, w: 1440, h: 864, fill: '#2456f5' })
create('b-onda', 'rect', { name: 'Onda', parent: 'variante-b-9v', x: 348, y: 132, w: 732, h: 600 })
create('b-tipo', 'text', { name: 'Título', parent: 'variante-b-9v', x: 80, y: 80, w: 600, h: 80, text: 'Pulso' })

const browser = await chromium.launch()
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const url = server.resolvedUrls.local[0] + '?debug'
const errores = []

const within = (promise, ms, what) => Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what}: sin respuesta en ${ms} ms`)), ms))])

async function open({ speed = '1', width = 1440, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } })
  const p = await ctx.newPage()
  p.setDefaultTimeout(4000)
  p.on('pageerror', (e) => errores.push(e.message))
  const gate = { release: () => {}, requests: { direcciones: 0, ai: 0 } }
  gate.held = new Promise((r) => (gate.release = r))
  await p.route('**/api/**', async (r) => {
    const path = new URL(r.request().url()).pathname
    // Una petición cancelada ya no se puede responder: se ignora.
    const reply = (o) => r.fulfill(o).catch(() => {})
    if (path === '/api/direcciones') { gate.requests.direcciones++; await gate.held; return reply({ status: 503 }) }
    if (path === '/api/ai') { gate.requests.ai++; return reply({ status: 500, json: { error: 'sin modelo' } }) }
    return reply({ json: path === '/api/health' ? { proveedores: [] } : [] })
  })
  await p.goto(url)
  await p.evaluate(([d, s]) => { localStorage.setItem('trazo.doc', d); localStorage.setItem('trazo.speed', s) }, [JSON.stringify(base), speed])
  await p.reload()
  await p.locator('.world [data-node="variante-b-9v"]').waitFor()
  return { p, gate }
}
const state = (p) => within(p.evaluate(async () => {
  const s = await window.__trazo.getState()
  const t = s.turns[s.turns.length - 1]
  return { doc: JSON.stringify(s.doc), past: s.past.map((d) => JSON.stringify(d)), busy: s.aiBusy, speed: s.speed, sel: s.selection, targets: s.agentTargets.length,
    turn: t && { status: t.status, error: t.error, steps: t.steps.map((st) => st.status) } }
}), 5000, 'Estado del editor')
const select = (p, ids) => p.evaluate((sel) => window.__trazo.setState({ selection: sel }), ids)
async function idle(p, ms = 8000) {
  const t0 = Date.now()
  while ((await state(p)).busy) { assert.ok(Date.now() - t0 < ms, `La IA sigue ocupada ${ms} ms después`); await p.waitForTimeout(100) }
}
/** Congela requestAnimationFrame de la página: el encuadre de la cámara queda a medias hasta soltarlo. */
const freezeFrames = (p) => p.evaluate(() => {
  const raf = window.requestAnimationFrame.bind(window)
  const queue = []
  window.requestAnimationFrame = (cb) => queue.push(cb)
  window.__soltarFrames = () => { window.requestAnimationFrame = raf; queue.splice(0).forEach((cb) => raf(cb)) }
})
/** La pestaña responde: varias sondas seguidas, cada una por debajo de 1 s. */
async function responsive(p) {
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now()
    await within(p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(1)))), 5000, 'Pestaña')
    assert.ok(Date.now() - t0 < 1000, `Sonda ${i} tardó ${Date.now() - t0} ms`)
    await p.waitForTimeout(150)
  }
}

try {
  // 1 · Detener en cada momento de «Eligiendo direcciones», con animación y en Instantáneo.
  for (const [speed, moment] of [['1', 'durante el encuadre'], ['1', 'con marcos'], ['instant', 'inmediato']]) {
    const { p, gate } = await open({ speed })
    await select(p, ['variante-b-9v'])
    const before = await state(p)
    assert.equal(before.speed, speed)
    if (moment === 'durante el encuadre') await freezeFrames(p)
    await p.locator('.ai-variants').click()
    await p.locator('.agent-bar[data-working=true]').waitFor()
    if (moment === 'durante el encuadre') {
      const s = await state(p)
      assert.deepEqual([s.turn.steps.length, gate.requests.direcciones], [0, 0], 'Detener llega con la cámara encuadrando, antes de marcos y peticiones')
    }
    if (moment === 'con marcos') await p.waitForFunction(async () => (await window.__trazo.getState()).turns.at(-1).steps.filter((st) => st.status === 'applied').length >= 3)
    await within(p.locator('.agent-bar .bar-btn', { hasText: 'Detener' }).click(), 5000, 'Pulsar Detener')
    if (moment === 'durante el encuadre') await p.evaluate(() => window.__soltarFrames())
    const sent = { ...gate.requests }
    // Con el servidor aún retenido: la pestaña responde y la IA queda libre sin esperar a /api/direcciones.
    await responsive(p)
    await idle(p, 2000)
    await p.waitForTimeout(300)
    assert.deepEqual(gate.requests, sent, 'Ninguna petición nueva tras Detener')
    assert.equal(gate.requests.ai, 0, 'Detener antes de las direcciones no llega a pedir diseños')
    if (moment === 'durante el encuadre') assert.equal(gate.requests.direcciones, 0, 'Cancelar durante el encuadre no pide direcciones')
    const after = await state(p)
    assert.equal(after.turn.status, 'stopped', 'El turno queda detenido')
    assert.deepEqual(after.turn.steps.filter((st) => st === 'pending' || st === 'running'), [], 'Sin pasos pendientes')
    assert.equal(after.targets, 0, 'Sin destinos del agente activos')
    assert.equal(await p.locator('.agent-bar').getAttribute('data-working'), 'false')
    assert.match(await p.locator('.agent-bar .what').textContent(), /Detenido/)
    gate.release()
    await p.waitForTimeout(300)
    assert.deepEqual(await state(p), after, 'Soltar el servidor después no cambia nada')
    // Historial: o no cambió nada, o lo aplicado es un solo paso que se deshace entero.
    if (after.doc === before.doc) assert.equal(after.past.length, before.past.length, 'Sin cambios no hay paso de historial')
    else {
      assert.equal(after.past.length, before.past.length + 1, 'Lo aplicado ocupa un solo paso')
      assert.equal(after.past.at(-1), before.doc)
      await p.locator('.canvas').click({ position: { x: 5, y: 5 } })
      await p.keyboard.press('Control+z')
      assert.equal((await state(p)).doc, before.doc, 'Deshacer devuelve el documento de antes')
    }
    // Se sigue trabajando: mover con el teclado y deshacer.
    await select(p, ['b-onda'])
    const s0 = await state(p)
    await p.locator('.canvas').focus().catch(() => {})
    await p.keyboard.press('ArrowRight')
    const s1 = await state(p)
    assert.notEqual(s1.doc, s0.doc, 'La flecha mueve la capa')
    assert.equal(s1.past.length, s0.past.length + 1)
    await p.keyboard.press('Control+z')
    assert.equal((await state(p)).doc, s0.doc, 'Deshacer el movimiento')
    // Y se puede pedir Variantes otra vez: termina sola (con error del modelo simulado) y se deshace en un paso.
    await select(p, ['variante-b-9v'])
    await p.locator('.ai-variants').click()
    await idle(p)
    const again = await state(p)
    assert.equal(again.turn.status, 'error')
    assert.deepEqual(again.turn.steps.filter((st) => st === 'pending' || st === 'running'), [])
    assert.equal(await p.locator('.world [data-node^="variante-"]').count() >= 4, true, 'Tres variantes dibujadas junto al original')
    await p.locator('.agent-bar .bar-btn', { hasText: 'Deshacer turno' }).click()
    await idle(p)
    assert.equal((await state(p)).doc, s0.doc, 'Deshacer turno quita las variantes')
    await responsive(p)
    await p.context().close()
    console.log(`Detener ${moment} a ${speed}: pestaña viva, historial y deshacer OK`)
  }

  // 2 · A 320 y 390, con anchor() y con el respaldo fijo: Detener visible, pulsable y sin la navegación de vistas encima.
  for (const width of [320, 390]) {
    for (const fallback of [false, true]) {
      const { p, gate } = await open({ width, height: 844 })
      // Navegador sin anchor(): el CSS compilado sin esas declaraciones, que deja solo el respaldo fijo.
      if (fallback) assert.ok(await p.evaluate(async () => {
        let n = 0
        for (const link of [...document.querySelectorAll('link[rel=stylesheet]')]) {
          const style = document.createElement('style')
          style.textContent = (await (await fetch(link.href)).text()).replace(/;?\s*top:\s*calc\(anchor\([^()]*\)\s*\+\s*8px\)/g, () => (n++, ''))
          link.replaceWith(style)
        }
        return n
      }) >= 2, 'Se quitan las declaraciones con anchor()')
      const tag = `${width}${fallback ? ' sin anchor()' : ''}`
      const clear = async (name) => {
        const btn = p.locator('.agent-bar .bar-btn', { hasText: name })
        const b = await btn.boundingBox()
        const nav = await p.locator('.view-nav').boundingBox()
        assert.ok(b && b.x >= 0 && b.x + b.width <= width, `${tag}: ${name} dentro de la pantalla (${JSON.stringify(b)})`)
        if (nav) assert.ok(nav.y >= b.y + b.height || nav.x >= b.x + b.width || nav.x + nav.width <= b.x, `${tag}: navegación de vistas sobre ${name} (${JSON.stringify({ b, nav })})`)
        const hit = await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.agent-bar .bar-btn'), [b.x + b.width / 2, b.y + b.height / 2])
        assert.ok(hit, `${tag}: ${name} pulsable en su centro`)
        return btn
      }
      await select(p, ['variante-b-9v'])
      await p.locator('.ai-variants').click()
      await p.locator('.agent-bar[data-working=true]').waitFor()
      await (await clear('Detener')).click()
      await responsive(p)
      await idle(p, 2000)
      gate.release()
      await clear('Deshacer turno')
      await p.context().close()
      console.log(`${tag}: Detener y Deshacer turno visibles y pulsables OK`)
    }
  }
  assert.deepEqual(errores, [])
} finally {
  clearTimeout(watchdog)
  await browser.close()
  await server.close()
}
