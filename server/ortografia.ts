// Reglas de texto de todas las salidas de Trazo (Dani, 10-12-2026): «Daniel Martin» / «Dani Martin» sin tilde y
// comillas rectas, nunca angulares. Las dos se corrigen sin riesgo en todo lo que sale hacia el lienzo; los signos de
// apertura ¿ ¡ no (dónde empieza la pregunta no se adivina bien): esos los marca server/tells.ts y los corrige la revisión.

/** El nombre de Dani sin tilde y las comillas « » como rectas. */
export function limpia(s: string): string {
  return s.replace(/\b(Dani|Daniel)(\s+)Mart([íÍ])n\b/gi, (_, a: string, sp: string, i: string) => `${a}${sp}Mart${i === 'Í' ? 'I' : 'i'}n`).replace(/[«»]/g, '"')
}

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
