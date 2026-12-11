// Servidor de Trazo: sirve el build y hace de proxy (con streaming) hacia CLIProxyAPI.
// La clave solo vive aquí (.env); el navegador nunca la ve.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { streamSSE } from 'hono/streaming'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { z } from 'zod'
import { docSchema, OpLineParser, treatSchema } from '../shared/ops.ts'
import { DIRECTIONS_PROMPT, FALLBACK_DIRECTIONS, SYSTEM_PROMPT, describeDoc, variantBrief } from './prompt.ts'
import { resolvePhotos, type PhotoCtx } from './photos.ts'
import { icon, resolveIcon, searchIcons } from './icons.ts'
import { importWeb } from './web.ts'
import { detectKind, directionsTaste, gusto, letraDe } from './gusto.ts'
import { moodRefs, pickRefs, refParts } from './referencias.ts'
import { reviewParts, type Critico } from './revision.ts'
import { ensenaTrabajos } from './molde.ts'
import { proveedorImagenes } from './imagenes.ts'
import { juezIA, objetoDelJuego } from './juego.ts'
import { visualIA } from './visuales.ts'
import { protagonista } from './recorte.ts'
import { capture } from './headless.ts'
import { tells } from './tells.ts'
import { conceptos as pedirConceptos, conceptoBrief, conceptoSchema, CRITICO, enParalelo, notasSchema, ordenar, repetidos, validarConceptos, veredicto } from './experimento.ts'
import { buildIdentity, identityBrief } from './alma.ts'
import { identityOps } from './identidad.ts'
import { judgeSymbols } from './logos.ts'
import { dmMark } from './dm.ts'
import { CARPETAS, carpetaParts, type Abierta } from './carpetas.ts'
import { limpiaOp } from './ortografia.ts'
import { pagesOf } from '../src/doc.ts'
import { treated } from './tratamiento.ts'
import type { Doc, Op } from '../shared/ops.ts'
import { ESTILOS, elegirEstilo } from './estilos/index.ts'
import { COMPONENTS } from '../shared/components/index.ts'
import { sinTilde } from '../shared/nombre.ts'
import { mueveAlrededor, RESTA, SISTEMA_CERRADO, borraContenido, borrables, soloQuita } from './pasadas.ts'
import { chatear, completar, elegirModelo, errorDe, ErrorIA, leerProveedores, publico, type Proveedor } from './proveedores.ts'
import { cargar as cargarBrujula, guiar, hecho } from './brujula.ts'
import { REF_ROOT, RefError, assetDataUrl, assetFile, loadReference, referenceAllow, referenceBrief, referenceIn, referenceShots, type Inventory } from './ref-web.ts'

const root = new URL('..', import.meta.url).pathname
if (existsSync(root + '.env')) process.loadEnvFile(root + '.env')
// Brújula de diseño (TRAZO_BRUJULA y TRAZO_DESIGN_MD_DIR): sin ellas, null y todo como siempre.
const BRUJULA = cargarBrujula()

const HOST = process.env.HOST ?? '127.0.0.1'
const PORT = Number(process.env.PORT ?? 8810)
// La revisión captura los frames abriendo esta misma app (server/headless.ts): por defecto, este servidor.
process.env.TRAZO_URL ??= `http://127.0.0.1:${PORT}`
// Proveedores de IA (server/proveedores.ts): Claude por defecto y Gemini si el .env lo trae. Los pasos internos (fotos,
// direcciones, identidad, símbolos) siguen con el modelo de Claude por defecto.
const PROVS = leerProveedores()
const AI_URL = PROVS[0].url
const AI_KEY = PROVS[0].key
const AI_MODEL = PROVS[0].modelos[0]
/** El segundo modelo que critica las capturas en la revisión: TRAZO_CRITICA_MODEL, o los de otro proveedor que el que
 * diseña (con Claude diseñando, Gemini: el último de la lista y, si no responde, el primero). Sin otro, no hay crítica. */
// Juego de imágenes (molde de trabajos): el proveedor de imágenes del .env (server/imagenes.ts) y el juez con visión
// que rechaza texto, logos, pantallas o personas (TRAZO_JUEZ_MODEL, o el primero de otro proveedor que el de siempre).
const IMG = proveedorImagenes()
const JUEZ = (() => {
  const fijo = process.env.TRAZO_JUEZ_MODEL ? elegirModelo(PROVS, process.env.TRAZO_JUEZ_MODEL) : null
  const otro = PROVS.find((p) => p.id !== PROVS[0].id && p.key && p.modelos.length)
  const pick = fijo ?? (otro ? { prov: otro, model: otro.modelos[0] } : null)
  return pick?.prov.key ? juezIA((b) => completar(pick.prov, b, { timeoutMs: 60_000 }), pick.model) : null
})()
/** Lo que la IA sabe de las imágenes generadas cuando hay proveedor. */
const IMG_REGLAS = (modelo: string) => `## Imágenes generadas (${modelo})
- Para un visual a medida que no está en un banco de fotos (el fondo editorial de una portada, la imagen de una sección de valor, un objeto de marca como un chip, una pieza de cristal o un material), usa "src":"ia:<descripción en inglés: qué se ve, materiales, luz y la paleta del encargo con sus hex>". Trazo lo genera y lo recorta a su caja. Sin texto, letras, logotipos ni interfaces dentro.
- Como mucho 4 visuales ia: distintos por web (lo demás, fotos con foto: o nada). En la versión móvil y en la revisión, el mismo visual: copia su «ia:…» tal cual.
- Si la web tiene claro y oscuro, el visual de la portada va dos veces en la misma caja y posición: uno con "web":{"mode":"dark"} descrito en oscuro y otro con "web":{"mode":"light"} descrito en claro.`
/** Un marcador liso 2:1 del tono del juego (sin generador de imágenes). */
const MARCADOR = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640"><rect width="1280" height="640" fill="#0B0C0E"/></svg>').toString('base64')}`

function criticoPara(disena: Proveedor): { nombre: string; pedir: Critico } | undefined {
  const fijo = process.env.TRAZO_CRITICA_MODEL ? elegirModelo(PROVS, process.env.TRAZO_CRITICA_MODEL) : null
  const otro = PROVS.find((p) => p.id !== disena.id && p.key && p.modelos.length)
  const lista = fijo ? [fijo] : otro ? [...new Set([otro.modelos.at(-1)!, otro.modelos[0]])].map((model) => ({ prov: otro, model })) : []
  if (!lista.length || !lista[0].prov.key) return undefined
  const pedirA = async (pick: (typeof lista)[number], imgs: string[], pregunta: string) => {
    const res = await completar(pick.prov, { model: pick.model, max_tokens: 6000, messages: [{ role: 'user', content: [...imgs.map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: pregunta }] }] }, { timeoutMs: 240_000 })
    if (!res.ok) throw new Error(await errorDe(pick.prov, res))
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    return j.choices?.[0]?.message?.content ?? ''
  }
  const critico = {
    nombre: lista[0].model,
    pedir: async (imgs: string[], pregunta: string) => {
      for (const [i, pick] of lista.entries()) {
        try { const t = await pedirA(pick, imgs, pregunta); critico.nombre = pick.model; return t } catch (e) { if (i === lista.length - 1) throw e; console.warn(`crítica: ${pick.model} (${(e as Error).message}); pruebo ${lista[i + 1].model}`) }
      }
      return ''
    },
  }
  return critico
}
const AI_TIMEOUT = Number(process.env.TRAZO_AI_TIMEOUT_MS) || 60_000
const AI_EFFORT = process.env.TRAZO_EFFORT ?? '' // vacío = normal; "high" como mucho
if (AI_EFFORT && !['low', 'medium', 'high'].includes(AI_EFFORT)) throw new Error('TRAZO_EFFORT: solo low, medium o high')

