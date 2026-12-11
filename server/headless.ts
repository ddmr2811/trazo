// Trazo sin interfaz: leer, aplicar operaciones, pedir a Claude, exportar y capturar un .trazo.json.
// Lo usan el CLI (bin/trazo.ts) y el servidor MCP (bin/trazo-mcp.ts). Pedir a Claude y capturar usan el servidor de
// Trazo en marcha (TRAZO_URL): la clave de la IA sigue solo en él.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { opSchema, docSchema, type Doc, type Op } from '../shared/ops.ts'
import { COMPONENTS } from '../shared/components/index.ts'
import { applyOp, emptyDoc, normalizeDoc, OpError } from '../src/doc.ts'
import { describeDoc, SYSTEM_PROMPT } from './prompt.ts'
import { resolveIcon } from './icons.ts'
import { resolvePhotos } from './photos.ts'
import { limpiaOp } from './ortografia.ts'

const TRAZO_URL = (process.env.TRAZO_URL ?? 'http://127.0.0.1:8810').replace(/\/$/, '')

export function load(file: string): Doc {
  if (!existsSync(file)) throw new Error(`No existe ${file} (créalo con «nuevo»)`)
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const r = docSchema.safeParse(raw)
  if (!r.success) throw new Error(`No es un documento de Trazo: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`)
  return normalizeDoc(raw as Doc)
}
export const save = (file: string, doc: Doc) => writeFileSync(file, JSON.stringify(doc, null, 1))
export function create(file: string, name = 'Sin título') {
  const d = { ...emptyDoc(), name }
  save(file, d)
  return d
}

export function summary(doc: Doc, selection: string[] = []) {
  return describeDoc(doc, selection)
}

/** Formato de las operaciones (lo mismo que sabe el Claude de Trazo). */
export const instructions = () => SYSTEM_PROMPT

/** Aplica operaciones (array o JSON Lines): las valida, pone iconos y fotos, y dice qué pasó con cada una. */
export async function apply(doc: Doc, input: string | unknown[]): Promise<{ doc: Doc; results: string[] }> {
  const list: unknown[] = typeof input === 'string'
    ? input.split('\n').map((l) => l.trim().replace(/,$/, '')).filter((l) => l.startsWith('{')).map((l) => { try { return JSON.parse(l) } catch { return { invalid: l } } })
    : input
  const results: string[] = []
  for (const [i, raw] of list.entries()) {
    const r = opSchema.safeParse(raw)
    if (!r.success) { results.push(`${i + 1}: no válida (${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message})`); continue }
    // Como en la app: el nombre de Dani sin tilde y comillas rectas (server/ortografia.ts).
    let op: Op = limpiaOp(r.data)
    if (op.op === 'component') {
      const c = COMPONENTS[op.component]
      const ok = c?.schema.safeParse(op.data)
      if (!ok?.success) { results.push(`${i + 1}: componente «${op.component}» no válido`); continue }
    }
    op = await resolvePhotos(resolveIcon(op))
    try {
      doc = applyOp(doc, op)
      results.push(`${i + 1}: ${op.op === 'note' ? op.text : `${op.op} ${'id' in op ? op.id : ''}`} ✓`)
    } catch (e) {
      results.push(`${i + 1}: ${e instanceof OpError ? e.message : (e as Error).message}`)
    }
  }
  return { doc, results }
}

