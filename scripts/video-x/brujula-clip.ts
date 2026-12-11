// Clip corto del inicio del turno con el paso «Brújula» a la vista (el chat se va solo al final y lo tapa).
import { readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { PROMPT } from './encargo-x.ts'
const out = resolve('tmp/vx'), W = 1920, H = 1080
rmSync(`${out}/rec-b`, { recursive: true, force: true })
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: `${out}/rec-b`, size: { width: W, height: H } } })
await ctx.addInitScript(() => { if (!sessionStorage.getItem('v')) { localStorage.clear(); localStorage.setItem('trazo.speed', '2'); localStorage.setItem('trazo.modelo', 'claude-opus-5-5'); localStorage.setItem('trazo.sistema', 'cerrado'); sessionStorage.setItem('v', '1') } })
const p = await ctx.newPage()
const t0 = Date.now(), mark: Record<string, number> = {}
const at = (k: string) => { mark[k] = (Date.now() - t0) / 1000 }
await p.goto(process.env.TRAZO_URL ?? 'http://localhost:8827')
await p.waitForSelector('textarea[aria-label="Petición para Claude"]')
await p.getByRole('tab', { name: 'Chat' }).click().catch(() => {})
const box = p.locator('textarea[aria-label="Petición para Claude"]')
await box.click(); await p.keyboard.insertText(PROMPT); await p.waitForTimeout(400)
await p.locator('.prompt-bar button[aria-label="Enviar"]').click()
at('envio')
await p.waitForSelector('.turn-brujula', { timeout: 10 * 60_000 })
at('brujula')
await p.waitForTimeout(700)
// Como quien sube a leerlo: el chat deja de bajar solo mientras se lee la brújula.
await p.evaluate(() => { Element.prototype.scrollIntoView = function () {} ; document.querySelector('.turn-brujula')!.scrollIntoView = HTMLElement.prototype.scrollIntoView })
await p.evaluate(() => { const e = document.querySelector<HTMLElement>('.turn-brujula')!; let s = e.parentElement; while (s && s.scrollHeight <= s.clientHeight) s = s.parentElement; if (s) s.scrollTo({ top: s.scrollTop + e.getBoundingClientRect().top - s.getBoundingClientRect().top - 12, behavior: 'smooth' }) })
at('leer')
await p.waitForTimeout(5000)
at('fin')
await p.screenshot({ path: `${out}/brujula.png` })
await ctx.close(); await b.close()
renameSync(`${out}/rec-b/${readdirSync(`${out}/rec-b`).find((x) => x.endsWith('.webm'))}`, `${out}/app-brujula.webm`)
writeFileSync(`${out}/marcas-brujula.json`, JSON.stringify({ mark }))
console.log(mark)
