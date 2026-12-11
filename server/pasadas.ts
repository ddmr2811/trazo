// Cómo genera la IA: «sistema cerrado» (solo con lo que el documento ya tiene) o «libre» (como siempre), y la
// «pasada de resta» (quitar sobrediseño, sin añadir nada).
import type { Doc, Op } from '../shared/ops.ts'
import { tells } from './tells.ts'

/** El sistema que ya tiene el documento: variables, letras, colores y radios en uso. */
export function sistemaDe(doc: Doc): string {
  const ns = Object.values(doc.nodes)
  const cuenta = (xs: (string | number)[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string | number, number>())].sort((a, z) => z[1] - a[1]).map(([x]) => x)
  const vars = (doc.variables ?? []).slice(0, 40).map((v) => `${v.id} (${Object.entries(v.values).map(([m, x]) => `${m}: ${x}`).join(', ')})`)
  const letras = cuenta(ns.filter((n) => n.type === 'text').map((n) => `${n.fontFamily} ${n.fontWeight}`)).slice(0, 8)
  const tallas = cuenta(ns.filter((n) => n.type === 'text').map((n) => n.fontSize)).slice(0, 10).sort((a, z) => Number(a) - Number(z))
  const colores = cuenta(ns.flatMap((n) => [n.fill, n.stroke]).filter((c) => /^#[0-9a-f]{6}/i.test(c))).slice(0, 14)
  const radios = cuenta(ns.filter((n) => n.type !== 'text').map((n) => n.radius)).slice(0, 6).sort((a, z) => Number(a) - Number(z))
  const comps = ns.filter((n) => n.component).map((n) => n.name).slice(0, 20)
  return [
    vars.length && `- Variables: ${vars.join('; ')}`,
    letras.length && `- Letras: ${letras.join(', ')}; tallas: ${tallas.join(', ')}`,
    colores.length && `- Colores: ${colores.join(', ')}`,
    radios.length && `- Radios: ${radios.join(', ')}`,
    comps.length && `- Componentes: ${comps.join(', ')}`,
  ].filter(Boolean).join('\n')
}

export const SISTEMA_CERRADO = (doc: Doc) => `## Sistema cerrado (manda sobre «Gusto», el estilo y la brújula)
El documento ya tiene su sistema de diseño: úsalo tal cual. Ni colores, ni letras, ni tallas, ni radios, ni sombras, ni componentes nuevos; con variables, atado a ellas ("bind"). Si algo no cabe, se resuelve con lo que hay (otro tamaño de la escala, otro componente o una instancia).
${sistemaDe(doc) || '- (el documento aún no tiene sistema: usa uno solo, corto, y repítelo)'}`

/** Lo que una pasada de resta corrige (de server/tells.ts): guía al modelo, casi siempre con un "update". */
const SOBRA = new Set(['cristal', 'halo', 'degradado', 'glifo', 'icono-en-cuadro', 'eyebrow', 'subtitulos', 'insignia', 'pastilla', 'estado', 'numeracion', 'staccato', 'peso-extremo', 'familias'])
/** De eso, lo que es un adorno entero y se puede borrar. Un cristal, un halo o una pastilla se arreglan en su sitio:
 * la tarjeta, la web o el botón que los llevan son contenido. */
const BORRABLES = new Set(['eyebrow', 'insignia', 'glifo', 'icono-en-cuadro', 'numeracion'])

const sobrantes = (doc: Doc, prompt: string) => tells(doc, prompt).filter((t) => SOBRA.has(t.rule) && t.id)
/** Los ids que una resta puede borrar aunque lleven texto. */
export const borrables = (doc: Doc, prompt: string) => new Set(sobrantes(doc, prompt).filter((t) => BORRABLES.has(t.rule)).map((t) => t.id))

export function RESTA(doc: Doc, prompt: string) {
  const fallos = sobrantes(doc, prompt).slice(0, 40)
  return `## Pasada de resta (solo quitar; manda sobre todo lo demás)
No añadas nada: solo "delete" y "update" que quitan (un relleno de cristal pasa a opaco o a transparent, una sombra o un borde fuera, un degradado a su color plano con "fills": [] y su "fill", una etiqueta de adorno borrada). Quita el sobrediseño: cristal y desenfoques fuera de los controles, sombras de color y halos, degradados que no son de la marca, cajas y bordes de más, iconos y glifos de adorno, eyebrows, subtítulos grises, insignias sin estado, pastillas (a radio 2–6). El contenido real (textos, cifras, fotos, enlaces, campos) se queda; si al quitar algo queda un hueco, se cierra moviendo lo de debajo.
${fallos.length ? `Lo que el comprobador ya ve de más:\n${fallos.map((t) => `- ${t.id || 'página'}: ${t.what}`).join('\n')}` : ''}`
}

/** En una pasada de resta no se crea nada (ni frames, ni variables, ni páginas, ni marca). */
export const soloQuita = (op: Op) => op.op === 'update' || op.op === 'move' || op.op === 'delete' || op.op === 'note' || op.op === 'cambio'

/** Un borrado de la resta que se lleva contenido: algún texto o imagen suyo (o él) que no es un adorno borrable.
 * Devuelve ese texto (o «imagen …») o null si se puede borrar. */
export function borraContenido(doc: Doc, op: Op, marcados: Set<string>): string | null {
  if (op.op !== 'delete') return null
  const textos: string[] = []
  const walk = (id: string, libre: boolean) => {
    const n = doc.nodes[id]
    if (!n) return
    const ok = libre || marcados.has(id)
    if (n.type === 'text' && n.text.trim() && !ok) textos.push(n.text)
    if (n.type === 'image' && !ok) textos.push(`imagen ${n.name}`)
    n.children.forEach((c) => walk(c, ok))
  }
  walk(op.id, false)
  return textos[0] ?? null
}

/** Tras un borrado que la resta no ha podido hacer, lo de alrededor no se mueve: el hueco que iba a cerrar no existe y
 * moverlo lo monta encima de lo que se ha quedado (un botón sobre la etiqueta que no se pudo quitar). Cuenta como mover
 * un «update» con x o y, o un «move», de un nodo con el mismo padre que algo rechazado. */
export function mueveAlrededor(doc: Doc, op: Op, padres: Set<string>): boolean {
  if (op.op !== 'update' && op.op !== 'move') return false
  if (op.op === 'update' && op.props.x === undefined && op.props.y === undefined) return false
  const p = doc.nodes[op.id]?.parent
  return !!p && padres.has(p)
}