// Orígenes que pueden incrustar Trazo en un iframe.
const EMBED_ORIGINS = (process.env.TRAZO_EMBED_ORIGINS ?? '').split(/[\s,]+/).filter(Boolean)

const app = new Hono()

app.use('*', async (c, next) => {
  await next()
  c.header('Content-Security-Policy', `frame-ancestors 'self' ${EMBED_ORIGINS.join(' ')}`)
})

app.get('/api/config', (c) => c.json({ embedOrigins: EMBED_ORIGINS }))

const aiRequest = z.object({
  prompt: z.string().min(1).max(20000), // cabe una carta pegada de 150 platos
  doc: docSchema,
  selection: z.array(z.string()).max(500).default([]),
  history: z.array(z.object({ prompt: z.string().max(4000), summary: z.string().max(2000) })).max(6).default([]),
  /** Carpetas de Dani elegidas en el selector, con su papel (el servidor lo rebaja a referencia si no hay licencia). */
  folders: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), role: z.enum(['referencia', 'materia_prima']) })).max(6).default([]),
  /** Modelo de uno de los proveedores del .env (por defecto, el de Claude). */
  model: z.string().max(80).optional(),
  /** Sistema «cerrado» (solo lo que el documento ya tiene) o «libre» (como siempre). */
  sistema: z.enum(['libre', 'cerrado']).default('libre'),
  /** Pasada de resta: solo quitar sobrediseño. */
  resta: z.boolean().optional(),
  /** Revisión tras generar: frames nuevos que capturar y corregir en una pasada. */
  review: z.object({ frames: z.array(z.string().max(48)).min(1).max(24) }).optional(),
  /** Una de las 4 direcciones del modo experimento (se piden en paralelo), con su concepto. */
  experimento: z.object({ letter: z.enum(['A', 'B', 'C', 'D']), frame: z.string().max(48), concepto: conceptoSchema, otros: z.array(z.string().max(60)).max(3) }).optional(),
  /** Una de las tres variantes de un frame (se piden en paralelo). */
  variant: z
    .object({
      letter: z.enum(['A', 'B', 'C']),
      frame: z.string().max(48),
      of: z.string().max(48),
      tipo: z.string().max(200).optional(),
      direction: z.object(Object.fromEntries(['nombre', 'paleta', 'tipografia', 'composicion', 'imagen', 'texto'].map((k) => [k, z.string().max(400)])) as Record<'nombre' | 'paleta' | 'tipografia' | 'composicion' | 'imagen' | 'texto', z.ZodString>).optional(),
      others: z.array(z.string().max(60)).max(2).optional(),
      /** Turno de variantes (las tres comparten las fotos usadas) y el sector para elegir fotos. */
      run: z.string().max(40).optional(),
      fotos: z.object({ sector: z.array(z.string().max(40)).max(8), respaldo: z.array(z.string().max(60)).max(4) }).optional(),
    })
    .optional(),
  /** Modo: desde cero (solo la idea) o mejorar una web que ya existe; auto = con referencia, mejorar. */
  mode: z.enum(['auto', 'desde_cero', 'mejorar_web']).default('auto'),
  /** Web de referencia: ruta dentro de TRAZO_REF_ROOT (HTML o maqueta) o URL https. */
  reference: z.string().max(2000).optional(),
  /** Pasada de la versión móvil (390) de este frame de escritorio. */
  mobileOf: z.string().max(48).optional(),
  /** La pasada anterior se cortó por largo: seguir con lo que falte. */
  continuar: z.boolean().optional(),
})

/** Petición GET a una dirección https pública (hasta 4 redirecciones, cada una comprobada con safeUrl). */
async function fetchPublic(raw: string, onLoop: () => Error, headers?: Record<string, string>): Promise<Response> {
  let url = await safeUrl(raw)
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...(headers && { headers }) })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = await safeUrl(new URL(res.headers.get('location')!, url).toString()); continue }
    return res
  }
  throw onLoop()
}

/** El HTML de una referencia por URL: solo https a direcciones públicas y 5 MB como mucho. */
async function fetchRefHtml(raw: string): Promise<string> {
  const res = await fetchPublic(raw, () => new RefError('demasiadas redirecciones'), { 'user-agent': 'Mozilla/5.0 Trazo' })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) throw new RefError('esa dirección no devuelve una página web')
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.byteLength > 5 * 1024 * 1024) throw new RefError('la página es demasiado grande')
  return new TextDecoder().decode(buf)
}

// Imágenes propias de una web de referencia (guardadas al leerla) y su inventario, para verlo.
app.get('/api/ref-asset/:id', (c) => {
  const a = assetFile(c.req.param('id'))
  if (!a) return c.json({ error: 'No existe esa imagen' }, 404)
  return new Response(readFileSync(a.file), { headers: { 'content-type': a.mime, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } })
})
app.get('/api/referencia', async (c) => {
  try {
    const inv = await loadReference(c.req.query('ref') ?? '', fetchRefHtml)
    return c.json({ ...inv, texts: undefined })
  } catch (e) {
    return c.json({ error: e instanceof RefError ? e.message : 'No se pudo leer la referencia' }, 400)
  }
})

const directionsRequest = z.object({ prompt: z.string().max(4000).default(''), doc: docSchema, of: z.string().max(48) })

app.get('/api/icons', (c) => c.json(searchIcons(c.req.query('q') ?? '', 60).map((name) => ({ name, ...icon(name) }))))
app.get('/api/icon/:name', (c) => {
  const i = icon(c.req.param('name'))
  return i ? c.json(i) : c.json({ error: 'No existe ese icono' }, 404)
})

// Carpetas de Dani (solo lectura): lista, hoja de contacto y archivos (403 si no son materia prima).
app.route('/api/carpetas', CARPETAS.api)

app.get('/api/estilos', (c) => c.json(ESTILOS.map((e) => ({ id: e.id, nombre: e.nombre }))))

app.get('/api/health', (c) => c.json({ ok: true, model: AI_MODEL, proveedores: publico(PROVS) }))

// Una respuesta de texto de cualquier modelo configurado (para probar cada proveedor y para lo que no es diseño).
const chatRequest = z.object({
  model: z.string().max(80).optional(),
  messages: z.array(z.object({ role: z.enum(['system', 'user', 'assistant']), content: z.string().min(1).max(20000) })).min(1).max(20),
})
app.post('/api/chat', bodyLimit({ maxSize: 512 * 1024 }), async (c) => {
  const parsed = chatRequest.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: `Petición no válida (${parsed.error.issues[0]?.path.join('.')}: ${parsed.error.issues[0]?.message})` }, 400)
  const r = await chatear(PROVS, parsed.data, AI_TIMEOUT)
  return c.json(r.json, r.status as 200)
})

// Fotos usadas por cada turno de variantes, para que las tres no repitan foto (se olvidan a los 15 min).
const runs = new Map<string, { used: Set<string>; t: number }>()

