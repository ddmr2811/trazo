// Fotos por tema: la IA escribe src "foto:<palabras clave>" y aquí se cambia por una foto real
// de Wikimedia Commons (libre, sin clave). Cada candidata se comprueba con su título, categorías,
// descripción y fecha: fuera retratos de personas concretas, bebés, cuadros, fotos antiguas o en blanco
// y negro (salvo que se pidan) y lo que no tenga nada que ver con la búsqueda ni con el sector.
import type { Op } from '../shared/ops.ts'
import { stockSearch, type Cand, type Credit } from './bancos.ts'

const UA = 'Trazo/0.1 (editor de diseno personal)'

/** Contexto de una petición: el sector (de las variantes), búsquedas de respaldo y fotos ya usadas. */
export interface PhotoCtx {
  /** Palabras clave del sector en inglés («law firm», «lawyer», «legal»). */
  sector?: string[]
  /** Búsquedas genéricas y seguras del sector, por si la de Claude no da nada que encaje. */
  respaldo?: string[]
  /** Fotos ya usadas en el mismo turno de variantes (para no repetir). */
  used?: Set<string>
  allowBW?: boolean
  /** Foto del frame original: último recurso antes de una genérica. */
  original?: string
  /** Claude elige entre las mejores candidatas leyendo título y descripción: su número (1…n) o 0 si ninguna sirve. */
  choose?: (q: string, cands: { title: string; about: string }[]) => Promise<number>
}

