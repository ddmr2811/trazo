// Bancos de fotos gratuitos (Pexels, Unsplash, Pixabay), por su API oficial. Cada uno se activa solo si
// su clave está en el entorno; sin clave se salta. Se buscan a la vez, con un tope de 3 s cada uno.
// Normas de uso que se respetan:
// - Pexels: enlace a la foto y al autor en Pexels (va en el crédito).
// - Unsplash: se enlaza su URL de imagen (hotlink), crédito «autor en Unsplash» con utm, y aviso a su
//   download_location cuando una foto se usa de verdad.
// - Pixabay: las búsquedas se guardan 24 h y no se enlazan sus URL de forma permanente: la foto elegida
//   se descarga y va incrustada en el documento (data:, 960 px).

/** De dónde sale una foto: para poder citarla o pagar su licencia después. */
export interface Credit {
  source: string
  author: string
  license: string
  link: string
  authorLink?: string
}

export interface Cand {
  url: string
  title: string
  /** Título, categorías o etiquetas y descripción, en minúsculas. */
  text: string
  cats: string
  /** Título y descripción con sus mayúsculas. */
  raw: string
  year: number | null
  rank: number
  /** Desempate entre bancos: Pexels > Unsplash > Pixabay > Commons. */
  prio: number
  /** De un banco de stock (gente de stock, no personas concretas). */
  stock?: boolean
  credit?: Credit
  /** Si la URL de búsqueda no es la definitiva (Pixabay se descarga). */
  final?: () => Promise<string>
  /** Aviso al banco cuando la foto se usa (Unsplash). */
  onUse?: () => void
}

const TIMEOUT = 3000
const UTM = 'utm_source=trazo&utm_medium=referral'

type Provider = { name: string; env: string; ttl: number; search: (key: string, q: string, w: number, h: number) => Promise<Cand[]> }

const orient = (w: number, h: number) => (w / Math.max(1, h) > 1.2 ? 'landscape' : w / Math.max(1, h) < 0.83 ? 'portrait' : 'square')
const aspect = (pw: number, ph: number, w: number, h: number) => Math.abs(Math.log(pw / Math.max(1, ph) / (w / Math.max(1, h)))) * 6

class Limit extends Error {}

async function getJson(url: string, headers: Record<string, string> = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) })
  // Límite agotado o clave sin permiso: el banco se pone en pausa y se sigue con los demás.
  if (res.status === 403 || res.status === 429) throw new Limit(`respondió ${res.status}`)
  if (!res.ok) throw new Error(`respondió ${res.status}`)
  const left = res.headers.get('x-ratelimit-remaining')
  if (left !== null && Number(left) < 10) console.warn(`fotos: quedan ${left} peticiones esta hora en ${new URL(url).host}`)
  return res.json()
}

type PexelsPhoto = { id: number; width: number; height: number; url: string; alt?: string; photographer: string; photographer_url: string; src: { original: string } }
async function pexels(key: string, q: string, w: number, h: number): Promise<Cand[]> {
  const j = (await getJson(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=15&orientation=${orient(w, h)}`, { authorization: key })) as { photos?: PexelsPhoto[] }
  return (j.photos ?? []).map((p, i) => ({
    url: `${p.src.original}?auto=compress&cs=tinysrgb&w=${Math.min(1920, Math.round(w * 2))}`,
    title: p.alt || `Pexels ${p.id}`,
    text: `${p.alt ?? ''}`.toLowerCase(),
    cats: '',
    raw: p.alt ?? '',
    year: null,
    rank: i + aspect(p.width, p.height, w, h),
    prio: 0,
    stock: true,
    credit: { source: 'Pexels', author: p.photographer, license: 'Licencia de Pexels', link: p.url, authorLink: p.photographer_url },
  }))
}

type UnsplashPhoto = { id: string; width: number; height: number; description?: string | null; alt_description?: string | null; urls: { raw: string }; links: { html: string; download_location: string }; user: { name: string; links: { html: string } }; tags?: { title: string }[] }
async function unsplash(key: string, q: string, w: number, h: number): Promise<Cand[]> {
  const o = orient(w, h) === 'square' ? 'squarish' : orient(w, h)
  const headers = { authorization: `Client-ID ${key}`, 'accept-version': 'v1' }
  const j = (await getJson(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=15&orientation=${o}`, headers)) as { results?: UnsplashPhoto[] }
  return (j.results ?? []).map((p, i) => {
    const raw = [p.alt_description, p.description].filter(Boolean).join('. ')
    const tags = (p.tags ?? []).map((t) => t.title).join('|')
    return {
      url: `${p.urls.raw}&w=${Math.min(1920, Math.round(w * 2))}&q=80&fm=jpg&fit=max`,
      title: p.alt_description || `Unsplash ${p.id}`,
      text: `${raw} ${tags}`.toLowerCase(),
      cats: tags,
      raw,
      year: null,
      rank: i + aspect(p.width, p.height, w, h),
      prio: 1,
      stock: true,
      credit: { source: 'Unsplash', author: p.user.name, license: 'Licencia de Unsplash', link: `${p.links.html}?${UTM}`, authorLink: `${p.user.links.html}?${UTM}` },
      // Unsplash pide avisar a download_location cuando se usa una foto.
      onUse: () => void fetch(p.links.download_location, { headers, signal: AbortSignal.timeout(TIMEOUT) }).catch(() => {}),
    }
  })
}