function photoContext(doc: Doc, prompt: string, variant?: z.infer<typeof aiRequest>['variant']): PhotoCtx {
  const now = Date.now()
  for (const [k, v] of runs) if (now - v.t > 15 * 60_000) runs.delete(k)
  let used: Set<string> | undefined
  if (variant?.run) {
    if (!runs.has(variant.run)) runs.set(variant.run, { used: new Set(), t: now })
    used = runs.get(variant.run)!.used
  }
  // Primera foto https del original: último recurso, siempre encaja con el negocio.
  let original: string | undefined
  const walk = (id: string) => {
    const n = doc.nodes[id]
    if (!n || original) return
    if (n.type === 'image' && n.src.startsWith('https://')) original = n.src
    n.children.forEach(walk)
  }
  if (variant) walk(variant.of)
  // La foto del original ya está a la vista: ninguna variante la repite.
  if (used && original) used.add(original)
  const asks = `${prompt} ${variant?.direction ? Object.values(variant.direction).join(' ') : ''}`
  const choose = variant ? (q: string, cands: { title: string; about: string }[]) => chooseCandidate(q, cands, variant.tipo ?? '', variant.direction?.imagen ?? '') : undefined
  return { sector: variant?.fotos?.sector, respaldo: variant?.fotos?.respaldo, used, original, choose, allowBW: /blanco y negro|\bb\/n\b|monocrom|sepia|escala de grises/i.test(asks) }
}

