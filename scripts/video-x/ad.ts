// Antes y después de la resta, renderizados por el lienzo de Trazo (zoom 1) sobre la sección de precios.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
const [id, url] = [process.argv[2], process.env.TRAZO_URL ?? 'http://localhost:8827']
const b = await chromium.launch()
for (const f of ['doc-antes', 'doc']) {
  const p = await b.newPage({ viewport: { width: 2400, height: 1400 } })
  await p.addInitScript((d) => { localStorage.clear(); localStorage.setItem('trazo.doc', d) }, readFileSync(`tmp/vx/${f}.json`, 'utf8'))
  await p.goto(`${url}/?debug`)
  await p.waitForFunction(() => (window as unknown as { __trazo?: unknown }).__trazo)
  await p.evaluate(() => document.fonts.ready)
  const r = await p.evaluate(async (id) => { const t = (window as unknown as { __trazo: { getState: () => Promise<{ doc: { nodes: Record<string, { x: number; y: number; parent: string | null }> } }>; setState: (x: object) => void } }).__trazo; const s = await t.getState(); let x = 0, y = 0, n = s.doc.nodes[id]; while (n) { x += n.x; y += n.y; n = s.doc.nodes[n.parent ?? ''] } t.setState({ camera: { x: 300 - x, y: 100 - y, z: 1 } }); return [x, y] }, id)
  await p.waitForTimeout(800)
  await p.locator(`.world [data-node="${id}"]`).screenshot({ path: `tmp/vx/ad-${f}.png` })
  console.log(f, r)
  await p.close()
}
await b.close()
