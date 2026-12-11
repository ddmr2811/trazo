// Modo Experimento: el mismo encargo en 4 direcciones radicalmente distintas. Primero, un director creativo (Astra por
// el proxy de texto, TRAZO_EXPERIMENTO_MODEL) propone 4 conceptos en JSON validado: la idea, un objeto protagonista con
// su prompt de imagen, una tipografía con carácter (solo letras de Trazo), una paleta (si el encargo trae marca, manda la
// marca) y la regla que rompe. Los que se parecen entre sí se rechazan y se piden otros (diversidad medida). Después,
// 4 agentes maquetan a la vez, uno por concepto, con el objeto en capas con el texto. Al final, el crítico puntúa
// sorpresa y oficio; lo que no se puede leer no vale (contraste AA medido).
import { z } from 'zod'

/** Letras que Trazo tiene (el mismo contrato que el prompt de sistema). */
export const LETRAS = ['Funnel Display', 'Bricolage Grotesque', 'Familjen Grotesk', 'Schibsted Grotesk', 'Host Grotesk', 'Instrument Sans', 'Geist', 'Geist Mono', 'Literata', 'Newsreader'] as const
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/)

export const conceptoSchema = z.object({
  nombre: z.string().min(2).max(40),
  idea: z.string().min(10).max(320),
  objeto: z.object({
    que: z.string().min(3).max(160),
    /** El prompt de imagen del objeto, en inglés, sobre fondo liso (Trazo le quita el fondo). */
    prompt: z.string().min(10).max(600),
    capa: z.enum(['delante', 'detras']),
  }),
  tipografia: z.object({ titular: z.enum(LETRAS), texto: z.enum(LETRAS), porque: z.string().max(200) }),
  paleta: z.object({ fondo: hex, tinta: hex, acento: hex, fondoOscuro: hex, tintaOscuro: hex }),
  rompe: z.string().min(5).max(200),
  composicion: z.string().min(10).max(320),
})
export type Concepto = z.infer<typeof conceptoSchema>

/** Los colores de marca que da el encargo (hex). */
export const marcaDe = (prompt: string) => [...new Set((prompt.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((x) => x.toLowerCase()))]

/** Valida la respuesta del director: conceptos con el esquema y, si el encargo trae marca, con su color. */
export function validarConceptos(raw: unknown, prompt: string): { ok: Concepto[]; errores: string[] } {
  const lista = Array.isArray(raw) ? raw : (raw as { conceptos?: unknown })?.conceptos
  if (!Array.isArray(lista)) return { ok: [], errores: ['no hay lista de conceptos'] }
  const marca = marcaDe(prompt)
  const ok: Concepto[] = [], errores: string[] = []
  lista.forEach((c, i) => {
    const r = conceptoSchema.safeParse(c)
    if (!r.success) { errores.push(`concepto ${i + 1}: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`); return }
    const usados = Object.values(r.data.paleta).map((x) => x.toLowerCase())
    if (marca.length && !marca.some((m) => usados.includes(m))) { errores.push(`concepto ${i + 1}: no usa la marca del encargo (${marca.join(', ')})`); return }
    ok.push(r.data)
  })
  return { ok, errores }
}

// ───────────────────────── Diversidad ─────────────────────────

const plano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const VACIAS = new Set('de la el los las un una unos unas y o con sin en por para del al que su sus a lo como mas muy the of and with on in a an to'.split(' '))
const palabras = (s: string) => new Set((plano(s).match(/[a-zñ]{3,}/g) ?? []).filter((w) => !VACIAS.has(w)))
const jaccard = (a: Set<string>, b: Set<string>) => { const i = [...a].filter((x) => b.has(x)).length; const u = new Set([...a, ...b]).size; return u ? i / u : 0 }
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const luz = (h: string) => { const [r, g, b] = rgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 }
const tono = (h: string) => { const [r, g, b] = rgb(h); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 24) return null; const t = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (t * 60 + 360) % 360 }

/** Parecido entre dos conceptos (0 = nada que ver, 1 = el mismo): letra, luz del fondo, tono del acento, capa del
 * objeto y palabras de la idea, del objeto y de la composición. Medido, no a ojo. */
export function parecido(a: Concepto, b: Concepto): number {
  const letra = (a.tipografia.titular === b.tipografia.titular ? 0.6 : 0) + (a.tipografia.texto === b.tipografia.texto ? 0.4 : 0)
  const fondo = 1 - Math.min(1, Math.abs(luz(a.paleta.fondo) - luz(b.paleta.fondo)) / 0.5)
  const ta = tono(a.paleta.acento), tb = tono(b.paleta.acento)
  const acento = ta === null || tb === null ? (ta === tb ? 1 : 0) : 1 - Math.min(1, Math.min(Math.abs(ta - tb), 360 - Math.abs(ta - tb)) / 60)
  const capa = a.objeto.capa === b.objeto.capa ? 1 : 0
  const texto = jaccard(palabras(`${a.idea} ${a.objeto.que}`), palabras(`${b.idea} ${b.objeto.que}`))
  const forma = jaccard(palabras(a.composicion), palabras(b.composicion))
  return 0.2 * letra + 0.15 * fondo + 0.15 * acento + 0.1 * capa + 0.25 * texto + 0.15 * forma
}