/** Claude elige la foto que mejor encaja leyendo título y descripción de las candidatas (rápido: sin razonar). */
async function chooseCandidate(q: string, cands: { title: string; about: string }[], tipo: string, imagen: string): Promise<number> {
  const list = cands.map((c, i) => `${i + 1}. ${c.about}`).join('\n')
  const t0 = Date.now()
  const res = await fetch(`${AI_URL}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${AI_KEY}` },
    body: JSON.stringify({
      model: AI_MODEL,
      max_tokens: 400,
      reasoning_effort: 'low',
      messages: [
        { role: 'system', content: 'Eliges fotos para la web de un negocio. Te paso candidatas de Wikimedia Commons (título, descripción y categorías). Responde SOLO con el número de la que mejor encaja con el negocio y con la búsqueda, o 0 si ninguna sirve. No sirven: personas concretas con nombre, militares, animales o temas de otro sector, fotos de archivo o de eventos que no tienen que ver.' },
        { role: 'user', content: `Negocio: ${tipo || '(sin datos)'}\nTratamiento de imagen: ${imagen || '(libre)'}\nBúsqueda: ${q}\n\nCandidatas:\n${list}` },
      ],
    }),
  })
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  const m = (j.choices?.[0]?.message?.content ?? '').match(/\d+/)
  const k = m ? Number(m[0]) : 1
  console.info(`foto «${q}»: Claude elige ${k} en ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  return k >= 0 && k <= cands.length ? k : 1
}

// Paso previo de las variantes: qué tipo de web es y 3 direcciones de arte que contrasten.
// ───────────────────────── Modo experimento ─────────────────────────
// El director y el crítico: Astra (TRAZO_EXPERIMENTO_MODEL, por el proxy de texto del .env) con esfuerzo alto. Maquetan
// los agentes de siempre (el modelo de la barra), uno por concepto.
const EXP_MODEL = process.env.TRAZO_EXPERIMENTO_MODEL || 'gpt-6.3-astra'
async function astra(content: string | object[], sistema: string, signal?: AbortSignal): Promise<string> {
  const res = await completar(PROVS[0], { model: EXP_MODEL, reasoning_effort: 'high', max_tokens: 12000, messages: [{ role: 'system', content: sistema }, { role: 'user', content }] }, { signal, timeoutMs: 10 * 60_000 })
  if (!res.ok) throw new Error(await errorDe(PROVS[0], res))
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return j.choices?.[0]?.message?.content ?? ''
}
function simulados(prompt: string): { origen: string; conceptos: z.infer<typeof conceptoSchema>[] } | null {
  const f = process.env.TRAZO_EXPERIMENTO_SIMULADO
  if (!f || !existsSync(f)) return null
  const todo = JSON.parse(readFileSync(f, 'utf8')) as Record<string, { origen: string; conceptos: unknown }>
  const k = Object.keys(todo).find((x) => prompt.includes(x))
  if (!k) return null
  const v = validarConceptos({ conceptos: todo[k].conceptos }, prompt)
  return v.ok.length >= 4 && !repetidos(v.ok).length ? { origen: todo[k].origen, conceptos: v.ok.slice(0, 4) } : null
}
app.post('/api/experimento/conceptos', bodyLimit({ maxSize: 64 * 1024 }), async (c) => {
  const b = z.object({ prompt: z.string().min(3).max(4000) }).safeParse(await c.req.json().catch(() => null))
  if (!b.success) return c.json({ error: 'Petición no válida' }, 400)
  let aviso: string
  try {
    const r = await pedirConceptos(b.data.prompt, (sistema, usuario) => astra(usuario, sistema))
    if (r.conceptos.length >= 4) {
      console.info(`experimento: ${r.conceptos.map((x) => x.nombre).join(' · ')} (${r.rondas} rondas; ${r.descartados.length} descartados)`)
      return c.json({ modelo: EXP_MODEL, ...r })
    }
    aviso = `El director solo ha dado ${r.conceptos.length} conceptos distintos y válidos (${r.descartados.join(' · ').slice(0, 600)})`
  } catch (e) {
    aviso = `El director (${EXP_MODEL}) no responde: ${(e as Error).message.slice(0, 300)}`
  }
  console.warn(`experimento: ${aviso}`)
  // Sin director (cuota, red): solo si hay conceptos de reserva para pruebas (TRAZO_EXPERIMENTO_SIMULADO, un JSON
  // {"<trozo del encargo>": {"origen": "…", "conceptos": […]}}), validados igual y marcados como simulados.
  const sim = simulados(b.data.prompt)
  if (sim) return c.json({ modelo: `simulado (${sim.origen})`, simulado: true, aviso, conceptos: sim.conceptos, rondas: 0, descartados: [] })
  return c.json({ error: aviso }, 502)
})
app.post('/api/experimento/critica', bodyLimit({ maxSize: 48 * 1024 * 1024 }), async (c) => {
  const b = z.object({
    prompt: z.string().max(4000),
    doc: docSchema,
    direcciones: z.array(z.object({ frame: z.string().max(48), movil: z.string().max(48).optional(), concepto: conceptoSchema, corregida: z.boolean().optional() })).min(1).max(4),
  }).safeParse(await c.req.json().catch(() => null))
  if (!b.success) return c.json({ error: 'Petición no válida' }, 400)
  const { doc, direcciones, prompt } = b.data
  const dentro = (id: string, raices: string[]): boolean => raices.includes(id) || (!!doc.nodes[id]?.parent && dentro(doc.nodes[id].parent!, raices))
  const fallos = tells(doc as never, prompt)
  // Capturas de escritorio y móvil de cada dirección (2 a la vez como mucho); sin captura, esa vista queda sin verificar.
  const capturas = await enParalelo(direcciones, 2, async (d) => {
    const ids = [d.frame, ...(d.movil ? [d.movil] : [])]
    const imgs: string[] = []
    for (const id of ids) imgs.push(`data:image/png;base64,${(await capture(doc as never, id)).toString('base64')}`)
    return imgs
  })
  const sinVerificar = capturas.map((x) => !x.ok)
  const partes: object[] = []
  direcciones.forEach((d, i) => {
    partes.push({ type: 'text', text: `Dirección «${d.frame}» · concepto «${d.concepto.nombre}»: ${d.concepto.idea} Regla que rompe: ${d.concepto.rompe}${sinVerificar[i] ? ' (sin captura: vista sin verificar)' : ''}` })
    const x = capturas[i]
    if (x.ok) for (const url of x.valor) partes.push({ type: 'image_url', image_url: { url } })
  })
  partes.push({ type: 'text', text: 'Puntúa cada dirección.' })
  let notas: { frame: string; sorpresa: number; oficio: number; porque: string }[] = []
  let error: string | null = null
  try {
    const txt = await astra(partes, CRITICO)
    const r = notasSchema.safeParse(JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)))
    if (r.success) notas = r.data.notas
    else error = 'el crítico no devolvió notas válidas'
  } catch (e) { error = (e as Error).message.slice(0, 300) }
  const veredictos = ordenar(direcciones.map((d, i) => {
    const raices = [d.frame, ...(d.movil ? [d.movil] : [])]
    const aa = fallos.filter((t) => t.rule === 'contraste' && t.id && dentro(t.id, raices)).length
    // Sin nota del crítico (cuota, red), decide solo lo medido: el contraste AA.
    const n = notas.find((x) => x.frame === d.frame) ?? { sorpresa: 0, oficio: 10, porque: `sin crítico: solo lo medido${error ? ` (${error.slice(0, 160)})` : ''}` }
    return veredicto(d.frame, n, aa, !!d.corregida, { sinVerificar: sinVerificar[i] })
  }))
  console.info(`experimento: crítica ${veredictos.map((v) => `${v.frame} s${v.sorpresa}/o${v.oficio} ${v.estado}`).join(' · ')}`)
  return c.json({ modelo: EXP_MODEL, veredictos, error })
})

app.post('/api/direcciones', bodyLimit({ maxSize: 24 * 1024 * 1024 }), async (c) => {
  if (!AI_KEY) return c.json({ error: 'Falta CLIPROXY_API_KEY en el .env del servidor' }, 500)
  const parsed = directionsRequest.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success || !parsed.data.doc.nodes[parsed.data.of]) return c.json({ error: 'Petición no válida' }, 400)
  const { prompt, doc, of } = parsed.data
  const fallback = { tipo: '', direcciones: FALLBACK_DIRECTIONS, fallback: true }
  try {
    const res = await fetch(`${AI_URL}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${AI_KEY}` },
      body: JSON.stringify({
        model: AI_MODEL,
        max_tokens: 3000,
        reasoning_effort: 'low',
        messages: [
          { role: 'system', content: `${DIRECTIONS_PROMPT}\n\n${directionsTaste(`${prompt} ${doc.name}`)}` },
          { role: 'user', content: `${describeDoc(doc as never, [of])}\n\nFrame: "${of}"\nPetición del cliente: ${prompt || '(ninguna: tres propuestas distintas)'}` },
        ],
      }),
    })
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const text = j.choices?.[0]?.message?.content ?? ''
    const out = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as { tipo?: unknown; direcciones?: unknown }
    const dirs = z.array(z.object(Object.fromEntries(['nombre', 'paleta', 'tipografia', 'composicion', 'imagen', 'texto'].map((k) => [k, z.string().max(400)])))).length(3).safeParse(out.direcciones)
    if (!dirs.success) {
      console.warn(`direcciones: respuesta no válida, uso las de respaldo (${text.slice(0, 120)})`)
      return c.json(fallback)
    }
    const fotos = z.object({ sector: z.array(z.string()).max(8), respaldo: z.array(z.string()).max(4) }).safeParse((out as { fotos?: unknown }).fotos)
    return c.json({
      tipo: String(out.tipo ?? '').slice(0, 200),
      fotos: fotos.success ? { sector: fotos.data.sector.map((x) => x.slice(0, 40)), respaldo: fotos.data.respaldo.map((x) => x.slice(0, 60)) } : undefined,
      direcciones: dirs.data.map((d) => ({ ...d, nombre: d.nombre.slice(0, 40) })),
    })
  } catch (e) {
    console.warn(`direcciones: ${(e as Error).message}; uso las de respaldo`)
    return c.json(fallback)
  }
})

/** Piezas sueltas para redes: cada una su frame al tamaño pedido, en fila, sin web alrededor. */
const PIEZAS = `Son piezas sueltas, no una web: cada pieza es un frame de primer nivel al tamaño pedido (3:4 = 1080 × 1440, 4:5 = 1080 × 1350, 1:1 = 1080 × 1080, 16:9 = 1600 × 900), puestas en fila con 80 de separación (y = 0). Si no dicen cuántas, entre 3 y 4, cada una con un mensaje distinto y la misma familia visual. Letra grande para leerse en el móvil (titular de 88 a 120, nada por debajo de 28), márgenes de 80 y la marca en todas.`

app.post('/api/ai', bodyLimit({ maxSize: 24 * 1024 * 1024 }), async (c) => {
  const parsed = aiRequest.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    const i = parsed.error.issues[0]
    return c.json({ error: `Petición no válida (${i?.path.join('.')}: ${i?.message})` }, 400)
  }
  const { prompt, doc, selection, history, variant, review, folders, mode, reference, mobileOf, continuar, model, sistema, resta, experimento } = parsed.data
  if (experimento && doc.nodes[experimento.frame]?.type !== 'frame') return c.json({ error: 'Petición no válida (experimento)' }, 400)
  if (resta && !doc.root.length) return c.json({ error: 'La pasada de resta necesita algo que quitar: el documento está vacío' }, 400)
  const ia = elegirModelo(PROVS, model)
  if (!ia) return c.json({ error: `Modelo no configurado: ${model}` }, 400)
  if (!ia.prov.key) return c.json({ error: `Falta la clave de ${ia.prov.nombre} en el .env del servidor` }, 500)
  if (variant && (doc.nodes[variant.frame]?.type !== 'frame' || !doc.nodes[variant.of])) return c.json({ error: 'Petición no válida (variant)' }, 400)
  if (mobileOf && doc.nodes[mobileOf]?.type !== 'frame') return c.json({ error: 'Petición no válida (mobileOf)' }, 400)
  // Modo: con una web de referencia (en la petición o en el texto), mejorarla; sin ella, desde cero.
  const refSrc = variant ? null : reference || referenceIn(prompt)
  const modo: 'desde_cero' | 'mejorar_web' = mode === 'auto' ? (refSrc ? 'mejorar_web' : 'desde_cero') : mode
  let inv: Inventory | null = null
  if (modo === 'mejorar_web') {
    if (!refSrc) return c.json({ error: `Para mejorar una web, pon su dirección (https://…) o su archivo dentro de ${REF_ROOT}` }, 400)
    try { inv = await loadReference(refSrc, fetchRefHtml) } catch (e) { return c.json({ error: `No se pudo leer la referencia: ${e instanceof RefError ? e.message : (e as Error).message}` }, 400) }
  }
  // La versión móvil, en otra pasada: al mejorar una web o si el encargo la pide.
  const movil = !review && !mobileOf && !variant && !experimento && (modo === 'mejorar_web' || /m[oó]vil|\b390\b|responsive|adaptad[ao] al m/i.test(prompt))

  // Estilo: el del documento (selector) o el que pida el texto. Sus reglas van con el prompt de sistema solo si está activo.
  const estilo = variant ? null : elegirEstilo(doc.style, prompt)
  // Carpetas: las del selector y las que nombra el encargo (las del selector mandan en el papel). No en variantes ni en la revisión.
  const pedidas = variant || review ? [] : [...folders.map((f) => ({ id: f.id, papel: f.role })), ...CARPETAS.detectar(prompt)]
  const conKit = pedidas.some((f) => f.id === 'kit-dm')
  // Piezas sueltas (tarjetas, posts, carrusel), no una web: sin el paso de identidad, en fila y al tamaño pedido.
  const piezas = /\btarjetas?\b|\bposts?\b|carrusel|\b\d\s*[x×:]\s*\d\b/i.test(prompt) && !/\bweb\b|landing|p[aá]gina/i.test(prompt)
  // Capa de gusto (skills de diseño destiladas y, en lo de Dani, el kit «dm») según el tipo de encargo.
  const extra = `${doc.name} ${variant?.tipo ?? ''}${conKit ? ' marca dm' : ''}`
  // Brújula: 2 o 3 fuentes afines al tipo de encargo (siempre las mismas para el mismo texto: la revisión las vuelve a sacar).
  const kind = detectKind(`${prompt} ${extra}`)
  const guia = BRUJULA && !variant && !experimento && !resta ? guiar(BRUJULA, prompt, kind, kind === 'personal' ? { acento: '#1D9BF0 (Azul DM del kit)', letra: 'Hanken Grotesk', radio: '2' } : { acento: 'el de la paleta del encargo', letra: letraDe(kind), radio: '2–6 (botón recto)' }, { imagenes: !!IMG }) : null
  const taste = gusto(prompt, extra, { glass: estilo?.id === 'glass', apple: estilo?.id === 'apple', ref: !!inv, mobileOf: mobileOf ?? null, degradados: guia?.degradados })
  const messages: { role: string; content: string | Awaited<ReturnType<typeof refParts>> }[] = [{ role: 'system', content: [SYSTEM_PROMPT, estilo?.reglas, taste.text, guia?.text, IMG && !resta && IMG_REGLAS(IMG.modelo), sistema === 'cerrado' && SISTEMA_CERRADO(doc as never), resta && RESTA(doc as never, prompt)].filter(Boolean).join('\n\n') }]
  for (const h of history) {
    messages.push({ role: 'user', content: h.prompt }, { role: 'assistant', content: h.summary })
  }
  const brief = variant ? `\n\n${variantBrief(doc as never, variant)}` : experimento ? `\n\n${conceptoBrief(experimento.concepto, experimento.letter, mobileOf ?? experimento.frame, experimento.otros)}` : ''
  const ask = `${describeDoc(doc as never, selection)}${brief}\n\nPetición: ${prompt}${movil ? '\n\nEn esta pasada, solo la web de escritorio (1440). La versión móvil (390) va después, en otra pasada: no la dibujes ahora.' : ''}${mobileOf ? `\n\nAhora la versión móvil (390) del frame «${mobileOf}».` : ''}${continuar ? '\n\nTu respuesta anterior se cortó por largo. Sigue en el mismo frame con lo que falte (mira el documento: lo que ya está no se repite ni se vuelve a crear), sección por sección y en orden, hasta el pie. Sin variables, páginas ni marca: ya existen.' : ''}`
  // Referencias de Dani como imágenes, solo al diseñar algo nuevo (no en retoques ni en las variantes, que ya llevan dirección).
  const isNew = !resta && !variant && !experimento && !review && !mobileOf && !continuar && (!doc.root.length || (/\b(dise[nñ]a|crea|haz|hazme|monta|rehaz|redise[nñ]a)/i.test(prompt) && /landing|portada|web|p[aá]gina|pantalla|home|app|panel|dashboard|onboarding|tienda/i.test(prompt)))
  let revisado: { count: number; molde: number | null; critica: string | null; critico?: string; sinCaptura: string[] } | null = null
  if (review) {
    // En la revisión, el kit «dm» vuelve a ir delante en lo personal: es contra lo que se mide.
    // Si el turno recreó el fondo de una carpeta de referencia, sus degradados a lo ancho no son un fallo que quitar.
    const fondos = [...folders.map((f) => f.role), ...CARPETAS.detectar(prompt).map((f) => f.papel)].includes('referencia')
    const critico = criticoPara(ia.prov)
    const rev = await reviewParts(doc as never, review.frames, prompt, { fondos: fondos || !!guia?.degradados, allow: inv ? referenceAllow(inv) : undefined, brujula: guia ?? undefined, molde: ensenaTrabajos(prompt), critico })
    revisado = { count: rev.count, molde: rev.molde, critica: rev.critica, critico: critico?.nombre, sinCaptura: rev.sinCaptura }
    const kit = taste.kind === 'personal' ? await refParts('personal', prompt) : []
    messages.push({ role: 'user', content: [...kit, { type: 'text', text: describeDoc(doc as never, []) }, ...rev.parts] })
  }

  return streamSSE(c, async (stream) => {
    const ctrl = new AbortController()
    stream.onAbort(() => ctrl.abort())
    // Toda operación sale con el nombre de Dani sin tilde y comillas rectas (server/ortografia.ts).
    const send = (event: string, data: unknown) => stream.writeSSE({ event, data: JSON.stringify(event === 'op' ? limpiaOp(data) : data) })
    // Cola en orden: las fotos se resuelven antes de mandar su operación, sin adelantar a las siguientes.
    let chain: Promise<unknown> = Promise.resolve()
    const later = (fn: () => Promise<unknown>) => (chain = chain.then(fn).catch(() => {}))
    const photoCtx = photoContext(doc as never, prompt, variant)
    let symbolPath: { path: string; fillRule: 'nonzero' | 'evenodd' } | null = null
    let abiertas: Abierta[] = []
    // «carpeta:<id>/<ruta>»: el archivo real, solo si su carpeta va como materia prima y su licencia lo deja.
    const fromFolder = async (op: Op): Promise<{ op: Op } | { error: string }> => {
      if ((op.op !== 'create' && op.op !== 'update') || typeof op.props.src !== 'string' || !op.props.src.startsWith('carpeta:')) return { op }
      const id = op.props.src.slice(8).split('/')[0]
      if (abiertas.some((a) => a.id === id && a.papel === 'referencia')) return { error: `«${id}» va como referencia: su ambiente se recrea, sus archivos no se incrustan` }
      const r = await CARPETAS.resolverSrc(op.props.src)
      return r.ok ? { op: { ...op, props: { ...op.props, src: r.src } } } : { error: r.error }
    }
    // Textos de la referencia por su forma «sin comillas ni tildes del nombre», para ver qué ha cambiado.
    const refKey = (t: string) => t.toLowerCase().replace(/[«»“”"']/g, '').replace(/martín/g, 'martin').replace(/\s+/g, ' ').trim()
    const refKeys = inv ? new Map(inv.texts.map((t) => [refKey(t), t])) : null
    const said = new Set<string>()
    // Pasada de resta: solo los adornos enteros que marca el comprobador (y lo de dentro) se pueden borrar; el contenido, no.
    const marcados = resta ? borrables(doc as never, prompt) : new Set<string>()
    // Padres de lo que la resta quiso borrar y no pudo: lo de alrededor ya no se mueve (server/pasadas.ts).
    const rodeados = new Set<string>()
    const parser = new OpLineParser((r) => {
      if (r.ok && r.op.op === 'component') {
        const comp = COMPONENTS[r.op.component]
        const ok = comp && estilo?.componentes.includes(r.op.component) ? comp.schema.safeParse(r.op.data) : null
        if (!ok?.success) {
          const why = !ok ? `el componente «${r.op.component}» no está disponible` : `${ok.error.issues[0]?.path.join('.')}: ${ok.error.issues[0]?.message}`
          later(() => send('invalid', { error: why, line: r.line.slice(0, 300) }))
          return
        }
      }
      // Pasada de resta: lo que crea algo no pasa.
      if (r.ok && resta && !soloQuita(r.op)) { later(() => send('invalid', { error: 'en una pasada de resta solo se quita: no se crea nada', line: r.line.slice(0, 300) })); return }
      const lleva = r.ok && resta ? borraContenido(doc as never, r.op, marcados) : null
      if (lleva) {
        const padre = r.ok ? doc.nodes[(r.op as { id: string }).id]?.parent : null
        if (padre) rodeados.add(padre)
        later(() => send('invalid', { error: `la pasada de resta no borra contenido («${lleva.slice(0, 60)}»)`, line: r.line.slice(0, 300) }))
        return
      }
      if (r.ok && resta && mueveAlrededor(doc as never, r.op, rodeados)) { later(() => send('invalid', { error: 'la pasada de resta no mueve lo que rodea a algo que no ha podido quitar', line: r.line.slice(0, 300) })); return }
      if (r.ok) {
        // Fuera del estilo Glass el cristal sigue prohibido: la marca web.glass no pasa.
        if ((r.op.op === 'create' || r.op.op === 'update') && r.op.props.web?.glass && estilo?.id !== 'glass') { const { glass: _g, ...web } = r.op.props.web; r.op.props = { ...r.op.props, web } }
        // Imagen propia de la web de referencia: va incrustada (sirve igual en el lienzo y en la web exportada), sin tratar.
        if (r.op.op === 'create' || r.op.op === 'update') {
          const refUrl = (src: unknown) => (typeof src === 'string' && src.startsWith('ref:') ? assetDataUrl(src.slice(4).trim()) ?? '' : null)
          const u = refUrl(r.op.props.src)
          if (u !== null) r.op.props = { ...r.op.props, src: u, rawImage: true }
          // También en los cambios de una instancia (la tarjeta de un carrusel hecha con un componente).
          if (r.op.props.overrides) r.op.props = { ...r.op.props, overrides: Object.fromEntries(Object.entries(r.op.props.overrides).map(([k, o]) => { const v = refUrl(o.src); return [k, v === null ? o : { ...o, src: v, rawImage: true }] })) }
          // La pasada móvil: su frame de página es la versión móvil aunque la IA no lo marque.
          if (mobileOf && r.op.op === 'create' && r.op.type === 'frame' && !r.op.parent && (r.op.props.w ?? 0) <= 480) r.op.props = { ...r.op.props, web: { ...r.op.props.web, mobile: true } }
        }
        // Reglas de Dani: su nombre siempre sin tilde (en cualquier encargo) y, en lo suyo, comillas rectas (nunca « »).
        if ((r.op.op === 'create' || r.op.op === 'update') && typeof r.op.props.text === 'string') r.op.props = { ...r.op.props, text: sinTilde(taste.kind === 'personal' ? r.op.props.text.replace(/[«»“”]/g, '"') : r.op.props.text) }
        // Al mejorar una web, todo texto que se parece a uno de la referencia pero no es igual es un cambio que se ve
        // (lo haya corregido Trazo o la IA). En la pasada móvil no se repiten.
        if (refKeys && !mobileOf && (r.op.op === 'create' || r.op.op === 'update') && typeof r.op.props.text === 'string') {
          const now = r.op.props.text, orig = refKeys.get(refKey(now))
          if (orig && orig.replace(/\s+/g, ' ') !== now.replace(/\s+/g, ' ') && !said.has(`${orig}→${now}`)) {
            said.add(`${orig}→${now}`)
            const op = r.op
            const motivo = /[«»“”]/.test(orig) && !/[«»“”]/.test(now) ? 'Regla de Dani: comillas rectas, nunca « »' : /Martín/.test(orig) && !/Martín/.test(now) ? 'Regla de Dani: «Martin», sin tilde' : 'Ajuste de tipografía'
            later(() => send('op', resolveIcon(op)))
            later(() => send('op', { op: 'cambio', id: op.id, antes: orig, despues: now, motivo, label: 'Cambio respecto a la web' }))
            return
          }
        }
        // Cambios que propone la IA: uno por texto.
        if (r.op.op === 'cambio') { if (said.has(`${r.op.antes}→${r.op.despues}`)) return; said.add(`${r.op.antes}→${r.op.despues}`) }
        // «"path":"simbolo"»: el símbolo de la identidad, sin que la IA tenga que copiar su trazado.
        if ((r.op.op === 'create' || r.op.op === 'update') && r.op.props.path === 'simbolo' && symbolPath?.path) r.op.props = { ...r.op.props, path: symbolPath.path, vb: [100, 100], fillRule: symbolPath.fillRule }
        // Un frame interior sin relleno es un contenedor (una fila, una columna): transparente, no blanco.
        if (r.op.op === 'create' && r.op.type === 'frame' && r.op.parent && r.op.props.fill === undefined && !r.op.props.fills && !r.op.props.instanceOf) r.op.props = { ...r.op.props, fill: 'transparent' }
        // «"path":"dm"»: la marca del kit «dm» con su aviso (server/dm.ts), en varias piezas.
        if (r.op.op === 'create' && r.op.props.path === 'dm') {
          for (const op of dmMark(r.op.id, r.op.parent ?? null, r.op.props, r.op.label)) later(() => send('op', op))
          return
        }
        // Imágenes generadas, en la imagen o en los cambios de una instancia (la tarjeta de un trabajo hecha con un componente):
        // «objeto:<…>», un objeto del juego (generado e igualado con los demás; sin proveedor, un marcador liso), e
        // «ia:<…>», un visual a medida recortado a su caja (sin proveedor, se queda sin imagen).
        // «protagonista:<…>», el objeto protagonista del modo experimento: generado sobre fondo liso y sin fondo (PNG con alfa).
        const generada = (src: unknown) => typeof src === 'string' && /^(objeto|ia|protagonista):/.test(src)
        if ((r.op.op === 'create' || r.op.op === 'update') && (generada(r.op.props.src) || Object.values(r.op.props.overrides ?? {}).some((o) => generada(o.src)))) {
          const op = r.op
          const caja = { w: op.props.w ?? doc.nodes[op.id]?.w ?? 1600, h: op.props.h ?? doc.nodes[op.id]?.h ?? 900 }
          const resolver = async (src: string): Promise<string> => {
            const prota = src.startsWith('protagonista:')
            if (prota) {
              const texto = src.slice(13).trim().slice(0, 600)
              if (!IMG) return ''
              try {
                const o = await protagonista(texto, IMG)
                void send('juego', { tipo: 'protagonista', objeto: texto, url: o.dataUrl, modelo: o.modelo, proveedor: o.proveedor, intentos: 1, costeUsd: 0 })
                return o.dataUrl
              } catch (e) {
                void send('juego', { tipo: 'protagonista', objeto: texto, error: (e as Error).message, modelo: IMG.modelo })
                return ''
              }
            }
            const ia = src.startsWith('ia:'), texto = src.slice(ia ? 3 : 7).trim().slice(0, ia ? 600 : 200)
            if (!IMG) return ia ? '' : MARCADOR
            try {
              if (ia) {
                const v = await visualIA(texto, caja.w / Math.max(1, caja.h), IMG)
                void send('juego', { tipo: 'ia', objeto: texto, url: v.dataUrl, modelo: v.modelo, proveedor: v.proveedor, intentos: 1, costeUsd: v.costeUsd })
                return v.dataUrl
              }
              const o = await objetoDelJuego(texto, IMG, JUEZ)
              void send('juego', { tipo: 'objeto', objeto: texto, url: o.dataUrl, modelo: o.modelo, proveedor: o.proveedor, intentos: o.intentos, rechazos: o.rechazos, costeUsd: o.costeUsd })
              return o.dataUrl
            } catch (e) {
              void send('juego', { tipo: ia ? 'ia' : 'objeto', objeto: texto, error: (e as Error).message, modelo: IMG.modelo })
              return ia ? '' : MARCADOR
            }
          }
          const ready = (async (): Promise<Op> => {
            const props = { ...op.props }
            if (generada(props.src)) Object.assign(props, { src: await resolver(props.src!), rawImage: true })
            if (props.overrides) props.overrides = Object.fromEntries(await Promise.all(Object.entries(props.overrides).map(async ([k, o]) => [k, generada(o.src) ? { ...o, src: await resolver(o.src as string), rawImage: true } : o])))
            return { ...op, props } as Op
          })()
          later(async () => send('op', await ready))
          return
        }
        const line = r.line
        const ready = fromFolder(r.op).then(async (x): Promise<{ op: Op } | { error: string }> => ('op' in x ? { op: await resolvePhotos(resolveIcon(x.op), photoCtx) } : x))
        later(async () => { const x = await ready; return 'op' in x ? send('op', x.op) : send('invalid', { error: x.error, line: line.slice(0, 300) }) })
      } else later(() => send('invalid', { error: r.error, line: r.line.slice(0, 300) }))
    })
    try {
      // En la revisión, con el diseño hecho: el paso «Brújula» con lo que de verdad quedó en lugar de cada web.
      if (review && guia) await send('brujula', { fuentes: hecho(doc as never, guia) })
      // La revisión, a la vista: fallos medidos (con los del molde de trabajos) y la crítica del segundo modelo.
      if (revisado) await send('thinking', { text: `Revisión: ${revisado.count} fallos medidos${revisado.sinCaptura.length ? ` · vista sin verificar (sin captura de ${revisado.sinCaptura.join(', ')})` : ''}${revisado.molde !== null ? ` (${revisado.molde} del molde de trabajos, a 2560, 1440 y 390)` : ''}${revisado.critico ? (revisado.critica ? ` · crítica de las capturas de ${revisado.critico}` : ` · sin crítica de ${revisado.critico}`) : ''}\n${revisado.critica ? `${revisado.critica.trim().slice(0, 900)}\n` : ''}` })
      if (!review) {
        // Diseño nuevo: primero la identidad (alma), con su nota, su marca y su página; luego la web sale de ella.
        let idBrief = ''
        let tone: ReturnType<typeof moodRefs> = []
        // Antes de diseñar, abre las carpetas pedidas: hoja de contacto, notas y papel (con su aviso de licencia) a la vista del turno.
        if (pedidas.length) {
          await send('start', { model: ia.model, estilo: estilo?.id ?? null, gusto: taste.kind, fase: 'carpetas' })
          abiertas = await CARPETAS.abrir(pedidas)
          for (const a of abiertas) {
            await send('carpeta', { id: a.id, nombre: a.nombre, papel: a.papel, licencia: a.licencia, aviso: a.aviso, archivos: a.lista.length, hoja: a.hoja ? `/api/carpetas/${a.id}/contacto.jpg` : null })
            await send('thinking', { text: `Carpeta abierta: ${a.nombre} · hoja de contacto${a.leeme ? ' + notas' : ''} · ${a.papel === 'materia_prima' ? 'materia prima' : 'referencia'}\n` })
          }
        }
        // La brújula, a la vista del turno: qué toma de cada fuente y qué cambia (una vez por encargo, no en la móvil).
        if (guia && !mobileOf && !continuar) {
          await send('brujula', { fuentes: guia.fuentes })
          await send('thinking', { text: `Brújula: ${guia.fuentes.map((f) => f.nombre).join(' · ')}\n` })
        }
        if (isNew && taste.kind !== 'app' && !piezas && modo === 'desde_cero') {
          await send('start', { model: ia.model, estilo: estilo?.id ?? null, gusto: taste.kind, fase: 'alma' })
          await send('thinking', { text: 'Busco la metáfora de la marca: tres del mundo real y me quedo con la que no valdría para cualquiera del sector…\n' })
          const t0 = Date.now()
          const id = await buildIdentity({ url: AI_URL, key: AI_KEY, model: AI_MODEL, effort: AI_EFFORT, prompt, kind: taste.kind, name: doc.name, signal: ctrl.signal })
          console.info(`alma: ${id ? `«${id.metaforas[id.elegida]?.metafora}» (${id.tono})` : 'sin identidad'} en ${((Date.now() - t0) / 1000).toFixed(0)} s`)
          // Tres propuestas de símbolo, a mano; el juez sin contexto elige la que se reconoce.
          let judged: Awaited<ReturnType<typeof judgeSymbols>> = null
          if (id?.simbolo.path) {
            const seed = [...prompt].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7)
            await send('thinking', { text: 'Dibujo tres símbolos y miro cuál se reconoce sin leer…\n' })
            judged = await judgeSymbols(id, { url: AI_URL, key: AI_KEY, model: AI_MODEL, signal: ctrl.signal }, seed)
            const pick = judged?.list[judged.best]
            if (pick) id.simbolo = { ...id.simbolo, objeto: pick.objeto, path: pick.path, fillRule: pick.fillRule }
            console.info(`logos: ${judged?.list.map((p) => `«${p.objeto}» visto «${p.visto}» ${p.nota}`).join(' · ')}`)
          }
          if (id) symbolPath = id.simbolo
          if (id) {

            // La página «Identidad» va antes que la web: si la página actual está vacía, es ella; si no, una nueva.
            const pages = pagesOf(doc as never)
            const page = { current: (doc.page ?? pages[0].id) as string, empty: !doc.root.length, taken: pages.map((p) => p.id) }
            // La identidad busca sus fotos aparte: la web puede repetirlas (es la misma marca).
            const idPhotos = { ...photoCtx, used: new Set<string>() }
            for (const op of identityOps(id, taste.kind, page, judged)) {
              const ready = resolvePhotos(op as never, idPhotos)
              later(async () => send('op', await ready))
            }
            idBrief = `\n\n${identityBrief(id, taste.kind)}`
            tone = moodRefs(id.referencias)
          }
        }
        // Mejorar una web: su inventario y sus capturas (a 1440, o a 390 en la pasada móvil) en lugar de las referencias de tono.
        if (inv) {
          await send('thinking', { text: `Leo la web de referencia: ${inv.sections.length} secciones y ${inv.assets.length} imágenes propias…\n` })
          const shots = await referenceShots(inv, mobileOf ? 390 : 1440, safeUrl).catch((e) => { console.warn(`referencia: sin capturas (${(e as Error).message})`); return [] })
          const parts = shots.flatMap((sh) => [{ type: 'text' as const, text: `Captura de la referencia${mobileOf ? ' a 390' : ''}: «${sh.label}»` }, { type: 'image_url' as const, image_url: { url: sh.url } }])
          messages.push({ role: 'user', content: [...parts, { type: 'text', text: `${referenceBrief(inv)}\n\n${ask}` }] as never })
        } else {
          const refs = isNew ? await refParts(taste.kind, `${prompt} ${doc.name}`, tone) : []
          const text = `${ask}${idBrief}${piezas ? `\n\n${PIEZAS}` : ''}`
          const folderParts = await carpetaParts(abiertas)
          messages.push({ role: 'user', content: refs.length || folderParts.length ? [...folderParts, ...refs, { type: 'text', text }] : text })
        }
      }
      const res = await completar(ia.prov, {
        model: ia.model,
        stream: true,
        // Con una web de referencia (todo su contenido) o la pasada móvil, más sitio: el razonamiento se come buena parte.
        max_tokens: inv || mobileOf ? 64000 : 32000,
        messages,
        ...(AI_EFFORT ? { reasoning_effort: AI_EFFORT } : {}),
      }, { signal: ctrl.signal, timeoutMs: AI_TIMEOUT })
      if (!res.ok || !res.body) {
        await send('error', { message: await errorDe(ia.prov, res) })
        return
      }
      await send('start', { model: ia.model, proveedor: ia.prov.id, sistema, resta: !!resta, estilo: estilo?.id ?? null, gusto: taste.kind, modo, referencia: inv?.source, movil: movil && !continuar, referencias: isNew && !inv ? pickRefs(taste.kind, `${prompt} ${doc.name}`).map((r) => r.file.split('/').pop()) : [] })
      const decoder = new TextDecoder()
      let sse = ''
      let thinking = ''
      let lastThink = 0
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        sse += decoder.decode(chunk, { stream: true })
        let i: number
        while ((i = sse.indexOf('\n')) >= 0) {
          const line = sse.slice(0, i).trim()
          sse = sse.slice(i + 1)
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (data === '[DONE]') continue
          try {
            const j = JSON.parse(data)
            const d = j?.choices?.[0]?.delta
            if (typeof d?.content === 'string' && d.content) parser.push(d.content)
            if (typeof d?.reasoning_content === 'string') thinking += d.reasoning_content
            // Por qué termina (si es «length», se ha quedado sin tokens a medias): al registro del servicio.
            const fin = j?.choices?.[0]?.finish_reason
            if (fin && fin !== 'stop') console.warn(`ia: termina por «${fin}»${j?.usage ? ` (${JSON.stringify(j.usage)})` : ''}`)
            // Cortada por largo: la app pide una pasada que siga con lo que falte.
            if (fin === 'length' && !review) later(() => send('cortado', {}))
            if (j?.error) later(() => send('error', { message: String(j.error.message ?? 'Error de la IA') }))
          } catch {}
        }
        if (thinking && Date.now() - lastThink > 250) {
          const text = thinking
          later(() => send('thinking', { text }))
          thinking = ''
          lastThink = Date.now()
        }
      }
      parser.end()
      await chain
      await send('done', {})
    } catch (e) {
      if (!ctrl.signal.aborted) await send('error', { message: e instanceof ErrorIA ? e.message : `No se pudo hablar con la IA: ${(e as Error).message}` })
    }
  })
})

