// Vídeo para X (#90): la web personal de Daniel Martin hecha en Trazo, con visuales generados a medida, grabada de
// verdad sobre la app en una sola toma. Se lanza desde la raíz del repo con el servidor en marcha (TRAZO_URL).
// Uso: node scripts/video-x2/video.ts grabar   (graba y guarda marcas, documento y capturas en tmp/vx2)
//      node scripts/video-x2/video.ts montar   (rótulos, cortes del lienzo quieto, aceleración y montaje)
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { INICIO, RESTO } from './encargo.ts'

const etapa = process.argv[2] ?? 'grabar'
const URL = process.env.TRAZO_URL ?? 'http://localhost:8829'
const W = 1920, H = 1080
const out = resolve('tmp/vx2')
const SALIDA = 'demo/trazo-web-apple-v2-x.mp4'
const font = resolve('node_modules/@fontsource-variable/host-grotesk/files/host-grotesk-latin-wght-normal.woff2')

if (etapa === 'grabar') {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: `${out}/rec`, size: { width: W, height: H } } })
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('v')) { localStorage.clear(); localStorage.setItem('trazo.speed', '2'); sessionStorage.setItem('v', '1') } })
  const p = await ctx.newPage()
  const errores: string[] = []
  p.on('console', (m) => m.type() === 'error' && errores.push(m.text()))
  const t0 = Date.now()
  const mark: Record<string, number> = {}
  const at = (k: string) => { mark[k] = (Date.now() - t0) / 1000; console.log(k, mark[k]) }
  const shot = (k: string) => p.screenshot({ path: `${out}/${k}.png` })
  const idle = async () => {
    await p.waitForSelector('.turn.live', { timeout: 120_000 })
    const quieto = () => p.waitForFunction(() => !document.querySelector('.turn.live'), null, { timeout: 40 * 60_000, polling: 1000 })
    await quieto(); await p.waitForTimeout(4000); await quieto()
  }
  /** Sube el chat hasta un bloque del turno, como quien vuelve a leerlo. */
  const leer = (sel: string) => p.evaluate((s) => { const e = document.querySelector<HTMLElement>(s); if (!e) return; let c = e.parentElement; while (c && c.scrollHeight <= c.clientHeight) c = c.parentElement; if (c) c.scrollTo({ top: c.scrollTop + e.getBoundingClientRect().top - c.getBoundingClientRect().top - 12, behavior: 'smooth' }) }, sel)
  await p.goto(URL)
  await p.waitForSelector('textarea[aria-label="Petición para Claude"]')
  await p.getByRole('tab', { name: 'Chat' }).click().catch(() => {})
  await p.waitForTimeout(1500)
  at('inicio')
  // 1. El encargo.
  const box = p.locator('textarea[aria-label="Petición para Claude"]')
  await box.click()
  await box.pressSequentially(INICIO, { delay: 28 })
  await p.waitForTimeout(300)
  await p.keyboard.insertText(RESTO)
  await p.waitForTimeout(1200)
  at('escrito')
  // 2. El modelo (Claude y Gemini en la lista) y el sistema cerrado.
  await p.getByRole('button', { name: /^Modelo / }).click(); await p.waitForTimeout(1600)
  await shot('modelo')
  await p.getByRole('radio', { name: 'claude-opus-5-5' }).click(); await p.waitForTimeout(700)
  await p.getByRole('radio', { name: /Sistema cerrado/ }).click(); await p.waitForTimeout(1300)
  await p.keyboard.press('Escape'); await p.waitForTimeout(500)
  at('modelo')
  // 3. Se envía: la brújula, a la vista (el chat deja de bajar solo para poder leer los pasos).
  await p.locator('.prompt-bar button[aria-label="Enviar"]').click()
  at('envio')
  await p.waitForSelector('.turn-brujula', { timeout: 10 * 60_000 })
  at('brujula')
  await p.evaluate(() => { Element.prototype.scrollIntoView = function () {} })
  await p.waitForTimeout(600); await leer('.turn-brujula'); await p.waitForTimeout(4500)
  await shot('brujula')
  at('brujulaFin')
  // 4. Las imágenes generadas, según van llegando.
  await p.waitForSelector('.turn-juego', { timeout: 20 * 60_000 })
  at('imagenes')
  await leer('.turn-juego'); await p.waitForTimeout(1500)
  await p.waitForFunction(() => document.querySelectorAll('.turn-juego li img').length >= 3, null, { timeout: 15 * 60_000, polling: 1000 }).catch(() => {})
  await leer('.turn-juego'); await p.waitForTimeout(3000)
  await shot('imagenes')
  at('imagenesFin')
  await idle()
  await p.keyboard.press('Escape'); await p.keyboard.press('Shift+Digit1'); await p.waitForTimeout(2500)
  at('fin')
  await shot('antes')
  await leer('.turn-juego'); await p.waitForTimeout(800); await shot('imagenes-final')
  writeFileSync(`${out}/doc-antes.json`, (await p.evaluate(() => localStorage.getItem('trazo.doc'))) ?? 'null')
  // 5. Pasada de resta.
  await p.getByRole('button', { name: 'Pasada de resta' }).click()
  at('resta')
  await idle()
  await p.keyboard.press('Escape'); await p.keyboard.press('Shift+Digit1'); await p.waitForTimeout(2500)
  at('restaFin')
  await shot('despues')
  writeFileSync(`${out}/doc.json`, (await p.evaluate(() => localStorage.getItem('trazo.doc'))) ?? 'null')
  const turnos = await p.evaluate(() => [...document.querySelectorAll('.turn')].map((x) => (x as HTMLElement).innerText.slice(0, 900)))
  // 6. La web exportada: claro y oscuro a 1440 y la versión de 390.
  await p.locator('button[aria-label="Ver en movimiento"]').click()
  const fr = p.frameLocator('.web-preview iframe')
  await fr.locator('body').waitFor(); await p.waitForTimeout(2500)
  await p.mouse.move(W / 2, H / 2)
  const scroll = async (to: number, steps = 30) => { for (let i = 0; i < steps; i++) { await p.mouse.wheel(0, to / steps); await p.waitForTimeout(45) } }
  at('tema')
  await shot('web-claro-o-oscuro')
  const toggle = fr.locator('.v-desk [data-theme-toggle]').first()
  if (await toggle.count()) { await toggle.click(); await p.waitForTimeout(2200); await shot('web-tema-2'); await scroll(1600, 40); await p.waitForTimeout(800); await scroll(-1600, 20); await toggle.click(); await p.waitForTimeout(1500) }
  at('temaFin')
  await p.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('.web-preview iframe')!; f.style.width = '390px'; f.style.maxWidth = '390px'; f.style.flex = 'none'; f.style.height = 'calc(100% - 60px)' })
  await p.waitForTimeout(1500)
  at('movil')
  await scroll(2400, 50); await p.waitForTimeout(600)
  await shot('movil')
  await scroll(-2400, 25)
  at('movilFin')
  // 7. El plano final: la web terminada a todo el ancho.
  await p.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('.web-preview iframe')!; f.style.width = ''; f.style.maxWidth = ''; f.style.flex = ''; f.style.height = '' })
  await p.waitForTimeout(2000)
  at('final')
  await shot('final')
  await p.waitForTimeout(4500)
  writeFileSync(`${out}/web.txt`, await fr.locator('body').innerText())
  at('cierre')
  await ctx.close(); await b.close()
  renameSync(`${out}/rec/${readdirSync(`${out}/rec`).find((x) => x.endsWith('.webm'))}`, `${out}/app.webm`)
  writeFileSync(`${out}/marcas.json`, JSON.stringify({ mark, turnos, errores }, null, 1))
  console.log(JSON.stringify({ mark, errores }, null, 1))
} else {
  const { mark } = JSON.parse(readFileSync(`${out}/marcas.json`, 'utf8')) as { mark: Record<string, number> }
  const b = await chromium.launch()
  const datos = (f: string, tipo: string) => `data:${tipo};base64,${readFileSync(f).toString('base64')}`
  const fuente = datos(font, 'font/woff2')
  const rotulo = async (k: string, t: string, sub = '') => {
    const p = await b.newPage({ viewport: { width: W, height: H } })
    await p.setContent(`<meta charset=utf-8><style>@font-face{font-family:H;src:url(${fuente})}html,body{margin:0;background:transparent}div{position:absolute;left:64px;bottom:64px;padding:18px 26px;border-radius:14px;background:#0b0c10e6;color:#f5f5f7;font-family:H;box-shadow:0 10px 40px #0006}b{display:block;font-size:44px;font-weight:600;letter-spacing:-0.02em}i{display:block;font-style:normal;font-size:26px;color:#c7c7cc;margin-top:6px}</style><div><b>${t}</b>${sub ? `<i>${sub}</i>` : ''}</div>`)
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: `${out}/r-${k}.png`, omitBackground: true }); await p.close()
    return `${out}/r-${k}.png`
  }
  const tarjeta = async (k: string, html: string) => {
    const p = await b.newPage({ viewport: { width: W, height: H } })
    await p.setContent(`<meta charset=utf-8><style>@font-face{font-family:H;src:url(${fuente})}html,body{margin:0;width:${W}px;height:${H}px;background:#0b0c10;color:#f5f5f7;font-family:H}</style>${html}`)
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300)
    await p.screenshot({ path: `${out}/t-${k}.png` }); await p.close()
    return `${out}/t-${k}.png`
  }
  const enc = ['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '24', '-pix_fmt', 'yuv420p', '-r', '30', '-an']
  const parts: string[] = []
  const tramo = (k: string, a: number, z: number, dur: number | null, png?: string) => {
    const f = `${out}/p-${k}.mp4`
    const speed = dur ? Math.max(1, (z - a) / dur) : 1
    const vf = `setpts=PTS/${speed.toFixed(4)},fps=30,scale=${W}:${H},setsar=1`
    const args = ['-v', 'error', '-y', '-ss', a.toFixed(2), '-t', (z - a).toFixed(2), '-i', `${out}/app.webm`]
    if (png) execFileSync('ffmpeg', [...args, '-i', png, '-filter_complex', `[0:v]${vf}[v];[v][1:v]overlay=0:0`, ...enc, f])
    else execFileSync('ffmpeg', [...args, '-vf', vf, ...enc, f])
    parts.push(f)
  }
  /** Tramo con el chat ampliado a la derecha (para leer un paso del turno). */
  const conChat = (k: string, a: number, z: number, dur: number, png: string) => {
    const f = `${out}/p-${k}.mp4`
    const speed = Math.max(1, (z - a) / dur)
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', a.toFixed(2), '-t', (z - a).toFixed(2), '-i', `${out}/app.webm`, '-i', png, '-filter_complex',
      `[0:v]setpts=PTS/${speed.toFixed(4)},fps=30,scale=${W}:${H},setsar=1,split[a][b];[b]crop=292:520:1632:140,scale=584:1040:flags=lanczos,pad=592:1048:4:4:color=0x2997ff[z];[a][z]overlay=1000:16[c];[c][1:v]overlay=0:0`, ...enc, f])
    parts.push(f)
  }
  const fija = (k: string, png: string, secs: number) => {
    const f = `${out}/p-${k}.mp4`
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', String(secs), '-i', png, '-vf', `fps=30,scale=${W}:${H},setsar=1`, ...enc, f])
    parts.push(f)
  }
  /** Segundos de la grabación en los que cambia algo (fuera los ratos de lienzo quieto), de a a z. */
  const vivos = (a: number, z: number): [number, number][] => {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', a.toFixed(2), '-t', (z - a).toFixed(2), '-i', `${out}/app.webm`, '-vf', 'fps=1,scale=96:54,format=gray', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 1 << 28 })
    const n = 96 * 54, fr = Math.floor(raw.length / n)
    const vivo: boolean[] = []
    for (let i = 1; i < fr; i++) { let d = 0; for (let j = 0; j < n; j++) d += Math.abs(raw[i * n + j] - raw[(i - 1) * n + j]); vivo.push(d / n > 0.35) }
    const out2: [number, number][] = []
    vivo.forEach((v, i) => { if (!v) return; const t = a + i; const last = out2.at(-1); if (last && t - last[1] <= 2) last[1] = t + 1; else out2.push([t, t + 1]) })
    return out2
  }
  fija('intro', await tarjeta('intro', `<div style="height:100%;display:flex;flex-direction:column;justify-content:center;padding:0 180px;gap:24px"><div style="font-size:84px;font-weight:600;letter-spacing:-0.04em">Mi nueva web, hecha en Trazo</div><div style="font-size:34px;color:#a6aab5">Daniel Martin · danimartin.dev, con visuales generados a medida</div></div>`), 2.6)
  tramo('encargo', mark.inicio, mark.escrito, 5, await rotulo('encargo', '1. El encargo', '"Rehaz mi web con estilo Apple, claro y oscuro"'))
  tramo('modelo', mark.escrito, mark.modelo, 5, await rotulo('modelo', '2. ¿Claude o Gemini?', 'Elijo modelo y "Sistema cerrado"'))
  conChat('brujula', mark.brujula, mark.brujulaFin, 4.5, await rotulo('brujula', '3. La brújula', 'Ideas de webs reales, sin calcar'))
  conChat('imagenes', mark.imagenes, mark.imagenesFin, 7, await rotulo('imagenes', '4. Imágenes a medida', 'Las genera Google (Antigravity) para esta web'))
  {
    const png = await rotulo('construye', '5. La web se construye sola', 'Acelerado')
    const ts = vivos(mark.imagenesFin, mark.fin)
    const total = ts.reduce((n, [a, z]) => n + z - a, 0)
    ts.forEach(([a, z], k) => tramo(`construye-${k}`, a, z, ((z - a) / total) * 14, png))
  }
  tramo('resta', mark.resta - 0.3, mark.restaFin, 5, await rotulo('resta', '6. Pasada de resta', 'Quita lo que sobra; no añade nada'))
  tramo('tema', mark.tema, mark.temaFin, 7, await rotulo('tema', '7. Claro y oscuro', 'El mismo diseño, dos temas de verdad'))
  tramo('movil', mark.movil, mark.movilFin, 6, await rotulo('movil', 'Y a 390 px', 'Su versión móvil, diseñada aparte'))
  tramo('final', mark.final, mark.final + 4.5, null, await rotulo('final', '¡Hecha en Trazo!', 'danimartin.dev · Daniel Martin'))
  await b.close()
  writeFileSync(`${out}/lista.txt`, parts.map((x) => `file '${x}'`).join('\n'))
  mkdirSync('demo', { recursive: true })
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${out}/lista.txt`, '-c', 'copy', '-movflags', '+faststart', SALIDA])
  console.log(SALIDA)
}