/** Los conceptos que sobran por parecerse a uno anterior (umbral 0,55): índices a sustituir. */
export function repetidos(cs: Concepto[], umbral = 0.55): number[] {
  const fuera: number[] = []
  cs.forEach((c, i) => { if (cs.slice(0, i).some((o, j) => !fuera.includes(j) && parecido(c, o) >= umbral)) fuera.push(i) })
  return fuera
}

// ───────────────────────── El director (fase de concepto) ─────────────────────────

export type Pedir = (sistema: string, usuario: string) => Promise<string>

const DIRECTOR = `Eres director creativo de un estudio que sorprende. Para un encargo propones conceptos de web que no salen de una plantilla: cada uno parte de una idea propia y de un OBJETO PROTAGONISTA real y fotografiable (un tocadiscos, una viga de acero con su ficha, una caja de setas, una radio sampler…) que se mezcla con la tipografía (la palabra gigante detrás del objeto, el objeto que pisa el titular). Cada concepto tiene un punto de riesgo: una regla de diseño web que rompe a propósito, sin romper la lectura.
Reglas:
- Devuelve SOLO un JSON: {"conceptos":[…]} con exactamente los que se piden, cada uno con: nombre (2–4 palabras), idea (la metáfora en una frase), objeto {que (en español), prompt (en inglés: el objeto solo, entero, sobre un fondo liso de un color plano, luz de estudio, sin texto, sin logos, sin personas), capa ("delante" o "detras" del titular)}, tipografia {titular, texto, porque} con letras SOLO de esta lista: ${LETRAS.join(', ')}; paleta {fondo, tinta, acento, fondoOscuro, tintaOscuro} en #rrggbb (la tinta sobre el fondo, y la oscura sobre el fondo oscuro, con contraste AA); rompe (la regla que rompe); composicion (cómo se compone la portada en capas, en una frase).
- Los conceptos, radicalmente distintos entre sí: otra metáfora, otro objeto, otra letra de titular, otra luz de fondo y otro tono de acento.
- Si el encargo da colores de marca, cada paleta los usa (la marca manda sobre cualquier gusto por defecto).
- Nada de nombres de clientes reales, cifras inventadas ni marcas ajenas en el objeto.`

/** Pide `n` conceptos al director, los valida y sustituye los que se parecen (hasta 2 rondas más). */
export async function conceptos(prompt: string, pedir: Pedir, n = 4): Promise<{ conceptos: Concepto[]; rondas: number; descartados: string[] }> {
  const descartados: string[] = []
  let lista: Concepto[] = []
  let rondas = 0
  for (; rondas < 3 && lista.length < n; rondas++) {
    const faltan = n - lista.length
    const evitar = lista.length ? `\n\nYa hay estos conceptos; los nuevos tienen que ser radicalmente distintos de ellos (otra idea, otro objeto, otra letra, otra luz):\n${lista.map((c) => `- ${c.nombre}: ${c.idea} (objeto: ${c.objeto.que}; letra ${c.tipografia.titular}; fondo ${c.paleta.fondo}; acento ${c.paleta.acento})`).join('\n')}` : ''
    const txt = await pedir(DIRECTOR, `Encargo: ${prompt}\n\nDame ${faltan} concepto${faltan === 1 ? '' : 's'}.${evitar}`)
    let raw: unknown = null
    try { raw = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)) } catch { descartados.push(`ronda ${rondas + 1}: JSON no válido`); continue }
    const v = validarConceptos(raw, prompt)
    descartados.push(...v.errores.map((e) => `ronda ${rondas + 1}: ${e}`))
    const todos = [...lista, ...v.ok]
    const fuera = repetidos(todos)
    for (const i of fuera) if (i >= lista.length) descartados.push(`ronda ${rondas + 1}: «${todos[i].nombre}» se parece demasiado a otro (parecido ${Math.max(...todos.slice(0, i).map((o) => parecido(todos[i], o))).toFixed(2)})`)
    lista = todos.filter((_, i) => !fuera.includes(i)).slice(0, n)
  }
  return { conceptos: lista, rondas, descartados }
}

// ───────────────────────── Paralelo ─────────────────────────

/** Hace `fn` para cada elemento con `max` a la vez como mucho, en orden y sin que un fallo tumbe a los demás. */
export async function enParalelo<T, R>(xs: T[], max: number, fn: (x: T, i: number) => Promise<R>): Promise<({ ok: true; valor: R } | { ok: false; error: string })[]> {
  const out: ({ ok: true; valor: R } | { ok: false; error: string })[] = new Array(xs.length)
  let siguiente = 0
  const obrero = async () => {
    while (siguiente < xs.length) {
      const i = siguiente++
      try { out[i] = { ok: true, valor: await fn(xs[i], i) } } catch (e) { out[i] = { ok: false, error: (e as Error).message } }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(max, xs.length)) }, obrero))
  return out
}