// Proxy de imágenes: hace que las imágenes externas sean del mismo origen (para exportar a PNG).
function privateIp(ip: string) {
  if (ip.includes(':')) {
    const l = ip.toLowerCase()
    if (l.startsWith('::ffff:')) return privateIp(l.slice(7))
    return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80')
  }
  const [a, b] = ip.split('.').map(Number)
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
}
async function safeUrl(raw: string) {
  const u = new URL(raw)
  if (u.protocol !== 'https:') throw new Error('solo https')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error('host no permitido')
  return u
}
// Importar una web por URL (Playwright en el servidor). Una a la vez: abrir un navegador pesa.
let importing = false
const hostOk = new Map<string, Promise<URL>>()
const safeCached = (u: string) => {
  const host = new URL(u).host
  if (!hostOk.has(host)) hostOk.set(host, safeUrl(`https://${host}/`).catch((e) => { hostOk.delete(host); throw e }))
  return hostOk.get(host)!.then(() => {
    if (!u.startsWith('https://')) throw new Error('solo https')
    return new URL(u)
  })
}
app.post('/api/importar-web', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { url?: unknown } | null
  const url = typeof body?.url === 'string' ? body.url.trim() : ''
  if (!/^https:\/\/[^\s]+$/.test(url) || url.length > 2000) return c.json({ error: 'Pon una dirección que empiece por https://' }, 400)
  if (importing) return c.json({ error: 'Ya hay una web importándose; prueba en unos segundos.' }, 429)
  importing = true
  try {
    const r = await Promise.race([importWeb(url, safeCached), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('la web tardó demasiado')), 45000))])
    return c.json(r)
  } catch (e) {
    return c.json({ error: `No se pudo importar: ${(e as Error).message.split('\n')[0]}` }, 502)
  } finally {
    importing = false
  }
})

