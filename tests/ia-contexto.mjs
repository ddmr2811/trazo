// Tras pnpm build, ejecutar con node tests/ia-contexto.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { defaults, emptyDoc } from '../src/doc.ts'

// Cada botón responde al toque junto a sus cuatro bordes y en el centro: nada flotante lo tapa.
// Sin esquinas exactas: el hit testing respeta border-radius.
const reachable = loc => loc.evaluateAll(els => els.length > 0 && els.every(el => {
  const r = el.getBoundingClientRect()
  return [[2, r.height / 2], [r.width - 2, r.height / 2], [r.width / 2, 2], [r.width / 2, r.height - 2], [r.width / 2, r.height / 2]]
    .every(([x, y]) => el.contains(document.elementFromPoint(r.left + x, r.top + y)))
}))
const browser = await chromium.launch()
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  for (const width of [320, 390, 1024, 1440]) {
    const p = await browser.newPage({ viewport: { width, height: width === 320 ? 568 : 800 }, reducedMotion: width === 320 ? 'reduce' : 'no-preference' })
    p.setDefaultTimeout(4000)
    await p.route('**/api/**', route => route.fulfill({ json: [] }))
    await p.route('**/api/direcciones', route => route.fulfill({ status: 503 }))
    await p.goto(server.resolvedUrls.local[0] + '?debug')
    const bar = p.locator('.prompt-bar')
    const input = bar.locator('textarea')
    await input.waitFor()
    const doc = emptyDoc()
    doc.root = ['a']
    doc.nodes = {
      a: { ...defaults('frame', 'a'), name: 'Pulso', children: ['b'] },
      b: { ...defaults('frame', 'b'), name: 'Botón', parent: 'a', children: ['c'] },
      c: { ...defaults('text', 'c'), name: 'Entradas', parent: 'b' },
    }
    const set = patch => p.evaluate(patch => window.__trazo.setState(patch), patch)
    await set({ doc, selection: ['c'] })
    await input.fill('Mi borrador')
    const target = bar.locator('.ai-target')
    await target.waitFor()
    assert.match(await target.innerText(), /Pulso.*Botón.*Entradas/s)
    const variants = bar.locator('.ai-variants')
    assert.match(await variants.innerText(), /Botón/)
    const capture = async state => {
      if (process.env.CAPTURAS) await p.screenshot({ path: process.env.CAPTURAS + '/' + width + '-' + state + '.png' })
    }
    await capture('destino')
    for (const picker of ['.mode-pick', '.style-pick:not(.mode-pick,.folder-pick)']) {
      const button = bar.locator(picker + ' > button')
      await button.click()
      const box = await bar.locator('.popover').boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0)
      await p.keyboard.press('Escape')
      assert.equal(await button.getAttribute('aria-expanded'), 'false')
    }
    doc.nodes.b.name = 'Botón'.repeat(25)
    await set({ doc, selection: ['c', 'b'] })
    assert.ok(await variants.isDisabled())
    assert.match(await target.innerText(), /2/)
    await target.locator('button').click()
    assert.equal(await input.inputValue(), 'Mi borrador')
    assert.ok(await input.evaluate(el => el === document.activeElement))
    assert.deepEqual(await p.evaluate(async () => (await window.__trazo.getState()).selection), [])
    await set({ selection: ['c'] })
    assert.ok(await bar.evaluate(el => el.scrollWidth <= el.clientWidth))
    await capture('largo')
    const canvas = p.locator('.canvas')
    const before = await canvas.boundingBox()
    let release
    const pending = new Promise(resolve => { release = resolve })
    await p.route('**/api/ai', async route => {
      await pending
      await route.fulfill({ status: 500, json: { error: 'Fallo simulado' } })
    })
    const request = p.waitForRequest('**/api/ai')
    await input.press('Enter')
    assert.deepEqual((await request).postDataJSON().selection, ['c'])
    const agent = p.locator('.agent-bar')
    await agent.waitFor()
    assert.deepEqual(await canvas.boundingBox(), before)
    assert.ok(await reachable(agent.locator('button')), 'Detener y velocidad sin tapar durante la generación')
    assert.ok(await input.evaluate(el => el === document.activeElement))
    await input.fill('Siguiente cambio')
    await agent.locator('.speed button').nth(1).click()
    const tools = p.locator('.tools')
    assert.ok(await tools.evaluate(el => Number(getComputedStyle(el).opacity) < 1))
    await capture('generando')
    await tools.hover()
    assert.equal(await tools.evaluate(el => getComputedStyle(el).opacity), '1')
    await agent.locator('.bar-btn').click()
    release()
    await variants.waitFor()
    assert.equal(await input.inputValue(), 'Siguiente cambio')
    await input.press('Enter')
    await p.locator('.agent-bar.error').waitFor()
    assert.ok(await reachable(agent.locator('button')), 'Acciones del error sin tapar')
    assert.equal(await input.inputValue(), 'Siguiente cambio')
    assert.equal(await tools.evaluate(el => getComputedStyle(el).opacity), '1')
    await capture('error')
    await p.route('**/api/ai', route => route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: op\ndata: {"op":"update","id":"c","props":{"name":"Ventas"}}\n\n',
    }))
    await input.press('Enter')
    await target.filter({ hasText: 'Ventas' }).waitFor()
    await variants.waitFor()
    assert.ok(await reachable(agent.locator('button')), 'Deshacer turno sin tapar')
    await agent.locator('.bar-btn').click()
    await variants.waitFor()
    assert.equal(await p.evaluate(async () => (await window.__trazo.getState()).doc.nodes.c.name), 'Entradas')
    await set({ selection: ['c'] })
    let releaseDirections
    const holdDirections = new Promise(resolve => { releaseDirections = resolve })
    await p.route('**/api/direcciones', async route => { await holdDirections; await route.fulfill({ status: 503 }) })
    const directions = p.waitForRequest('**/api/direcciones')
    await variants.click()
    assert.equal((await directions).postDataJSON().of, 'b')
    assert.ok(await input.evaluate(el => el !== document.activeElement), 'Variantes no abre el teclado del textarea')
    await p.locator('.agent-bar[data-working=true]').waitFor()
    assert.ok(await reachable(agent.locator('button')), 'Detener sin tapar durante las variantes')
    await capture('variantes')
    await agent.getByRole('button', { name: 'Detener' }).click()
    releaseDirections()
    await p.close()
    console.log(width, 'OK')
  }
} finally {
  await browser.close()
  await server.close()
}
