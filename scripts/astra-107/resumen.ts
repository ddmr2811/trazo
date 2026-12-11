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

## Qué se queda y qué no
- Se quedan B y C. C cumple el objetivo: con una marca violeta propia, Astra la usa en 5 de 5 pasadas (A y B: 0 de 5) y la legibilidad del caso mejora (fallos de 7,2 a 3,8 de media); sin marca, nada cambia (violeta en 0 de 5; legibilidad 5,0 frente a 5,4, dentro del ruido entre pasadas, que va de 3 a 10). B quita 362 caracteres del prompt y la legibilidad mejora en los dos casos frente a A (7,2 → 5,0 y 5,0 → 2,2).
- Lo que empeora y no se esconde: con B aparece el «icono en cuadrito» (5 en 10 pasadas; A, 0) y en C sigue (4 en 10). En C suben las líneas no válidas del caso con marca (12 de 246): Astra pide «Fraunces», que no está entre las letras de Trazo (la lista es un contrato y no se toca), y el resto son el fallo de abajo.
- D (con marca propia, la letra que no está en Trazo se cambia por la más parecida) y E (el icono en cuadrito en su propia línea), pensadas para esos dos empeoramientos, NO se han podido medir: el proxy devolvió 429 «model_cooldown / usage_limit_reached» para gpt-6.3-astra (reinicio en unas 4 h 13 min). Sin medida no se quedan: revertidas (los commits siguen en la historia).
- Fallo que ya estaba (también en A), sin arreglar aquí: una instancia con "overrides" sobre "$self" rompe apply («undefined is not iterable»); cuenta como operación rechazada en todas las variantes.
`
writeFileSync('scripts/astra-107/RESULTADOS.md', md)
console.log(md)
