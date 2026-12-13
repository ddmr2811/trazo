// Tras pnpm run build, ejecutar con node tests/editor-responsive.mjs.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'

const browser = await chromium.launch()
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  for (const width of [1440, 1024, 768, 390, 320]) {
    const p = await browser.newPage({ viewport: { width, height: 800 } })
    p.setDefaultTimeout(3000)
    await p.route('**/api/**', route => route.fulfill({ json: [] }))
    await p.goto(server.resolvedUrls.local[0])
    const click = name => p.getByRole('button', { name, exact: true }).click()
    const canvas = p.locator('.canvas')
    await canvas.waitFor()
    const box = await canvas.boundingBox()
    assert.ok(box.width >= Math.min(width, 420), 'Lienzo visible')
    await click('Rectángulo')
    await p.mouse.move(box.x + 60, box.y + 100)
    await p.mouse.down()
    await p.mouse.move(box.x + 145, box.y + 450, { steps: 5 })
    await p.mouse.up()
    const rect = p.locator('.world [data-node]')
    await rect.waitFor()
    await p.keyboard.press('Shift+Digit1')
    await p.waitForFunction(() => document.querySelector('.world [data-node]').getBoundingClientRect().height > 350)
    const shape = await rect.boundingBox()
    assert.ok(shape.y + shape.height < (await p.locator('.prompt-bar').boundingBox()).y)
    const prompt = p.locator('.prompt-bar textarea')
    await prompt.fill('Conservar borrador')
    await click('Petición a IA')
    assert.ok(await prompt.isHidden())
    await p.keyboard.press('/')
    await p.waitForFunction(() => document.activeElement.tagName === 'TEXTAREA')
    assert.equal(await prompt.inputValue(), 'Conservar borrador')
    await click('Capas y recursos')
    if (width < 980) {
      assert.ok(await p.locator('.panel.left').isVisible())
      await click('Diseño y chat')
      assert.ok(await p.locator('.panel.left').isHidden())
      assert.ok(await p.locator('.panel.right').isVisible())
      await p.keyboard.press('Escape')
      assert.ok(await p.locator('.panel.right').isHidden())
    } else {
      assert.ok((await canvas.boundingBox()).width > box.width)
    }
    if (width <= 720) await click('Archivo y zoom')
    await click('Exportar')
    await p.getByText('Frame a PNG', { exact: false }).waitFor()
    await p.keyboard.press('Escape')
    await p.close()
    console.log(width, 'OK')
  }
} finally {
  await browser.close()
  await server.close()
}
