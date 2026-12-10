// Código → diseño: una web por URL como capas, un tokens.css como variables y un componente .tsx recreado por Claude.
import { commit, getState, select } from './store.ts'
import { absBounds, defaults, insertNode, newId, normalizeDoc, type Doc, type TNode } from './doc.ts'
import type { Variable } from '../shared/ops.ts'
import { runAI } from './agent/runner.ts'
import { importSvgText } from './commands.ts'
import { zoomToFit } from './keys.ts'

/** Sitio libre a la derecha de todo lo que hay. */
function freeX(doc: Doc) {
  return doc.root.reduce((m, id) => Math.max(m, absBounds(doc, id).x + absBounds(doc, id).w), -160) + 160
}

interface WebNode { id: string; parent: string | null; type: 'frame' | 'text' | 'image'; x: number; y: number; w: number; h: number; [k: string]: unknown }

/** Pide al servidor la web (la abre con Playwright) y la pone como un frame con sus capas. */
export async function importWebUrl(url: string): Promise<string | null> {
  const res = await fetch('/api/importar-web', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) })
  const j = await res.json().catch(() => null)
  if (!res.ok || !j?.nodes) return j?.error ?? 'No se pudo importar esa web.'
  let d = getState().doc
  const host = new URL(url).hostname
  const rootId = newId(d, `web ${host}`)
  const x0 = freeX(d)
  d = insertNode(d, { ...defaults('frame', rootId), name: j.title || host, x: x0, y: 0, w: j.w, h: j.h, fill: j.bg, clip: true })
  const ids = new Map<string, string>()
  const abs = new Map<string, { x: number; y: number }>()
  const pref = rootId.slice(0, 20)
  for (const n of j.nodes as WebNode[]) {
    const id = `${pref}-${n.id}`
    ids.set(n.id, id)
    abs.set(n.id, { x: n.x, y: n.y })
    const parent = n.parent ? ids.get(n.parent) ?? rootId : rootId
    const pa = n.parent ? abs.get(n.parent) ?? { x: 0, y: 0 } : { x: 0, y: 0 }
    const clean: Partial<TNode> = Object.fromEntries(Object.entries(n).filter(([k, v]) => v !== undefined && v !== null && !['id', 'parent', 'type'].includes(k)))
    const node: TNode = { ...defaults(n.type, id), ...clean, id, parent, children: [], x: n.x - pa.x, y: n.y - pa.y,
      ...(n.type === 'text' && { fontSize: Math.min(480, Math.max(4, Number(n.fontSize) || 16)), fontWeight: Math.min(900, Math.max(100, Number(n.fontWeight) || 400)) }),
      ...(n.shadow ? {} : { shadow: null }) } as TNode
    if (n.type === 'frame') node.clip = false
    d = insertNode(d, node)
  }
  commit(normalizeDoc(d))
  select([rootId])
  requestAnimationFrame(() => zoomToFit([rootId]))
  return null
}