type PixabayHit = { id: number; pageURL: string; tags: string; webformatURL: string; imageWidth: number; imageHeight: number; user: string; user_id: number }
async function pixabay(key: string, q: string, w: number, h: number): Promise<Cand[]> {
  const o = orient(w, h) === 'portrait' ? 'vertical' : orient(w, h) === 'landscape' ? 'horizontal' : 'all'
  const j = (await getJson(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q.slice(0, 100))}&image_type=photo&per_page=20&safesearch=true&orientation=${o}`)) as { hits?: PixabayHit[] }
  return (j.hits ?? []).map((p, i) => ({
    url: p.webformatURL,
    title: p.tags,
    text: p.tags.toLowerCase(),
    cats: p.tags.replace(/,\s*/g, '|'),
    raw: p.tags,
    year: null,
    rank: i + aspect(p.imageWidth, p.imageHeight, w, h),
    prio: 2,
    stock: true,
    credit: { source: 'Pixabay', author: p.user, license: 'Licencia de contenido de Pixabay', link: p.pageURL, authorLink: `https://pixabay.com/users/${p.user}-${p.user_id}/` },
    // No se puede enlazar de forma permanente: se descarga la de 960 px y va incrustada.
    final: async () => {
      const res = await fetch(p.webformatURL.replace('_640', '_960'), { signal: AbortSignal.timeout(TIMEOUT * 2) })
      if (!res.ok) throw new Error(`Pixabay respondió ${res.status}`)
      return `data:${res.headers.get('content-type') ?? 'image/jpeg'};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
    },
  }))
}

export const PROVIDERS: Provider[] = [
  { name: 'Pexels', env: 'PEXELS_API_KEY', ttl: 60 * 60_000, search: pexels },
  // Unsplash en modo demo da 50 peticiones por hora: la misma búsqueda se reutiliza toda la sesión.
  { name: 'Unsplash', env: 'UNSPLASH_ACCESS_KEY', ttl: Infinity, search: unsplash },
  // Pixabay pide guardar las búsquedas 24 h.
  { name: 'Pixabay', env: 'PIXABAY_API_KEY', ttl: 24 * 60 * 60_000, search: pixabay },
]

const cache = new Map<string, { t: number; p: Promise<Cand[]> }>()
/** Bancos en pausa tras un 403 o 429, hasta esta hora. */
const paused = new Map<string, number>()

/** Busca en todos los bancos con clave, a la vez. Uno que falle o tarde más de 3 s no frena a los demás. */
export function stockSearch(q: string, w: number, h: number): Promise<Cand[]>[] {
  return PROVIDERS.flatMap((pr) => {
    const key = process.env[pr.env]
    if (!key || (paused.get(pr.name) ?? 0) > Date.now()) return []
    const k = `${pr.name}|${q}|${orient(w, h)}`
    const hit = cache.get(k)
    if (hit && Date.now() - hit.t < pr.ttl) return [hit.p]
    const p = pr.search(key, q, w, h).catch((e) => {
      if (e instanceof Limit) paused.set(pr.name, Date.now() + 10 * 60_000)
      console.warn(`foto «${q}»: ${pr.name} ${(e as Error).message}${e instanceof Limit ? ' (en pausa 10 min, sigo con Commons)' : ''}`)
      cache.delete(k)
      return [] as Cand[]
    })
    cache.set(k, { t: Date.now(), p })
    return [p]
  })
}