// Lo que casi nunca pega en una web de negocio (salvo que la búsqueda lo pida con esas palabras).
const OFF = /\b(bab(?:y|ies)|infants?|toddlers?|newborns?|child|children|kids?|wedding|funeral|cemetery|graves?|protests?|demonstration|soldiers?|military|war|costumes?|cosplay|carnival|parade|nudes?|naked|celebrity|politicians?|president|minister|mayor|actors?|actress|singers?|football|baseball|basketball|tennis|paintings?|drawings?|illustrations?|engravings?|lithographs?|sculptures?|statues?|maps?|logos?|diagrams?|charts?|screenshots?|posters?|stamps?|coins?|banknotes?|museum|exhibition|ruins|archaeolog\w*|ancient|herculaneum|pompeii|fossils?|insects?|disease|surgery|wounds?|accidents?|prints?|etchings?|woodcuts?|caricatures?|cartoons?|wellcome|conferences?|summits?|keynotes?|speakers?|presentations?|meetups?|hackathons?|congress|all-hands|historical|history|navy|naval|army|dvids|milimedia|marines?|air force|airmen|veterans?|horses?|ponies|dogs?|puppies|cats?|kittens?|cattle|cows?|sheep|goats?|pigs?|chickens?|birds?|animals?|wildlife|veterinar\w*|zoos?)\b/gi
/** Retratos de personas concretas (en Commons llevan estas categorías). */
const PERSON = /personality rights|portrait|people of|people from|\b(?:men|women|males?|females?)\b.*\bfrom\b|\bfrom the united|self-portrait/i
/** «Nombre Apellido …» en una foto con categorías de personas: es alguien concreto, no una escena. */
const NAMED = /^\p{Lu}\p{Ll}+(?:[\s-]\p{Lu}\.?\p{Ll}*){1,3}(?:\s[-–—,(@]|$)/u
const PEOPLE = /\b(people|persons?|men|women|lawyers?|attorneys?|dentists?|physicians?|doctors?|politicians?|business(?:people|men|women)|employees|staff|journalists?|writers?|artists?|scientists?)\b/i
/** Categoría de personas de un país («Lawyers from Australia») o descripción «Photo of Nombre Apellido». */
const PEOPLE_FROM = new RegExp(`${PEOPLE.source}[^|]*\\bfrom\\b`, 'i')
const PHOTO_OF = /\b(?:[Pp]hoto|[Pp]icture|[Pp]ortrait|[Hh]eadshot) of (?:\p{Lu}\p{Ll}+ ){1,2}\p{Lu}/u
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{Z}\p{S}]*$/u
// Rótulos y marcas de otros negocios: un nombre propio delante del tipo de negocio («Ken's Artisan Bakery», «Popty Conwy
// Bakery»), un posesivo con nombre («Ken's …») o la foto de una fachada, un escaparate o un rótulo.
const BRANDED = /(?:^|[\s,(])(?:\p{Lu}[\p{L}'’.&-]*\s+){1,4}(?:Bakery|Bakehouse|Boulangerie|P[aâ]tisserie|Caf[eé]|Coffee|Restaurant|Bistro|Brasserie|Shop|Store|Market|Clinic|Hotel|Hostel|Bar|Pub|Inn|Deli|Pizzeria|Panader[ií]a|Pasteler[ií]a|Cafeter[ií]a|B[äa]ckerei|Salon|Pharmacy|Farmacia|Dental)\b|\p{Lu}\p{Ll}+['’]s\s+\p{Lu}/u
/** «Croissant with jam and butter - Little Miss Piggies»: el título acaba en el nombre del local donde se hizo. */
const VENUE = /\s[-–]\s(?:\p{Lu}[\p{L}'’&.]*\s?){2,5}$/u
const SIGNS = /storefront|shop ?front|frontage|fa[cç]ade|signage|shop sign|neon sign|\bsignboard|escaparate|fachada|r[oó]tulo|letrero/i
const BW = /black[- ]and[- ]white|monochrome|grayscale|greyscale|\bb&w\b|\bsepia\b/i
const STOP = new Set(['with', 'from', 'the', 'and', 'for', 'photo', 'image', 'close', 'view', 'shot', 'style', 'modern'])

const strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ')
const words = (s: string) => s.toLowerCase().split(/[^a-záéíóúñü]+/).filter((w) => w.length >= 4 && !STOP.has(w))
const stem = (w: string) => w.replace(/(ies|es|s)$/, '')

// Como mucho 2 búsquedas a la vez: Commons corta las ráfagas con 429. Si pasa, se espera y se reintenta (hasta 4 veces).
let active = 0
const waiting: (() => void)[] = []
// Caché de búsquedas de Commons: como mucho 500, durante 6 h (las más viejas salen primero). Un fallo (429, red, tiempo
// agotado) no se queda guardado: la siguiente vez se vuelve a buscar.
const CACHE_MAX = 500
const CACHE_TTL = 6 * 3600_000
const cache = new Map<string, { at: number; p: Promise<Cand[]> }>()
const FAILED = Symbol('fallo')

/** Commons y los bancos con clave, a la vez. Empates: Pexels > Unsplash > Pixabay > Commons. */
async function search(q: string, w: number, h: number, stock: boolean): Promise<Cand[]> {
  const key = `${q}|${Math.round((w / Math.max(1, h)) * 4)}`
  let hit = cache.get(key)
  if (hit && Date.now() - hit.at > CACHE_TTL) { cache.delete(key); hit = undefined }
  if (hit) { cache.delete(key); cache.set(key, hit) } // la más usada pasa al final
  else {
    hit = { at: Date.now(), p: limited(q, w, h).then((r) => { if (r === FAILED) { if (cache.get(key) === hit) cache.delete(key); return [] } return r }) }
    cache.set(key, hit)
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!)
  }
  const all = (await Promise.all([hit.p, ...(stock ? stockSearch(q, w, h) : [])])).flat()
  return all.sort((a, b) => Math.round(a.rank) - Math.round(b.rank) || a.prio - b.prio)
}

async function limited(q: string, w: number, h: number): Promise<Cand[] | typeof FAILED> {
  if (active >= 2) await new Promise<void>((r) => waiting.push(r))
  active++
  try {
    for (let k = 0; ; k++) {
      try {
        return await searchNow(q, w, h)
      } catch (e) {
        if (k === 3) {
          console.warn(`foto «${q}»: ${(e as Error).message}`)
          return FAILED
        }
        await new Promise((r) => setTimeout(r, ((e as { retryAfter?: number }).retryAfter ?? 1 + k) * 1000))
      }
    }
  } finally {
    active--
    waiting.shift()?.()
  }
}

type Page = { index: number; title: string; imageinfo?: { thumburl?: string; descriptionurl?: string; width: number; height: number; mime: string; extmetadata?: Record<string, { value?: string }> }[] }

async function searchNow(q: string, w: number, h: number): Promise<Cand[]> {
  const url = new URL('https://commons.wikimedia.org/w/api.php')
  const width = Math.min(1600, Math.max(400, Math.round(w * 2)))
  Object.entries({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '20',
    gsrsearch: `filetype:bitmap ${q}`, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata',
    iiextmetadatafilter: 'Categories|DateTimeOriginal|ImageDescription|Artist|LicenseShortName', iiurlwidth: String(width),
  }).forEach(([k, v]) => url.searchParams.set(k, v))
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(6000) })
  if (!res.ok) throw Object.assign(new Error(`Commons respondió ${res.status}`), { retryAfter: Math.min(5, Number(res.headers.get('retry-after')) || 0) || undefined })
  const j = (await res.json()) as { query?: { pages?: Record<string, Page> } }
  const want = w / Math.max(1, h)
  return Object.values(j.query?.pages ?? {})
    .map((p) => ({ p, info: p.imageinfo?.[0] }))
    .filter(({ info }) => info?.thumburl && /jpeg|png|webp/.test(info.mime) && info.width >= 640)
    .map(({ p, info }) => {
      const m = info!.extmetadata ?? {}
      const cats = strip(m.Categories?.value ?? '')
      const date = strip(m.DateTimeOriginal?.value ?? '')
      const years = [...`${date} ${cats}`.matchAll(/\b(1[89]\d\d|20\d\d)\b/g)].map((x) => Number(x[1]))
      const title = p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '').replace(/_/g, ' ')
      return {
        url: info!.thumburl!,
        title,
        text: `${title} ${cats} ${strip(m.ImageDescription?.value ?? '')}`.toLowerCase().replace(/_/g, ' '),
        cats,
        raw: `${title} ${strip(m.ImageDescription?.value ?? '')}`,
        year: years.length ? Math.min(...years) : null,
        rank: p.index + Math.abs(Math.log(info!.width / info!.height / want)) * 6,
        prio: 3,
        credit: { source: 'Wikimedia Commons', author: strip(m.Artist?.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Desconocido', license: strip(m.LicenseShortName?.value ?? '').trim() || 'Ver en Commons', link: info!.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}` },
      }
    })
    .sort((a, b) => a.rank - b.rank)
}

/** ¿Encaja la foto con la búsqueda y el sector? Devuelve el motivo si no. */
export function reject(c: Pick<Cand, 'title' | 'text' | 'cats' | 'year' | 'raw' | 'stock'>, q: string, ctx: PhotoCtx): string | null {
  // Lo que pide la búsqueda o es del sector no se descarta (un cerdo ibérico en una charcutería, un perro en una peluquería canina).
  const asked = new Set([...words(q), ...(ctx.sector ?? []).flatMap(words)].map(stem))
  const off = [...c.text.matchAll(OFF)].map((m) => m[0].toLowerCase()).find((w) => !asked.has(stem(w)))
  if (off) return `fuera de contexto (${off})`
  // Si se buscan personas (equipo, paciente, abogado…), un título que empieza por «Nombre Apellido» es alguien concreto.
  const aboutPeople = PEOPLE.test(c.cats) || /\b(team|staff|lawyers?|dentists?|doctors?|patients?|bakers?|chefs?|family|people|person|woman|man|portrait|client|customer)\b/i.test(q)
  // En los bancos de stock la gente son modelos, no personas concretas: esas comprobaciones son solo de Commons.
  if (!c.stock && (PERSON.test(c.cats) || PEOPLE_FROM.test(c.cats) || PHOTO_OF.test(c.raw) || (NAMED.test(c.title) && aboutPeople))) return 'retrato de una persona concreta'
  if (!c.stock && !LATIN.test(c.title)) return 'título en otro alfabeto'
  if ((!c.stock && (BRANDED.test(c.title) || VENUE.test(c.title))) || SIGNS.test(c.raw)) return 'rótulo o marca de otro negocio'
  if (!ctx.allowBW && (BW.test(c.text) || (c.year !== null && c.year < 1990))) return 'antigua o en blanco y negro'
  // Tiene que hablar del sector si se conoce (variantes) o, si no, de lo buscado. Las categorías de Commons están en inglés.
  const sector = (ctx.sector ?? []).flatMap(words).map(stem)
  const keys = sector.length ? sector : words(q).map(stem)
  if (keys.length && !keys.some((k) => c.text.includes(k))) return sector.length ? 'no es del sector' : 'no habla de la búsqueda'
  return null
}

type Found = { src: string; credit?: Credit }
async function photo(src: string, w: number, h: number, ctx: PhotoCtx, fallback: true): Promise<Found>
async function photo(src: string, w: number, h: number, ctx: PhotoCtx, fallback: boolean): Promise<Found | null>
async function photo(src: string, w: number, h: number, ctx: PhotoCtx, fallback: boolean): Promise<Found | null> {
  const q = src.slice(5).trim().slice(0, 80)
  const ws = q.split(/\s+/)
  const queries = [q, ...(ws.length > 2 ? [ws.slice(0, 2).join(' ')] : []), ...(ctx.respaldo ?? [])]
  // Tampoco dos de la misma serie («… shingle» y «… shingle3»).
  const series = (c: Cand) => c.title.toLowerCase().replace(/[\s_-]*\(?\d+\)?$/, '')
  const free = (c: Cand) => !ctx.used?.has(c.url) && !ctx.used?.has(series(c))
  for (const query of queries) {
    // A los bancos (con cupo por hora) solo se les pide la búsqueda de Claude y la primera de respaldo.
    const ok = (await search(query, w, h, query === q || query === ctx.respaldo?.[0])).filter((c) => free(c) && !reject(c, query, ctx)).slice(0, 3)
    if (!ok.length) continue
    let pick = ok[0]
    // Claude revisa también cuando solo queda una (es la que más fácil se cuela).
    if (ctx.choose) {
      const k = await ctx.choose(q, ok.map((c) => ({ title: c.title, about: `${c.raw} | ${c.cats}`.slice(0, 320) }))).catch(() => 1)
      if (k === 0) {
        console.info(`foto «${q}»: Claude descarta ${ok.map((c) => `«${c.title.slice(0, 50)}»`).join(', ')}`)
        continue
      }
      pick = ok[k - 1] ?? ok[0]
    }
    // Mientras Claude elegía, otra variante pudo quedarse con la misma.
    if (!free(pick)) pick = ok.find(free) ?? pick
    if (!free(pick)) continue
    ctx.used?.add(pick.url).add(series(pick))
    const final = pick.final ? await pick.final().catch(() => null) : pick.url
    if (!final) continue
    pick.onUse?.()
    console.info(`foto «${q}»${query !== q ? ` (respaldo «${query}»)` : ''} → ${pick.credit?.source ?? 'Commons'}: ${pick.title.slice(0, 90)}`)
    return { src: final, credit: pick.credit }
  }
  if (!fallback) {
    console.info(`foto «${q}» → ninguna (se quita)`)
    return null
  }
  if (ctx.original && !ctx.used?.has(ctx.original)) {
    console.info(`foto «${q}» → la del original`)
    return { src: ctx.original }
  }
  console.info(`foto «${q}» → genérica`)
  return { src: `https://picsum.photos/seed/${encodeURIComponent(q.replace(/\s+/g, '-'))}/${Math.round(w)}/${Math.round(h)}` }
}

// Obras antiguas de dominio público (pintura, grabado, dibujo) para cuando la idea de la marca pide una cultura
// pictórica, como los óleos de Cuervo o los bodegones de Un Second. Solo Commons, solo dominio público y con crédito.
const PD = /public domain|^pd\b|\bpd[- ]|cc0/i
const ARTWORK = /paint|oil on|still life|bodeg|engrav|etching|lithograph|woodcut|drawing|print|fresco|watercolou?r|museo|museum|gallery|old masters?/i
async function artwork(src: string, w: number, h: number, ctx: PhotoCtx): Promise<Found> {
  const q = src.slice(5).trim().slice(0, 80)
  for (const query of [q, `${q} painting`, q.split(/\s+/).slice(0, 2).join(' ') + ' painting']) {
    const cands = (await search(query, w, h, false)).filter((c) => !ctx.used?.has(c.url) && PD.test(c.credit?.license ?? '') && ARTWORK.test(c.text) && LATIN.test(c.title) && (c.year === null || c.year < 1930))
    if (!cands.length) continue
    const pick = cands[0]
    ctx.used?.add(pick.url)
    console.info(`obra «${q}» → ${pick.title.slice(0, 70)} (${pick.credit?.license})`)
    return { src: pick.url, credit: pick.credit }
  }
  console.info(`obra «${q}»: ninguna de dominio público; busco una foto`)
  return photo(`foto:${q}`, w, h, ctx, true)
}
const isPic = (s: unknown): s is string => typeof s === 'string' && (s.startsWith('foto:') || s.startsWith('obra:'))
const picture = (s: string, w: number, h: number, ctx: PhotoCtx) => (s.startsWith('obra:') ? artwork(s, w, h, ctx) : photo(s, w, h, ctx, true))

export async function resolvePhotos(op: Op, ctx: PhotoCtx = {}): Promise<Op> {
  // Componentes (capítulos de carta): cualquier "foto:…" dentro de sus datos, en 4:5. Si no aparece una que encaje, se quita.
  if (op.op === 'component') return { ...op, data: await resolveDeep(op.data, ctx) }
  if (op.op !== 'create' && op.op !== 'update') return op
  // Fotos dentro de los overrides de una instancia (cada tarjeta con la suya).
  if (op.props.overrides && Object.values(op.props.overrides).some((o) => isPic(o.src))) {
    const entries = await Promise.all(Object.entries(op.props.overrides).map(async ([k, o]) => {
      if (!isPic(o.src)) return [k, o] as const
      const f = await picture(o.src, Number(o.w) || 600, Number(o.h) || 400, ctx)
      return [k, { ...o, src: f.src, ...(f.credit && { credit: f.credit }) }] as const
    }))
    op = { ...op, props: { ...op.props, overrides: Object.fromEntries(entries) } }
  }
  // Una variante que copia la dirección de una foto ya usada (la del original u otra) recibe otra del sector.
  if (op.props.src && ctx.used?.has(op.props.src)) {
    console.info(`foto copiada de otra (${op.id}): busco otra`)
    return withPhoto(op, await photo(`foto:${ctx.respaldo?.[0] ?? 'interior'}`, op.props.w ?? 800, op.props.h ?? 600, ctx, true))
  }
  if (!isPic(op.props.src)) return op
  return withPhoto(op, await picture(op.props.src, op.props.w ?? 800, op.props.h ?? 600, ctx))
}

/** El crédito va en el nodo (campo del documento, no de la IA: no está en el esquema de operaciones). */
const withPhoto = (op: Extract<Op, { op: 'create' | 'update' }>, f: Found): Op => ({ ...op, props: { ...op.props, src: f.src, ...(f.credit && { credit: f.credit }) } as typeof op.props })

async function resolveDeep(v: unknown, ctx: PhotoCtx): Promise<unknown> {
  if (typeof v === 'string') return v.startsWith('foto:') ? ((await photo(v, 540, 672, ctx, false))?.src ?? null) : v
  if (Array.isArray(v)) return (await Promise.all(v.map((x) => resolveDeep(x, ctx)))).filter((x) => x !== null)
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await resolveDeep(x, ctx)])))
  return v
}