// ───────────────────────── El crítico ─────────────────────────

export interface Nota { sorpresa: number; oficio: number; porque: string }
export interface Veredicto { frame: string; sorpresa: number; oficio: number; fallosAA: number; estado: 'vale' | 'corregir' | 'descartada'; porque: string; sinVerificar: boolean }

/** El oficio manda: con fallos de contraste AA o un oficio bajo, se corrige una vez; si sigue igual, se descarta.
 * El orden, por sorpresa entre las que valen (y las descartadas al final). */
export function veredicto(frame: string, n: Nota, fallosAA: number, corregida: boolean, opts: { minimo?: number; sinVerificar?: boolean } = {}): Veredicto {
  const minimo = opts.minimo ?? 6
  // Un fallo de contraste medido baja el oficio aunque el crítico no lo vea.
  const oficio = Math.min(n.oficio, fallosAA ? Math.max(0, 6 - fallosAA) : 10)
  const ok = oficio >= minimo && fallosAA === 0
  return { frame, sorpresa: n.sorpresa, oficio, fallosAA, estado: ok ? 'vale' : corregida ? 'descartada' : 'corregir', porque: n.porque, sinVerificar: !!opts.sinVerificar }
}
export const ordenar = (vs: Veredicto[]) => [...vs].sort((a, z) => (a.estado === 'descartada' ? 1 : 0) - (z.estado === 'descartada' ? 1 : 0) || z.sorpresa - a.sorpresa || z.oficio - a.oficio)

export const CRITICO = `Eres crítico de diseño. Ves capturas de 4 direcciones de una misma web (escritorio y móvil si la hay) y su concepto. Puntúa cada una de 0 a 10 en:
- sorpresa: ¿sale de una plantilla o tiene una idea propia, con el objeto mezclado con la tipografía y un punto de riesgo que funciona?
- oficio: legibilidad, contraste, jerarquía, que nada se pise ni se corte, que el móvil funcione. Sorprender sin que se pueda leer no vale.
Responde SOLO un JSON: {"notas":[{"frame":"<id>","sorpresa":n,"oficio":n,"porque":"una frase"}]} con una entrada por dirección.`

export const notasSchema = z.object({ notas: z.array(z.object({ frame: z.string(), sorpresa: z.number().min(0).max(10), oficio: z.number().min(0).max(10), porque: z.string().max(400) })) })

/** El brief que lleva cada agente: su concepto, entero, y cómo va el objeto protagonista. */
export function conceptoBrief(c: Concepto, letra: string, frame: string, otros: string[]): string {
  const p = letra.toLowerCase()
  return `## Modo experimento: dirección ${letra} de 4
Haces una de 4 direcciones radicalmente distintas del mismo encargo; las otras («${otros.join('», «')}») las hacen otros diseñadores a la vez. Trabaja solo dentro del frame "${frame}" (1440 de ancho, ya creado): todo lo que crees va dentro, con x,y relativas a él; puedes cambiar su fill y su h, no su posición. Empieza todos los ids por "${p}-".

Concepto «${c.nombre}» (síguelo entero; manda sobre el gusto por defecto en paleta, letra y composición, nunca sobre la accesibilidad):
- Idea: ${c.idea}
- Objeto protagonista: ${c.objeto.que}. Va como una imagen con "src":"protagonista:${c.objeto.prompt.replace(/"/g, "'")}" (Trazo la genera y le quita el fondo: es el objeto recortado, sin caja ni marco ni radio) y "rawImage":true, GRANDE (de 600 a 1100 de ancho en la portada), en capas con el titular: ${c.objeto.capa === 'delante' ? 'créala DESPUÉS del titular para que lo pise' : 'créala ANTES del titular, que va encima'}, solapándose con él y sangrando fuera de la retícula (puede salirse por un borde del frame). Puede volver más pequeña en otro tramo.
- Tipografía: titulares en «${c.tipografia.titular}» (grandes, con carácter: ${c.tipografia.porque}); texto en «${c.tipografia.texto}».
- Paleta: fondo ${c.paleta.fondo}, tinta ${c.paleta.tinta}, acento ${c.paleta.acento}; en oscuro, fondo ${c.paleta.fondoOscuro} y tinta ${c.paleta.tintaOscuro}. Con variables ("var" con light y dark) y el botón de tema, para que funcione en claro y en oscuro.
- La regla que rompe: ${c.rompe}
- Composición: ${c.composicion}
Sorprende, pero todo se lee a la primera: contraste AA en los dos temas, nada que se pise salvo el objeto con el titular a propósito. Entre 25 y 70 operaciones.`
}