/** Color de CSS (cualquier formato que entienda el navegador) a #hex. */
function cssColor(v: string): string | null {
  const probe = document.createElement('span')
  probe.style.color = ''
  probe.style.color = v
  if (!probe.style.color) return null
  document.body.appendChild(probe)
  const c = getComputedStyle(probe).color
  probe.remove()
  const m = c.match(/rgba?\(([^)]+)\)/)
  if (!m) return null
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
  const h = (x: number) => Math.round(x).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}${a < 0.99 ? h(a * 255) : ''}`
}

/**
 * tokens.css → variables. Lee las propiedades --x de :root y @theme (modo claro) y de .dark, [data-theme=dark] o
 * @media (prefers-color-scheme: dark) (modo oscuro). Colores, números (px, rem) y textos.
 */
export function importTokens(css: string): number {
  const light = new Map<string, string>()
  const dark = new Map<string, string>()
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const darkMedia = clean.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?\})\s*\}/)?.[1] ?? ''
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim()
    const target = /\.dark|data-theme=["']?dark|\[data-mode=["']?dark/.test(sel) || darkMedia.includes(m[2]) ? dark : light
    for (const d of m[2].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) target.set(d[1], d[2].trim())
  }
  if (!light.size && !dark.size) return 0
  const doc = getState().doc
  const vars = [...(doc.variables ?? [])]
  for (const name of new Set([...light.keys(), ...dark.keys()])) {
    const raw = [light.get(name), dark.get(name)]
    const id = name.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48)
    const colors = raw.map((v) => (v ? cssColor(v) : null))
    let v: Variable
    if (colors.some(Boolean) && raw.every((x, i) => !x || colors[i])) v = { id, name, type: 'color', values: { light: colors[0] ?? colors[1]!, ...(colors[1] && { dark: colors[1] }) } }
    else if (raw.every((x) => !x || /^-?[\d.]+(px|rem)?$/.test(x))) {
      const n = (x?: string) => (x ? parseFloat(x) * (x.endsWith('rem') ? 16 : 1) : undefined)
      v = { id, name, type: 'number', values: { light: n(raw[0]) ?? n(raw[1])!, ...(raw[1] && { dark: n(raw[1])! }) } }
    } else v = { id, name, type: 'string', values: { light: raw[0] ?? raw[1]!, ...(raw[1] && { dark: raw[1] }) } }
    const i = vars.findIndex((x) => x.id === id)
    if (i >= 0) vars[i] = v
    else vars.push(v)
  }
  commit({ ...doc, variables: vars, modes: doc.modes ?? ['light', 'dark'] })
  return light.size + dark.size
}

/** Un componente de React (o HTML): Claude lo recrea en el lienzo como componente, con las variables que haya. */
export function importComponent(code: string, name: string) {
  const prompt = `Recrea en el lienzo este componente de código (${name}) como un componente principal de Trazo ("main": true) en un frame nuevo a la derecha de lo que hay: misma estructura, textos, colores y tamaños, con auto layout donde el código use flex o grid y atando los colores a las variables del documento si coinciden. Sus props de texto son los textos por defecto.\n\n\`\`\`\n${code.slice(0, 16000)}\n\`\`\``
  runAI(prompt)
}

/** Abre un archivo y decide qué hacer según su tipo: SVG, tokens (.css) o componente (.tsx, .jsx, .html). */
export function importFile() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.svg,.css,.tsx,.jsx,.ts,.js,.html,.vue,.svelte'
  input.onchange = async () => {
    const f = input.files?.[0]
    if (!f) return
    const text = await f.text()
    if (/\.svg$/i.test(f.name) || /^\s*(<\?xml[^>]*>\s*)?<svg/i.test(text)) { if (!importSvgText(text)) alert('No se ha podido leer ese SVG.') }
    else if (/\.css$/i.test(f.name)) { if (!importTokens(text)) alert('Ese CSS no tiene variables (--nombre: valor).') }
    else importComponent(text, f.name)
  }
  input.click()
}

export function exportReactZip() {
  return import('./codegen.ts').then(async ({ frameToReact }) => {
    const { exportTarget } = await import('./io.ts')
    const { zip } = await import('./zip.ts')
    const id = exportTarget()
    if (!id) return alert('No hay ningún frame que exportar')
    const { bakeTreated } = await import('./treat.ts')
    const d = await bakeTreated(getState().doc)
    const files: { name: string; text: string; data?: Uint8Array }[] = frameToReact(d, id)
    // Las letras propias que usa (las lee tokens.css desde fonts/).
    const { LOCAL_FONTS } = await import('./paint.ts')
    for (const f of new Set(Object.values(d.nodes).filter((n) => n.type === 'text').map((n) => n.fontFamily))) {
      const lf = LOCAL_FONTS[f]
      const buf = lf && (await fetch(`/fonts/${lf.file}`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null))
      if (buf) files.push({ name: `fonts/${lf.file}`, text: '', data: new Uint8Array(buf) })
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(zip(files))
    a.download = `${d.nodes[id].name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'frame'}-react.zip`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  })
}