/** Pide un diseño o un cambio al Claude de Trazo (por su servidor) y aplica las operaciones que devuelve. */
export async function ask(doc: Doc, prompt: string, selection: string[] = [], review = true, opts: { mode?: 'auto' | 'desde_cero' | 'mejorar_web'; reference?: string } = {}): Promise<{ doc: Doc; note: string; results: string[]; error?: string; modo?: string; cambios?: Op[]; mobile?: string; brujula?: unknown[]; reviewed?: { note: string; results: string[]; before: Doc } }> {
  const mb = { mode: opts.mode ?? 'auto', ...(opts.reference && { reference: opts.reference }) }
  let r = await askOnce(doc, { prompt, doc, selection, history: [], ...mb })
  const cambios = [...r.cambios]
  // Como la app: si una pasada se corta por largo, hasta dos más que siguen con lo que falte.
  const keepGoing = async (cur: typeof r, extra: object) => {
    for (let i = 0; i < 2 && cur.cortado && !cur.error; i++) {
      const c = await askOnce(cur.doc, { prompt, doc: cur.doc, selection: [], history: [], continuar: true, ...mb, ...extra })
      cambios.push(...c.cambios)
      cur = { ...cur, doc: c.doc, results: [...cur.results, ...c.results], error: c.error, cortado: c.cortado }
    }
    return cur
  }
  r = await keepGoing(r, {})
  // Como en la app: la versión móvil (si el servidor la pide) y, si ha creado frames, una revisión con captura.
  const desk = r.doc.root.filter((id) => !doc.nodes[id] && r.doc.nodes[id]?.type === 'frame' && r.doc.nodes[id].w >= 1000)
  let mobile: string | undefined
  if (r.movil && desk.length && !r.error) {
    let m = await askOnce(r.doc, { prompt, doc: r.doc, selection: [], history: [], mobileOf: desk[0], ...mb })
    cambios.push(...m.cambios)
    m = await keepGoing(m, { mobileOf: desk[0] })
    mobile = m.doc.root.find((id) => !r.doc.nodes[id] && m.doc.nodes[id]?.web?.mobile)
    r = { ...r, doc: m.doc, results: [...r.results, ...m.results], error: m.error }
  }
  const frames = r.doc.root.filter((id) => !doc.nodes[id] && r.doc.nodes[id]?.type === 'frame')
  if (!review || r.error || !frames.length) return { ...r, cambios, mobile }
  const rev = await askOnce(r.doc, { prompt, doc: r.doc, selection: [], history: [], review: { frames }, ...mb })
  return { ...r, doc: rev.doc, error: rev.error, brujula: rev.brujula ?? r.brujula, cambios: [...cambios, ...rev.cambios], mobile, reviewed: { note: rev.note, results: rev.results, before: r.doc } }
}

/** Solo la revisión automática (captura y fallos medidos) sobre unos frames ya hechos, como la que va tras generar. */
export async function reviewOnly(doc: Doc, prompt: string, frames: string[], opts: { mode?: 'auto' | 'desde_cero' | 'mejorar_web'; reference?: string } = {}) {
  return askOnce(doc, { prompt, doc, selection: [], history: [], review: { frames }, mode: opts.mode ?? 'auto', ...(opts.reference && { reference: opts.reference }) })
}

async function askOnce(doc: Doc, body: object): Promise<{ doc: Doc; note: string; results: string[]; error?: string; modo?: string; movil?: boolean; cortado?: boolean; cambios: Op[]; brujula?: unknown[]; porDentro?: { fuente: string; paginas: number; lineas: string[] } }> {
  const res = await fetch(`${TRAZO_URL}/api/ai`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok || !res.body) return { doc, note: '', results: [], cambios: [], error: `El servidor de Trazo respondió ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}` }
  const text = await res.text()
  const ops: Op[] = []
  let note = ''
  let error: string | undefined
  let modo: string | undefined, movil = false, cortado = false
  let brujula: unknown[] | undefined
  let porDentro: { fuente: string; paginas: number; lineas: string[] } | undefined
  for (const block of text.split('\n\n')) {
    const ev = block.match(/^event: (\w+)/m)?.[1]
    const data = block.match(/^data: (.*)$/m)?.[1]
    if (!ev || !data) continue
    if (ev === 'op') { const op = JSON.parse(data) as Op; if (op.op === 'note') note ||= op.text; ops.push(op) }
    if (ev === 'error') error = JSON.parse(data).message
    if (ev === 'start') { const d = JSON.parse(data); modo = d.modo ?? modo; movil ||= !!d.movil }
    if (ev === 'cortado') cortado = true
    if (ev === 'brujula') brujula = JSON.parse(data).fuentes
    if (ev === 'pordentro') porDentro = JSON.parse(data)
  }
  const r = await apply(doc, ops)
  return { ...r, note, error, modo, movil, cortado, brujula, porDentro, cambios: ops.filter((o) => o.op === 'cambio') }
}

