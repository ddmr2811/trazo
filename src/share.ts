// Compartir (enlace de solo lectura), modo diapositivas y exportar a PDF.
import { toJpeg } from 'html-to-image'
import { getState, restore, setState, VIEWER } from './store.ts'
import { normalizeDoc, pagesOf, type Doc } from './doc.ts'
import { zoomToFit } from './keys.ts'
import { fittedTo, stopFly } from './canvas/Canvas.tsx'
import { download, safeName } from './io.ts'

/** Sube una copia del documento y devuelve el enlace de solo lectura (con todas sus páginas). */
export async function shareLink(): Promise<string> {
  const d = getState().doc
  const doc = { ...d, pages: d.pages ? pagesOf(d) : undefined }
  const res = await fetch('/api/compartir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ doc }) })
  const j = await res.json()
  if (!res.ok) throw new Error(j.error ?? 'No se pudo compartir')
  return `${location.origin}${j.url}`
}

/** Visor: carga el documento compartido, sin edición ni IA. */
export async function startViewer() {
  if (!VIEWER) return
  try {
    const res = await fetch(`/api/compartido/${VIEWER}`)
    if (!res.ok) throw new Error()
    const doc = normalizeDoc((await res.json()) as Doc)
    document.title = `${doc.name} · Trazo`
    restore({ doc, viewerReady: true, past: [], future: [], embed: { ...getState().embed, readOnly: true, titulo: doc.name } })
    requestAnimationFrame(() => zoomToFit())
  } catch {
    restore({ embed: { ...getState().embed, readOnly: true, titulo: 'No se pudo abrir el enlace compartido' } })
  }
}

/** Diapositivas: los frames de nivel superior de la página, por filas (de arriba abajo) y de izquierda a derecha. */
export function slides(doc: Doc = getState().doc): string[] {
  const frames = doc.root.map((id) => doc.nodes[id]).filter((n) => n?.type === 'frame' && !n.hidden)
  return frames.sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? a.y - b.y : a.x - b.x)).map((n) => n.id)
}

export function present(i: number | null) {
  stopFly()
  const list = slides()
  if (i === null || !list.length) {
    setState({ presenting: null, selection: [] })
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    requestAnimationFrame(() => zoomToFit())
    return
  }
  const k = Math.max(0, Math.min(list.length - 1, i))
  if (getState().presenting === null) document.documentElement.requestFullscreen?.().catch(() => {})
  setState({ presenting: k, selection: [], hover: null })
  // Esperar a que se oculten los paneles (cambia el tamaño del lienzo) antes de encuadrar.
  requestAnimationFrame(() => requestAnimationFrame(() => fitSlide(list[k])))
}

function fitSlide(id: string) {
  const el = document.querySelector('.canvas')!.getBoundingClientRect()
  const n = getState().doc.nodes[id]
  if (!n) return
  const pad = 32
  const z = Math.min((el.width - pad * 2) / n.w, (el.height - pad * 2) / n.h)
  fittedTo(el.width, el.height)
  setState({ camera: { z, x: el.width / 2 - (n.x + n.w / 2) * z, y: el.height / 2 - (n.y + n.h / 2) * z } })
}

/** PDF con un frame por página (imagen a 2×, a su tamaño real en puntos). Sin dependencias: un PDF mínimo con JPEG. */
export async function exportPdf() {
  const s = getState()
  const ids = slides(s.doc)
  if (!ids.length) return alert('No hay frames que exportar en esta página')
  const pages: { w: number; h: number; jpg: Uint8Array; pw: number; ph: number }[] = []
  for (const id of ids) {
    const n = s.doc.nodes[id]
    const el = document.querySelector<HTMLElement>(`.world [data-node="${CSS.escape(id)}"]`)
    if (!el) continue
    const url = await toJpeg(el, { pixelRatio: 2, quality: 0.92, width: n.w, height: n.h, backgroundColor: '#ffffff', style: { left: '0', top: '0', margin: '0', transform: 'none' }, cacheBust: false })
    const jpg = new Uint8Array(await (await fetch(url)).arrayBuffer())
    const size = await new Promise<{ w: number; h: number }>((ok) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.src = url })
    pages.push({ w: n.w, h: n.h, jpg, pw: size.w, ph: size.h })
  }
  download(`${safeName(s.doc.name)}.pdf`, pdf(pages))
}

function pdf(pages: { w: number; h: number; jpg: Uint8Array; pw: number; ph: number }[]): Blob {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); size += b.length }
  const obj = (n: number, body: () => void) => { offsets[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n') }
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  const kids = pages.map((_, i) => 3 + i * 3)
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'))
  obj(2, () => put(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${pages.length} >>`))
  pages.forEach((p, i) => {
    const page = 3 + i * 3, img = page + 1, content = page + 2
    // 1 px del diseño = 0,75 pt (96 ppp a 72 ppp), como al imprimir una web.
    const W = Math.round(p.w * 0.75 * 100) / 100, H = Math.round(p.h * 0.75 * 100) / 100
    obj(page, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im${i} ${img} 0 R >> >> /Contents ${content} 0 R >>`))
    obj(img, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`); put(p.jpg); put('\nendstream') })
    const draw = `q ${W} 0 0 ${H} 0 0 cm /Im${i} Do Q`
    obj(content, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`))
  })
  const xref = size
  const n = 3 + pages.length * 3
  put(`xref\n0 ${n}\n0000000000 65535 f \n`)
  for (let i = 1; i < n; i++) put(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  put(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' })
}
