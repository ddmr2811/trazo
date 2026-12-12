import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { ENCARGOS } from './encargos113.ts'
const e = ENCARGOS.find((x) => x.id === process.argv[2])!
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const errs: string[] = []
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
await p.addInitScript(() => { if (!sessionStorage.getItem('v')) { localStorage.clear(); localStorage.setItem('trazo.speed', 'instant'); sessionStorage.setItem('v', '1') } })
await p.goto('http://127.0.0.1:8831/?debug')
await p.waitForSelector('textarea[aria-label="Petición para Claude"]')
await p.getByRole('tab', { name: 'Chat' }).click().catch(() => {})
await p.locator('textarea[aria-label="Petición para Claude"]').click()
await p.keyboard.insertText(e.prompt)
const t0 = Date.now()
await p.getByRole('button', { name: /Experimentar/ }).click()
await p.waitForSelector('.turn.live', { timeout: 60_000 })
let quieto = 0
while (quieto < 5 && Date.now() - t0 < 75 * 60_000) { await p.waitForTimeout(5000); quieto = (await p.locator('.turn.live').count()) ? 0 : quieto + 1 }
console.log(e.id, 'experimento', Math.round((Date.now() - t0) / 1000), 's')
writeFileSync(`tmp/e113/exp-${e.id}.json`, JSON.stringify(await p.evaluate(async () => (await (window as any).__trazo.getState()).doc)))
const turno = p.locator('.turn').last()
console.log((await turno.innerText()).slice(0, 2500))
await p.evaluate(() => document.querySelector('.turn-experimento')?.scrollIntoView({ block: 'start' }))
await p.waitForTimeout(600)
await p.locator('.turn-experimento').first().screenshot({ path: `tmp/e113/paso-${e.id}.png` }).catch(() => {})
await p.screenshot({ path: `tmp/e113/app-${e.id}.png` })
console.log('errores de consola:', errs.length, errs.slice(0, 3))
await b.close()
