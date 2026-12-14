import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch()
const errors = []
const sizes = [[1440, 900], [1024, 768], [1024, 600], [768, 1024], [390, 844], [320, 568], [740, 360]]
const fits = p => p.evaluate(() => {
  const box = s => [...document.querySelectorAll(s)].map(e => e.getBoundingClientRect()).find(r => r.height)
  const picker = document.querySelector('.studio-picker')
  const a = picker.getBoundingClientRect()
  const hit = b => b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
  const cut = [...picker.querySelectorAll('button, small')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().bottom > a.bottom + 1)
  return {
    scroll: picker.scrollHeight > picker.clientHeight + 1,
    covers: ['.prompt-bar', '.studio-toggle', '.view-nav', '.tools'].filter(s => hit(box(s))),
    cut: cut.map(e => e.textContent),
    inside: a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight,
  }
})
try {
  for (const [width, height] of sizes) {
    const p = await browser.newPage({ viewport: { width, height }, hasTouch: width < 980, reducedMotion: 'reduce' })
    p.on('pageerror', e => errors.push(e.stack))
    p.setDefaultTimeout(3500)
    await p.route('**/api/**', r => r.fulfill({ json: [] }))
    await p.goto(server.resolvedUrls.local[0] + '?debug')
    await p.locator('.canvas').waitFor()
    await p.evaluate(() => document.fonts.ready)
    const picker = p.locator('.studio-picker')
    for (const name of ['Web', 'Móvil', 'Cartel', 'Presentación']) await picker.getByRole('button', { name: new RegExp(`^${name}`) }).waitFor()
    assert.deepEqual(await fits(p), { scroll: false, covers: [], cut: [], inside: true }, `${width}×${height} inicio`)
    await p.keyboard.press('f')
    await p.locator('.studio-picker.drawing').waitFor()
    assert.deepEqual(await fits(p), { scroll: false, covers: [], cut: [], inside: true }, `${width}×${height} dibujo`)
    await p.keyboard.press('Escape')
    await p.evaluate(() => window.__trazo.setState({ tool: 'select' }))
    await picker.getByRole('button', { name: /^Presentación/ }).click()
    await p.waitForFunction(async () => (await window.__trazo.getState()).doc.root.length === 1)
    const s = await p.evaluate(() => window.__trazo.getState())
    const node = s.doc.nodes[s.doc.root[0]]
    assert.deepEqual([node.type, node.name, node.w, node.h], ['frame', 'Presentación', 1920, 1080])
    await p.close()
  }
  assert.deepEqual(errors, [])
  console.log('OK · Selector de marcos encaja sin tapar controles')
} finally {
  await browser.close()
  await server.close()
}
