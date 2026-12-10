// Medida de texto para los componentes que calculan su geometría al crearse.
// En el navegador se mide de verdad (canvas con la fuente cargada); en el servidor y en las pruebas, una aproximación.

export interface FontSpec {
  size: number
  weight: number
  family: string
  letterSpacing?: number
}
export type Measure = (text: string, f: FontSpec) => number

const approx: Measure = (text, f) => text.length * (f.size * (f.weight >= 600 ? 0.6 : 0.55) + (f.letterSpacing ?? 0))

let current: Measure = approx
export const measure: Measure = (text, f) => current(text, f)
export function setMeasure(m: Measure) {
  current = m
}

/** Corta un texto en líneas que caben en maxW (por palabras; una palabra que no cabe se parte). */
export function wrap(text: string, maxW: number, f: FontSpec): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next, f) <= maxW) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = word
    while (measure(line, f) > maxW && line.length > 1) {
      let k = line.length - 1
      while (k > 1 && measure(line.slice(0, k), f) > maxW) k--
      lines.push(line.slice(0, k))
      line = line.slice(k)
    }
  }
  if (line || !lines.length) lines.push(line)
  return lines
}