class ImgError extends Error {
  status: 413 | 502
  constructor(msg: string, status: 413 | 502) { super(msg); this.status = status }
}
/** Una imagen de fuera, por el proxy (solo direcciones públicas y 15 MB como mucho). */
async function fetchImage(raw: string): Promise<{ buf: Uint8Array<ArrayBuffer>; type: string }> {
  const res = await fetchPublic(raw, () => new ImgError('demasiadas redirecciones', 502))
  const type = res.headers.get('content-type') ?? ''
  if (!res.ok || !type.startsWith('image/')) throw new ImgError('imagen no disponible', 502)
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.byteLength > 15 * 1024 * 1024) throw new ImgError('imagen demasiado grande', 413)
  return { buf, type }
}

// Con t (y tinta, papel y ancho), la foto sale con el tratamiento de la marca aplicado (server/tratamiento.ts).
app.get('/api/img', async (c) => {
  const url = c.req.query('url') ?? ''
  const t = treatSchema.safeParse({ type: c.req.query('t'), ink: c.req.query('ink') || undefined, paper: c.req.query('paper') || undefined })
  try {
    if (c.req.query('t') && t.success) {
      try {
        const out = await treated(url, async () => Buffer.from((await fetchImage(url)).buf), t.data, Number(c.req.query('w')) || 1200)
        return c.body(new Uint8Array(out.buf), 200, { 'content-type': out.type, 'cache-control': 'public, max-age=86400' })
      } catch (e) {
        // Si ffmpeg no puede con ella, mejor la foto sin tratar que un hueco.
        if (e instanceof ImgError) throw e
        console.warn(`tratamiento ${t.data.type}: ${(e as Error).message}`)
      }
    }
    const { buf, type } = await fetchImage(url)
    return c.body(buf, 200, { 'content-type': type, 'cache-control': 'public, max-age=86400' })
  } catch (e) {
    if (e instanceof ImgError) return c.text(e.message, e.status)
    return c.text(`url no válida: ${(e as Error).message}`, 400)
  }
})

