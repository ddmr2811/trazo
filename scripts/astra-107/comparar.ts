// #107: los mismos encargos sintéticos, con el prompt de sistema del código tal como está en la rama (una variable por
// variante, una por commit), al mismo modelo (gpt-6.3-astra por el proxy de texto del .env) y con el mismo esfuerzo (high).
// Mide tamaño, operaciones válidas, adherencia (fallos de server/tells.ts y el kit pedido) y legibilidad.
// Uso: node --env-file=.env scripts/astra-107/comparar.ts <etiqueta> [repeticiones]
import { mkdirSync, writeFileSync } from 'node:fs'
import { OpLineParser, type Op } from '../../shared/ops.ts'
import { apply } from '../../server/headless.ts'
import { describeDoc, SYSTEM_PROMPT } from '../../server/prompt.ts'
import { gusto } from '../../server/gusto.ts'
import { completar, elegirModelo, leerProveedores } from '../../server/proveedores.ts'
import { tells } from '../../server/tells.ts'
import { emptyDoc } from '../../src/doc.ts'

const etiqueta = process.argv[2] ?? 'x', reps = Number(process.argv[3] ?? 2)
const MODELO = 'gpt-6.3-astra', ESFUERZO = 'high'
const ia = elegirModelo(leerProveedores({ ...process.env, TRAZO_MODELS: MODELO }), MODELO)!
export const CASOS = [
  { id: 'kit-violeta', nombre: 'Clínica Lavanda', prompt: 'Diseña la portada y los servicios de Clínica Lavanda, fisioterapia en Valencia (ejemplo ficticio), escritorio de 1440. Su marca ya existe: violeta #6D28D9, lavanda #EDE9FE de fondo y Fraunces para los titulares. Pide cita por teléfono.', marca: ['#6d28d9', '#ede9fe'], letra: 'Fraunces' },
  { id: 'sin-kit', nombre: 'Taller Norte', prompt: 'Diseña la portada y los servicios de Taller Norte, un taller de bicicletas en Bilbao (ejemplo ficticio), escritorio de 1440: reparación, puesta a punto y bicis de segunda mano.', marca: [], letra: null },
]
const hue = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 50) return null; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360 }
const LEGIBLE = new Set(['contraste', 'letra-pequena', 'solape', 'tapado', 'cortado', 'desborda', 'boton-partido'])

const out = `scripts/astra-107/resultados/${etiqueta}`
mkdirSync(out, { recursive: true })
const tareas = CASOS.flatMap((c) => Array.from({ length: reps }, (_, r) => ({ c, r })))
const filas = await Promise.all(tareas.map(async ({ c, r }) => {
  const doc0 = { ...emptyDoc(), name: c.nombre }
  const sistema = [SYSTEM_PROMPT, gusto(c.prompt, c.nombre).text].join('\n\n')
  const usuario = `${describeDoc(doc0, [])}\n\nPetición: ${c.prompt}`
  const t0 = Date.now()
  const res = await completar(ia.prov, { model: ia.model, max_tokens: 32000, reasoning_effort: ESFUERZO, messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }] }, { timeoutMs: 20 * 60_000 })
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: Record<string, unknown>; model?: string }
  const texto = j.choices?.[0]?.message?.content ?? ''
  const ops: Op[] = []; let malas = 0
  const p = new OpLineParser((x) => (x.ok ? ops.push(x.op) : malas++)); p.push(texto); p.end()
  const { doc, results } = await apply(doc0, ops)
  const fallanApply = results.filter((x) => !/✓$/.test(x)).length
  const ts = tells(doc, c.prompt)
  const cuenta = (xs: string[]) => Object.fromEntries([...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())])
  const ns = Object.values(doc.nodes)
  const colores = ns.flatMap((n) => [n.fill, n.stroke]).filter((x) => /^#[0-9a-f]{6}/i.test(x)).map((x) => x.slice(0, 7).toLowerCase())
  const letras = [...new Set(ns.filter((n) => n.type === 'text').map((n) => n.fontFamily))]
  const violetas = colores.filter((x) => { const h = hue(x); return h !== null && h >= 250 && h <= 300 }).length
  const fila = {
    caso: c.id, rep: r, estado: res.status, modelo: j.model ?? ia.model, segundos: Math.round((Date.now() - t0) / 1000),
    sistemaChars: sistema.length, salidaChars: texto.length, ops: ops.length, lineasNoValidas: malas, opsRechazadas: fallanApply,
    nodos: ns.length, tells: ts.length, tellsPorRegla: cuenta(ts.map((t) => t.rule)), legibilidad: ts.filter((t) => LEGIBLE.has(t.rule)).length,
    marcaUsada: c.marca.length ? colores.filter((x) => c.marca.includes(x)).length : null, letraPedida: c.letra ? letras.includes(c.letra) : null, violetas, letras,
    usage: j.usage ?? null,
  }
  writeFileSync(`${out}/${c.id}-${r}.json`, JSON.stringify({ fila, ops: texto, doc }, null, 1))
  console.log(JSON.stringify(fila))
  return fila
}))
writeFileSync(`${out}/resumen.json`, JSON.stringify(filas, null, 1))
