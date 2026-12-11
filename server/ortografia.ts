// Reglas de texto de todas las salidas de Trazo: «Daniel Martin» / «Dani Martin» sin tilde y comillas rectas.
// Los signos de apertura ¿ ¡ los marca server/tells.ts y los corrige la revisión.
import { sinTilde } from '../shared/nombre.ts'

/** El nombre de Dani sin tilde y las comillas « » como rectas. */
const limpia = (s: string) => sinTilde(s).replace(/[«»]/g, '"')

/** La operación con todos sus textos limpios (textos, etiquetas, notas, idea de marca, datos de componentes). */
export function limpiaOp<T>(v: T): T {
  if (typeof v === 'string') return limpia(v) as T
  if (Array.isArray(v)) return v.map(limpiaOp) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpiaOp(x)])) as T
  return v
}

/** Trazo escribe en español: se exige ¿ y ¡ salvo en un texto que es claramente inglés (y sin letras del español). */
const EN = /\b(the|you|your|to|and|is|are|what|how|ready|do|can|we|it|get|now|why|who)\b/i
const ES = /[áéíóúñ¿¡]/i

/** Preguntas y exclamaciones en español sin su signo de apertura («Quieres probarlo?»). */
export function sinApertura(text: string): string[] {
  if (EN.test(text) && !ES.test(text)) return []
  const out: string[] = []
  // Cada frase que acaba en ? o ! (desde el final de la anterior) tiene que llevar su apertura.
  for (const m of text.matchAll(/[^.!?…\n]*?([?!]+)/g)) {
    const frase = m[0].trim()
    if (!frase || frase.length < 2) continue
    if (m[1].includes('?') && !frase.includes('¿')) out.push(frase)
    else if (m[1].includes('!') && !m[1].includes('?') && !frase.includes('¡')) out.push(frase)
  }
  return out
}