// Compartir: una copia del documento, de solo lectura, en /v/<id> (la sirve la misma app en modo visor).
const SHARED = root + 'data/compartidos/'
mkdirSync(SHARED, { recursive: true })
app.post('/api/compartir', bodyLimit({ maxSize: 24 * 1024 * 1024 }), async (c) => {
  const body = (await c.req.json().catch(() => null)) as { doc?: unknown } | null
  const r = docSchema.safeParse(body?.doc)
  if (!r.success) return c.json({ error: 'Documento no válido' }, 400)
  const id = randomBytes(10).toString('hex')
  writeFileSync(`${SHARED}${id}.json`, JSON.stringify(body!.doc))
  return c.json({ id, url: `/v/${id}` })
})
app.get('/api/compartido/:id', (c) => {
  const id = c.req.param('id')
  if (!/^[a-f0-9]{20}$/.test(id) || !existsSync(`${SHARED}${id}.json`)) return c.json({ error: 'Este enlace no existe' }, 404)
  return c.body(readFileSync(`${SHARED}${id}.json`, 'utf8'), 200, { 'content-type': 'application/json' })
})

// Las letras (OFL) se pueden pedir desde otra web: un HTML exportado que las enlace también las carga.
app.use('/fonts/*', async (c, next) => { await next(); c.header('Access-Control-Allow-Origin', '*') })
app.use('/*', serveStatic({ root: root + 'dist' }))
app.get('*', serveStatic({ path: root + 'dist/index.html' }))

serve({ fetch: app.fetch, hostname: HOST, port: PORT }, (i) => {
  console.log(`Trazo en http://${HOST}:${i.port} (modelo ${AI_MODEL}${AI_EFFORT ? `, esfuerzo ${AI_EFFORT}` : ''}; ${PROVS.map((p) => `${p.nombre}: ${p.modelos.length} modelo${p.modelos.length === 1 ? '' : 's'}${p.proxy ? ' por proxy' : ''}`).join(', ')})`)
})
