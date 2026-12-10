// Fotos con el tratamiento de la marca (doc.brand.image): las trata el servidor (/api/img con t, tinta, papel y
// ancho), así que el lienzo, el PNG y el PDF las ven igual. Al exportar HTML o React se incrustan ya tratadas.
import type { Doc, TNode, Treat } from '../shared/ops.ts'

/** El tratamiento que lleva una imagen: el de la marca, salvo que sea rawImage o no sea una foto de fuera. */
export const treatOf = (doc: Pick<Doc, 'brand'>, n: Pick<TNode, 'type' | 'src' | 'rawImage'>): Treat | null =>
  n.type === 'image' && !n.rawImage && n.src.startsWith('https://') ? doc.brand?.image ?? null : null

export function imgUrl(src: string, treat: Treat | null = null, w = 1200): string {
  if (!src.startsWith('https://')) return src
  const q = new URLSearchParams({ url: src })
  if (treat) {
    q.set('t', treat.type)
    if (treat.ink) q.set('ink', treat.ink)
    if (treat.paper) q.set('paper', treat.paper)
    q.set('w', String(Math.round(w)))
  }
  return `/api/img?${q}`
}

/** Copia del documento con las fotos tratadas incrustadas (data URL), para exportar sin depender de este servidor. */
export async function bakeTreated(doc: Doc): Promise<Doc> {
  const nodes = { ...doc.nodes }
  await Promise.all(Object.values(doc.nodes).map(async (n) => {
    const t = treatOf(doc, n)
    if (!t) return
    const blob = await fetch(imgUrl(n.src, t, n.w)).then((r) => (r.ok ? r.blob() : null)).catch(() => null)
    if (!blob) return
    const url = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsDataURL(blob) })
    nodes[n.id] = { ...n, src: url }
  }))
  return { ...doc, nodes }
}
