// Hojas de #113: modo normal frente a las 4 direcciones del experimento, a 1440 (claro y oscuro) y a 390, con la nota del
// crítico y si el objeto protagonista va en capas con el texto. Y una hoja con la referencia de pen.dev.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { html } from '../../server/headless.ts'
import { ENCARGOS } from './encargos113.ts'

type N = { id: string; type: string; parent: string | null; children: string[]; x: number; y: number; w: number; h: number; name: string; src?: string; fontSize?: number; web?: { mobile?: boolean }; overrides?: Record<string, { src?: string }> }
type D = { root: string[]; nodes: Record<string, N> }
const OUT = 'tmp/e113/hojas'
mkdirSync(OUT, { recursive: true })
const abs = (d: D, id: string) => { let x = 0, y = 0; for (let n: N | undefined = d.nodes[id]; n; n = n.parent ? d.nodes[n.parent] : undefined) { x += n.x; y += n.y } return { x, y, w: d.nodes[id].w, h: d.nodes[id].h } }
const bajo = (d: D, id: string): string[] => [id, ...(d.nodes[id]?.children ?? []).flatMap((c) => bajo(d, c))]
/** ¿El objeto protagonista se solapa con un titular grande (en capas con el texto)? */
export function enCapas(d: D, frame: string) {
  const ids = bajo(d, frame)
  const protas = ids.filter((i) => d.nodes[i].type === 'image' && (d.nodes[i].src ?? '').includes(';protagonista='))
  const titulares = ids.filter((i) => d.nodes[i].type === 'text' && (d.nodes[i].fontSize ?? 0) >= 56)
  const cruza = (a: string, b: string) => { const p = abs(d, a), q = abs(d, b); return Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 20 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 20 }
  const capa = protas.some((p) => titulares.some((t) => cruza(p, t)))
  // Delante o detrás: el orden de dibujo (lo que va después, encima).
  const orden = new Map(ids.map((x, i) => [x, i]))
  const delante = protas.some((p) => titulares.some((t) => cruza(p, t) && orden.get(p)! > orden.get(t)!))
  return { protagonistas: protas.length, enCapas: capa, delante, sangra: protas.some((p) => { const a = abs(d, p), f = abs(d, frame); return a.x < f.x || a.x + a.w > f.x + f.w }) }
}
const critica = (log: string) => {
  const lineas = log.split('\n').filter((l) => l.startsWith('experimento: crítica'))
  return lineas
}
const b = await chromium.launch()
const tomar = async (h: string, w: number, tema: string, f: string, alto: number) => {
  const p = await b.newPage({ viewport: { width: w, height: 900 } })
  await p.addInitScript((t) => { try { localStorage.setItem('trazo-tema', t) } catch {} }, tema)
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.continue())
  await p.setContent(h, { waitUntil: 'load' })
  await p.evaluate((t) => { document.documentElement.dataset.theme = t }, tema)
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(700)
  await p.screenshot({ path: f, fullPage: true })
  await p.screenshot({ path: f.replace('.png', '-alto.png'), clip: { x: 0, y: 0, width: w, height: alto } })
  await p.close()
  return f.replace('.png', '-alto.png')
}
const src = (f: string) => `data:image/png;base64,${readFileSync(f).toString('base64')}`
const resumen: Record<string, unknown> = {}
const log = existsSync('/tmp/trazo-exp.log') ? readFileSync('/tmp/trazo-exp.log', 'utf8') : ''
for (const e of ENCARGOS) {
  const filas: { etiqueta: string; imgs: string[]; info: string }[] = []
  const normal = JSON.parse(readFileSync(`tmp/e113/normal-${e.id}.json`, 'utf8')) as D
  const exp = JSON.parse(readFileSync(`tmp/e113/exp-${e.id}.json`, 'utf8')) as D
  const desk = (d: D, ok: (n: N) => boolean) => d.root.filter((id) => d.nodes[id]?.type === 'frame' && d.nodes[id].w >= 1000 && !d.nodes[id].web?.mobile && !/identidad/i.test(d.nodes[id].name) && ok(d.nodes[id]))
  const fn = desk(normal, () => true).sort((a, z) => normal.nodes[z].h - normal.nodes[a].h)[0]
  const dirs = desk(exp, (n) => /^[A-D] · /.test(n.name)).sort((a, z) => exp.nodes[a].name.localeCompare(exp.nodes[z].name))
  const tandas: [string, D, string][] = [['Normal', normal, fn], ...dirs.map((id) => [exp.nodes[id].name, exp, id] as [string, D, string])]
  const info: Record<string, unknown> = {}
  for (const [etq, d, id] of tandas) {
    const h = await html(d as never, id)
    const k = `${e.id}-${etq.slice(0, 1) === 'N' ? 'normal' : etq.slice(0, 1)}`
    writeFileSync(`${OUT}/${k}.html`, h)
    const imgs = [await tomar(h, 1440, 'light', `${OUT}/${k}-1440-claro.png`, 1800), await tomar(h, 1440, 'dark', `${OUT}/${k}-1440-oscuro.png`, 1800), await tomar(h, 390, 'light', `${OUT}/${k}-390.png`, 1600)]
    const capas = etq === 'Normal' ? null : enCapas(d, id)
    info[etq] = capas
    filas.push({ etiqueta: etq, imgs, info: capas ? `protagonista: ${capas.protagonistas} · en capas con el titular: ${capas.enCapas ? `sí (${capas.delante ? 'delante' : 'detrás'})` : 'no'}${capas.sangra ? ' · sangra' : ''}` : 'modo normal' })
  }
  resumen[e.id] = info
  const p = await b.newPage({ viewport: { width: 2200, height: 900 } })
  await p.setContent(`<html><body style="margin:0;background:#e9e7e2;font:18px/1.4 system-ui;color:#111"><div style="padding:24px">
<h1 style="margin:0 0 4px;font-size:28px">${e.nombre} · modo normal frente al experimento (4 direcciones)</h1><p style="margin:0 0 14px;color:#444">${e.prompt}</p>
<div style="display:grid;grid-template-columns:220px 1fr 1fr 300px;gap:14px;align-items:start;font-weight:600"><div></div><div>1440 · claro</div><div>1440 · oscuro</div><div>390</div></div>
${filas.map((f) => `<div style="display:grid;grid-template-columns:220px 1fr 1fr 300px;gap:14px;align-items:start;margin-top:14px"><div><b>${f.etiqueta}</b><br><span style="font-size:14px;color:#555">${f.info}</span></div>${f.imgs.map((i) => `<img src="${src(i)}" style="width:100%;border:1px solid #bbb">`).join('')}</div>`).join('')}
</div></body></html>`)
  await p.waitForTimeout(800)
  await p.screenshot({ path: `${OUT}/hoja-${e.id}.png`, fullPage: true })
  await p.close()
}
// Lado a lado con la referencia de pen.dev: su hoja y las portadas de las 8 direcciones.
const ref = process.env.TRAZO_REF_PENDEV ?? ''
const portadas = ENCARGOS.flatMap((e) => ['A', 'B', 'C', 'D'].map((l) => `${OUT}/${e.id}-${l}-1440-claro-alto.png`)).filter((f) => existsSync(f))
const p = await b.newPage({ viewport: { width: 2400, height: 900 } })
await p.setContent(`<html><body style="margin:0;background:#111;color:#eee;font:18px/1.4 system-ui"><div style="padding:24px;display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start">
${ref ? '' : ''}<div><h2 style="margin:0 0 8px">Referencia: pen.dev, Experiment Mode (solo nivel, no se copia)</h2><img src="data:image/jpeg;base64,${readFileSync(ref).toString('base64')}" style="width:100%"></div>
<div><h2 style="margin:0 0 8px">Trazo, modo experimento: las 8 portadas (2 encargos × 4)</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${portadas.map((f) => `<img src="${src(f)}" style="width:100%;aspect-ratio:1440/900;object-fit:cover;object-position:top">`).join('')}</div></div>
</div></body></html>`)
await p.waitForTimeout(800)
await p.screenshot({ path: `${OUT}/hoja-pendev.png`, fullPage: true })
await b.close()
writeFileSync(`${OUT}/resumen.json`, JSON.stringify({ capas: resumen, critica: critica(log) }, null, 1))
console.log(JSON.stringify(resumen, null, 1)); console.log(critica(log).join('\n'))
