// Junta las tandas de cada variante (resultados/<variante>*/resumen.json) y escribe la tabla de RESULTADOS.md.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'

type Fila = { caso: string; sistemaChars: number; salidaChars: number; ops: number; lineasNoValidas: number; opsRechazadas: number; tells: number; tellsPorRegla: Record<string, number>; legibilidad: number; marcaUsada: number | null; violetas: number; letras: string[]; segundos: number }
const R = 'scripts/astra-107/resultados'
const VARIANTES: [string, string][] = [['A', 'A · base (#90)'], ['B', 'B · sin reglas duplicadas'], ['C', 'C · B + la marca manda sobre lo de Sepal']]
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)
const f1 = (x: number) => (Number.isNaN(x) ? '—' : x.toFixed(1).replace('.', ','))
const SERIF = new Set(['Newsreader', 'Literata'])
const filas: string[] = []
const por: Record<string, Fila[]> = {}
for (const [v] of VARIANTES) {
  por[v] = readdirSync(R).filter((d) => d.startsWith(`${v}-`) && existsSync(`${R}/${d}/resumen.json`)).flatMap((d) => JSON.parse(readFileSync(`${R}/${d}/resumen.json`, 'utf8')) as Fila[])
}
for (const caso of ['kit-violeta', 'sin-kit']) {
  for (const [v, nombre] of VARIANTES) {
    const xs = por[v].filter((x) => x.caso === caso)
    const adher = xs.map((x) => x.tells - x.legibilidad)
    filas.push(`| ${caso} | ${nombre} | ${xs.length} | ${f1(media(xs.map((x) => x.sistemaChars)))} | ${f1(media(xs.map((x) => x.salidaChars)))} | ${f1(media(xs.map((x) => x.ops)))} | ${xs.reduce((a, x) => a + x.lineasNoValidas + x.opsRechazadas, 0)} de ${xs.reduce((a, x) => a + x.ops + x.lineasNoValidas, 0)} | ${f1(media(adher))} | ${f1(media(xs.map((x) => x.legibilidad)))} | ${caso === 'kit-violeta' ? `${xs.filter((x) => (x.marcaUsada ?? 0) > 0).length} de ${xs.length} · serif en ${xs.filter((x) => x.letras.some((l) => SERIF.has(l))).length}` : `violeta en ${xs.filter((x) => x.violetas > 0).length} de ${xs.length}`} |`)
  }
}
const reglas = (v: string) => { const m = new Map<string, number>(); for (const x of por[v]) for (const [k, n] of Object.entries(x.tellsPorRegla)) m.set(k, (m.get(k) ?? 0) + n); return [...m].sort((a, z) => z[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ') }
const md = `# #107 · Prompts de Trazo: variantes en condiciones iguales

Mismo modelo (gpt-6.3-astra por el proxy de texto), mismo esfuerzo (high), mismas entradas sintéticas (scripts/astra-107/comparar.ts), una variable por variante (un commit cada una). Sin imágenes generadas. Al aplicar, Trazo busca las fotos en los bancos gratuitos (igual en todas).

| Caso | Variante | Pasadas | Prompt de sistema (caracteres) | Salida (caracteres) | Operaciones | No válidas o rechazadas | Fallos de reglas (media) | Fallos de legibilidad (media) | Marca del encargo |
|---|---|---|---|---|---|---|---|---|---|
${filas.join('\n')}

Fallos por regla en todas las pasadas:
${VARIANTES.map(([v, n]) => `- ${n}: ${reglas(v) || 'ninguno'}`).join('\n')}

«Fallos de reglas»: los de server/tells.ts que no son de legibilidad (eyebrows, numeraciones, icono en cuadrito, pastillas…). «Legibilidad»: contraste, letra pequeña, solapes, tapados y cortes. «Marca del encargo»: pasadas que usan los colores de la marca dada y pasadas con titulares en serif (Fraunces, la pedida, no está entre las letras de Trazo: la más cercana es Newsreader).
`
writeFileSync('scripts/astra-107/RESULTADOS.md', md)
console.log(md)
