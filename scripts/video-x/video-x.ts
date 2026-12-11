// Vídeo para X (#78): la web personal de Daniel Martin en estilo Apple hecha en Trazo, grabada de verdad sobre la app.
// Va en scripts/video-x; se lanza desde la raíz del repo con el servidor en marcha (TRAZO_URL, por defecto localhost:8827).
// Uso: node tmp/video-x.ts grabar   (graba y guarda marcas, documento y capturas en tmp/vx)
//      node tmp/video-x.ts montar   (rótulos, aceleración y montaje en demo/trazo-web-apple-x.mp4)
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, type Page } from 'playwright'
import { INICIO, RESTO } from './encargo-x.ts'

const etapa = process.argv[2] ?? 'grabar'
const URL = process.env.TRAZO_URL ?? 'http://localhost:8827'
const W = 1920, H = 1080
const out = resolve('tmp/vx')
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
  await p.goto(URL)
  await p.waitForSelector('textarea[aria-label="Petición para Claude"]')
  await p.getByRole('tab', { name: 'Chat' }).click().catch(() => {})
  await p.waitForTimeout(1500)
  at('inicio')
  // 1. El encargo.
  const box = p.locator('textarea[aria-label="Petición para Claude"]')
  await box.click()
  await box.pressSequentially(INICIO, { delay: 30 })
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
  // 3 y 4. Se envía: el paso «Brújula» y la web construyéndose.
  await p.locator('.prompt-bar button[aria-label="Enviar"]').click()
  at('envio')
  await p.waitForSelector('.turn-brujula', { timeout: 10 * 60_000 }).then(() => at('brujula')).catch(() => console.log('sin brújula'))
  await idle()
  await p.keyboard.press('Escape'); await p.keyboard.press('Shift+Digit1'); await p.waitForTimeout(2000)
  at('fin')
  await shot('antes')
  writeFileSync(`${out}/doc-antes.json`, (await p.evaluate(() => localStorage.getItem('trazo.doc'))) ?? 'null')
  const brujula = await p.locator('.turn-brujula').first().innerText().catch(() => '')
  // 5. Pasada de resta.
  await p.getByRole('button', { name: 'Pasada de resta' }).click()
  at('resta')
  await idle()
  await p.keyboard.press('Escape'); await p.keyboard.press('Shift+Digit1'); await p.waitForTimeout(2000)
  at('restaFin')
  await shot('despues')
  writeFileSync(`${out}/doc.json`, (await p.evaluate(() => localStorage.getItem('trazo.doc'))) ?? 'null')
  const turnos = await p.evaluate(() => [...document.querySelectorAll('.turn')].map((x) => (x as HTMLElement).innerText.slice(0, 600)))
  // 6. Claro y oscuro en el lienzo.
  await p.getByRole('tab', { name: 'Recursos' }).click(); await p.waitForTimeout(600)
  const modes = p.locator('[aria-label="Modo del documento"] [role="radio"]')
  at('tema')
  await modes.nth(1).click(); await p.waitForTimeout(2600)
  await shot('oscuro')
  await modes.nth(0).click(); await p.waitForTimeout(2200)
  at('temaFin')
  // La web exportada a 390.
  await p.locator('button[aria-label="Ver en movimiento"]').click()
  const fr = p.frameLocator('.web-preview iframe')
  await fr.locator('body').waitFor(); await p.waitForTimeout(1500)
  await p.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('.web-preview iframe')!; f.style.width = '390px'; f.style.maxWidth = '390px'; f.style.flex = 'none'; f.style.height = 'calc(100% - 60px)' })
  await p.waitForTimeout(1500)
  at('movil')
  await p.mouse.move(W / 2, H / 2)
  const scroll = async (to: number, steps = 30) => { for (let i = 0; i < steps; i++) { await p.mouse.wheel(0, to / steps); await p.waitForTimeout(45) } }
  await scroll(2600, 50); await p.waitForTimeout(600)
  await shot('movil')
  const mtoggle = fr.locator('.v-mob [data-theme-toggle]').first()
  if (await mtoggle.count()) { await scroll(-2600, 25); await p.waitForTimeout(300); await mtoggle.click(); await p.waitForTimeout(1500); await scroll(1800, 40); await p.waitForTimeout(600); await shot('movil-oscuro'); await scroll(-1800, 20); await mtoggle.click(); await p.waitForTimeout(800) }
  at('movilFin')
  // 7. El plano final: la web terminada a todo el ancho.
  await p.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('.web-preview iframe')!; f.style.width = ''; f.style.maxWidth = ''; f.style.flex = ''; f.style.height = '' })
  await p.waitForTimeout(2000)
  at('final')
  await shot('final')
  await p.waitForTimeout(4500)
  // El texto de la web exportada (para comprobar que no sale nada prohibido).
  const texto = await fr.locator('body').innerText()
  writeFileSync(`${out}/web.txt`, texto)
  at('cierre')
  await ctx.close()
  await b.close()
  const webm = readdirSync(`${out}/rec`).find((x) => x.endsWith('.webm'))!
  renameSync(`${out}/rec/${webm}`, `${out}/app.webm`)
  writeFileSync(`${out}/marcas.json`, JSON.stringify({ mark, brujula, turnos, errores }, null, 1))
  console.log(JSON.stringify({ mark, brujula, errores }, null, 1))
} else if (etapa === 'cola') {
  // El final otra vez desde el documento de antes de la resta (misma app, mismo modelo y sistema cerrado), hasta que la
  // resta no deje textos montados unos sobre otros.
  const docAntes = readFileSync(`${out}/doc-antes.json`, 'utf8')
  const solapes = (json: string) => {
    const d = JSON.parse(json) as { nodes: Record<string, { type: string; parent: string | null; x: number; y: number; w: number; h: number; text?: string }> }
    const abs = (id: string) => { let x = 0, y = 0, n = d.nodes[id]; while (n) { x += n.x; y += n.y; n = d.nodes[n.parent ?? ''] } return [x, y] }
    const ts = Object.entries(d.nodes).filter(([, n]) => n.type === 'text' && n.text?.trim()).map(([id, n]) => { const [x, y] = abs(id); return { id, x, y, r: x + n.w, b: y + n.h } })
    const out: string[] = []
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) { const a = ts[i], c = ts[j]; if (Math.min(a.r, c.r) - Math.max(a.x, c.x) > 4 && Math.min(a.b, c.b) - Math.max(a.y, c.y) > 4) out.push(`${a.id}/${c.id}`) }
    return out
  }
  const base = new Set(solapes(docAntes))
  rmSync(`${out}/rec-cola`, { recursive: true, force: true })
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: `${out}/rec-cola`, size: { width: W, height: H } } })
  await ctx.addInitScript(([d, m]) => { if (!sessionStorage.getItem('v')) { localStorage.clear(); localStorage.setItem('trazo.doc', d); localStorage.setItem('trazo.speed', '2'); localStorage.setItem('trazo.modelo', m); localStorage.setItem('trazo.sistema', 'cerrado'); sessionStorage.setItem('v', '1') } }, [docAntes, process.env.RESTA_MODELO ?? 'gemini-3.5-flash-lite'] as const)
  const p = await ctx.newPage()
  const errores: string[] = []
  p.on('console', (m) => m.type() === 'error' && errores.push(m.text()))
  const t0 = Date.now()
  const mark: Record<string, number> = {}
  const at = (k: string) => { mark[k] = (Date.now() - t0) / 1000; console.log(k, mark[k]) }
  const shot = (k: string) => p.screenshot({ path: `${out}/${k}.png` })
  const idle = async () => {
    await p.waitForSelector('.turn.live', { timeout: 120_000 })
    const quieto = () => p.waitForFunction(() => !document.querySelector('.turn.live'), null, { timeout: 20 * 60_000, polling: 1000 })
    await quieto(); await p.waitForTimeout(4000); await quieto()
  }
  let nuevos: string[] = []
  let perdidos: (string | undefined)[] = []
  for (let intento = 1; intento <= 4; intento++) {
    if (intento > 1) await p.evaluate((d) => { localStorage.setItem("trazo.doc", d) }, docAntes)
    await p.goto(URL)
    await p.waitForSelector('textarea[aria-label="Petición para Claude"]')
    await p.getByRole('tab', { name: 'Chat' }).click().catch(() => {})
    await p.keyboard.press('Shift+Digit1'); await p.waitForTimeout(2000)
    at('resta')
    await shot('antes')
    await p.getByRole('button', { name: 'Pasada de resta' }).click()
    await idle()
    await p.keyboard.press('Escape'); await p.keyboard.press('Shift+Digit1'); await p.waitForTimeout(2000)
    at('restaFin')
    const doc = (await p.evaluate(() => localStorage.getItem('trazo.doc'))) ?? 'null'
    nuevos = solapes(doc).filter((x) => !base.has(x))
    const textos = (j: string) => new Set(Object.values(JSON.parse(j).nodes as Record<string, { type: string; text?: string }>).filter((n) => n.type === 'text').map((n) => n.text))
    const ahora = textos(doc)
    perdidos = [...textos(docAntes)].filter((t) => !ahora.has(t))
    console.log('perdidos', perdidos)
    const na = JSON.parse(docAntes).nodes as Record<string, Record<string, unknown>>, nd = JSON.parse(doc).nodes as Record<string, Record<string, unknown>>
    const cambios = Object.keys(na).filter((id) => !nd[id] || ['shadow', 'stroke', 'strokeWidth', 'fill', 'fills', 'radius', 'x', 'y', 'w', 'h', 'text'].some((k) => JSON.stringify(na[id][k]) !== JSON.stringify(nd[id][k])))
    console.log('cambios reales', cambios.length, cambios.slice(0, 20).join(' '))
    // Vale si cambia algo y no se lleva ningún texto; un solape con la etiqueta que la resta no pudo borrar se arregla después.
    const ok = cambios.length > 0 && !perdidos.length && nuevos.every((x) => x.includes('portada-aviso'))
    console.log('intento', intento, 'solapes nuevos', nuevos, ok ? 'vale' : 'otra vez')
    writeFileSync(`${out}/doc.json`, doc)
    if (ok) break
  }
  await shot('despues')
  // La resta no borra contenido: la etiqueta se quita pidiéndolo en un turno normal.
  if (nuevos.length) {
    const box = p.locator('textarea[aria-label="Petición para Claude"]')
    at('arreglo')
    await box.click(); await box.pressSequentially('Quita también la etiqueta "1 mensaje nuevo" de la portada, en escritorio y en móvil.', { delay: 22 })
    await p.waitForTimeout(500)
    await p.locator('.prompt-bar button[aria-label="Enviar"]').click()
    await idle()
    await p.keyboard.press('Escape'); await p.keyboard.press('Shift+Digit1'); await p.waitForTimeout(2000)
    at('arregloFin')
    const doc = (await p.evaluate(() => localStorage.getItem('trazo.doc'))) ?? 'null'
    nuevos = solapes(doc).filter((x) => !base.has(x))
    console.log('tras el arreglo, solapes nuevos', nuevos)
    writeFileSync(`${out}/doc.json`, doc)
  }
  const resta = await p.locator('.turn').last().innerText()
  await p.getByRole('tab', { name: 'Recursos' }).click(); await p.waitForTimeout(600)
  const modes = p.locator('[aria-label="Modo del documento"] [role="radio"]')
  at('tema')
  await modes.nth(1).click(); await p.waitForTimeout(2600)
  await shot('oscuro')
  await modes.nth(0).click(); await p.waitForTimeout(2200)
  at('temaFin')
  await p.locator('button[aria-label="Ver en movimiento"]').click()
  const fr = p.frameLocator('.web-preview iframe')
  await fr.locator('body').waitFor(); await p.waitForTimeout(1500)
  await p.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('.web-preview iframe')!; f.style.width = '390px'; f.style.maxWidth = '390px'; f.style.flex = 'none'; f.style.height = 'calc(100% - 60px)' })
  await p.waitForTimeout(1500)
  at('movil')
  await p.mouse.move(W / 2, H / 2)
  const scroll = async (to: number, steps = 30) => { for (let i = 0; i < steps; i++) { await p.mouse.wheel(0, to / steps); await p.waitForTimeout(45) } }
  await scroll(2600, 50); await p.waitForTimeout(600)
  await shot('movil')
  const mtoggle = fr.locator('.v-mob [data-theme-toggle]').first()
  if (await mtoggle.count()) { await scroll(-2600, 25); await p.waitForTimeout(300); await mtoggle.click(); await p.waitForTimeout(1500); await scroll(1800, 40); await p.waitForTimeout(600); await shot('movil-oscuro'); await scroll(-1800, 20); await mtoggle.click(); await p.waitForTimeout(800) }
  at('movilFin')
  await p.evaluate(() => { const f = document.querySelector<HTMLIFrameElement>('.web-preview iframe')!; f.style.width = ''; f.style.maxWidth = ''; f.style.flex = ''; f.style.height = '' })
  await p.waitForTimeout(2000)
  at('final')
  await shot('final')
  await p.waitForTimeout(4500)
  writeFileSync(`${out}/web.txt`, await fr.locator('body').innerText())
  at('cierre')
  await ctx.close(); await b.close()
  const webm = readdirSync(`${out}/rec-cola`).find((x) => x.endsWith('.webm'))!
  renameSync(`${out}/rec-cola/${webm}`, `${out}/app-cola.webm`)
  writeFileSync(`${out}/marcas-cola.json`, JSON.stringify({ mark, resta, nuevos, perdidos, errores }, null, 1))
  console.log(JSON.stringify({ mark, resta, nuevos, errores }, null, 1))
} else {
  const { mark } = JSON.parse(readFileSync(`${out}/marcas.json`, 'utf8')) as { mark: Record<string, number> }
  const cola = (JSON.parse(readFileSync(`${out}/marcas-cola.json`, 'utf8')) as { mark: Record<string, number> }).mark
  const b = await chromium.launch()
  const datos = (f: string, tipo: string) => `data:${tipo};base64,${readFileSync(f).toString('base64')}`
  const fuente = datos(font, 'font/woff2')
  // Rótulo: una franja abajo a la izquierda, PNG transparente para superponer.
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
  const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '24', '-pix_fmt', 'yuv420p', '-r', '30', '-an']
  const parts: string[] = []
  /** Un tramo de la grabación (de a a z, en segundos), acelerado a `dur` segundos si hace falta, con su rótulo. */
  const tramo = (k: string, a: number, z: number, dur: number | null, png?: string, src = 'app.webm') => {
    const f = `${out}/p-${k}.mp4`
    const speed = dur ? Math.max(1, (z - a) / dur) : 1
    const vf = `setpts=PTS/${speed.toFixed(4)},fps=30,scale=${W}:${H},setsar=1`
    const args = ['-v', 'error', '-y', '-ss', a.toFixed(2), '-t', (z - a).toFixed(2), '-i', `${out}/${src}`]
    if (png) execFileSync('ffmpeg', [...args, '-i', png, '-filter_complex', `[0:v]${vf}[v];[v][1:v]overlay=0:0`, ...enc, f])
    else execFileSync('ffmpeg', [...args, '-vf', vf, ...enc, f])
    parts.push(f)
  }
  const fija = (k: string, png: string, secs: number) => {
    const f = `${out}/p-${k}.mp4`
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', String(secs), '-i', png, '-vf', `fps=30,scale=${W}:${H},setsar=1`, ...enc, f])
    parts.push(f)
  }
  fija('intro', await tarjeta('intro', `<div style="height:100%;display:flex;flex-direction:column;justify-content:center;padding:0 180px;gap:24px"><div style="font-size:84px;font-weight:600;letter-spacing:-0.04em">Así he hecho mi nueva web</div><div style="font-size:34px;color:#a6aab5">Daniel Martin · danimartin.dev, en Trazo, de principio a fin</div></div>`), 2.6)
  tramo('encargo', mark.inicio, mark.escrito, 5, await rotulo('encargo', '1. El encargo', '"Rehaz mi web personal con estilo Apple"'))
  tramo('modelo', mark.escrito, mark.modelo, 5.5, await rotulo('modelo', '2. ¿Claude o Gemini?', 'Elijo modelo y "Sistema cerrado"'))
  {
    const bm = (JSON.parse(readFileSync(`${out}/marcas-brujula.json`, 'utf8')) as { mark: Record<string, number> }).mark
    const f = `${out}/p-brujula.mp4`, png = await rotulo('brujula', '3. La brújula', 'Ideas de langchain, framer y degradados japoneses, sin calcar')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', (bm.envio - 0.2).toFixed(2), '-t', (bm.fin - bm.envio + 0.2).toFixed(2), '-i', `${out}/app-brujula.webm`, '-i', png, '-filter_complex',
      `[0:v]fps=30,scale=${W}:${H},setsar=1,split[a][b];[b]crop=292:500:1632:150,scale=584:1000:flags=lanczos,pad=592:1008:4:4:color=0x2997ff[z];[a][z]overlay=1000:40:enable='gte(t,${(bm.leer - bm.envio + 1.4).toFixed(2)})'[c];[c][1:v]overlay=0:0`, ...enc, f])
    parts.push(f)
  }
  {
    // Sin los tramos de lienzo quieto (medidos con el brillo del lienzo en la grabación): la identidad, el arranque de la web, el formulario y el final.
    const png = await rotulo('construye', '4. La web se construye sola', 'Acelerado')
    const tramos: [number, number][] = [[(mark.brujula ?? mark.envio) + 1, 91], [205, 265], [346, 391], [469, mark.fin]]
    const total = tramos.reduce((n, [a, z]) => n + z - a, 0)
    tramos.forEach(([a, z], k) => tramo(`construye-${k}`, a, z, ((z - a) / total) * 15, png))
  }
  tramo('resta', cola.resta - 0.3, cola.restaFin, 5, await rotulo('resta', '5. Pasada de resta', 'Quita lo que sobra; no añade nada'), 'app-cola.webm')
  tramo('arreglo', cola.arreglo, cola.arregloFin, 4.5, await rotulo('arreglo', 'La resta no borra textos', 'Si sobra uno, se lo pido yo'), 'app-cola.webm')
  fija('antes-despues', await tarjeta('ad', `<div style="display:grid;grid-template-columns:1fr 1fr;gap:40px;padding:150px 64px 0">${[['ad-doc-antes', 'Antes'], ['ad-doc', 'Después']].map(([f, t]) => `<figure style="margin:0;display:flex;flex-direction:column;gap:20px"><figcaption style="font-size:40px;font-weight:600">${t}</figcaption><img src="${datos(`${out}/${f}.png`, 'image/png')}" style="width:100%;border-radius:12px;display:block"></figure>`).join('')}</div>`), 3.5)
  tramo('tema', cola.tema, cola.temaFin, 5, await rotulo('tema', '6. Claro y oscuro', 'El mismo diseño, dos temas de verdad'), 'app-cola.webm')
  tramo('movil', cola.movil, cola.movilFin, 7, await rotulo('movil', 'Y a 390 px', 'Su versión móvil, diseñada aparte'), 'app-cola.webm')
  tramo('final', cola.final, cola.final + 4.5, null, await rotulo('final', '¡Hecha en Trazo!', 'danimartin.dev · Daniel Martin'), 'app-cola.webm')
  await b.close()
  writeFileSync(`${out}/lista.txt`, parts.map((x) => `file '${x}'`).join('\n'))
  mkdirSync('demo', { recursive: true })
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${out}/lista.txt`, '-c', 'copy', '-movflags', '+faststart', 'demo/trazo-web-apple-x.mp4'])
  console.log('demo/trazo-web-apple-x.mp4')
}
void ((x: Page) => x)