/** Abre la app de Trazo con el documento (Playwright) para capturar un frame o sacar su HTML. */
async function withApp<T>(doc: Doc, fn: (page: import('playwright').Page) => Promise<T>, size = { width: 1600, height: 1000 }): Promise<T> {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: size })
    await page.addInitScript((d) => { if (!sessionStorage.getItem('x')) { localStorage.clear(); localStorage.setItem('trazo.doc', d); localStorage.setItem('trazo.speed', 'instant'); sessionStorage.setItem('x', '1') } }, JSON.stringify(doc))
    await page.goto(`${TRAZO_URL}/?debug`)
    await page.waitForFunction(() => 'document' in window && (window as unknown as { __trazo?: unknown }).__trazo, null, { timeout: 15000 })
    await page.evaluate(() => document.fonts.ready)
    return await fn(page)
  } finally {
    await browser.close()
  }
}

const pickFrame = (doc: Doc, frame?: string) => frame ?? doc.root.find((r) => doc.nodes[r]?.type === 'frame') ?? doc.root[0]

/** PNG de un frame (por defecto, el primero de la página) a tamaño real. */
export async function capture(doc: Doc, frame?: string, opts: { blurText?: boolean } = {}): Promise<Buffer> {
  const id = pickFrame(doc, frame)
  const n = doc.nodes[id]
  if (!n) throw new Error('No hay nada que capturar')
  const w = Math.ceil(n.w), h = Math.ceil(n.h)
  return withApp(doc, async (page) => {
    // Lienzo a escala 1 con el frame arriba a la izquierda; la ventana, lo bastante grande para que quepa entero.
    await page.evaluate(([x, y]) => (window as unknown as { __trazo: { setState: (p: object) => Promise<void> } }).__trazo.setState({ camera: { x: -x + 40, y: -y + 40, z: 1 }, selection: [] }), [n.x, n.y])
    await page.waitForTimeout(500)
    const el = page.locator(`.world [data-node="${id}"]`).first()
    // Que terminen de cargar las fotos (o de fallar), hasta 10 s.
    await page.waitForFunction(() => [...document.querySelectorAll('.world img')].every((i) => (i as HTMLImageElement).complete), null, { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(500)
    // Para el juez: los textos difuminados (tiene que adivinar a qué se dedica sin leer).
    if (opts.blurText) await page.evaluate((ids) => ids.forEach((t) => { const e = document.querySelector<HTMLElement>(`.world [data-node="${CSS.escape(t)}"]`); if (e) e.style.filter = 'blur(10px)' }), Object.values(doc.nodes).filter((n) => n.type === 'text').map((n) => n.id))
    return el.screenshot({ animations: 'disabled' })
  }, { width: Math.max(1200, w + 700), height: Math.max(900, h + 200) })
}

export async function html(doc: Doc, frame?: string): Promise<string> {
  return withApp(doc, (page) => page.evaluate((i) => (window as unknown as { __trazo: { html: (i: string) => Promise<string> } }).__trazo.html(i), pickFrame(doc, frame)))
}

export async function react(doc: Doc, frame?: string): Promise<Buffer> {
  const { frameToReact } = await import('../src/codegen.ts')
  const { zip } = await import('../src/zip.ts')
  return Buffer.from(await zip(frameToReact(doc, pickFrame(doc, frame))).arrayBuffer())
}
