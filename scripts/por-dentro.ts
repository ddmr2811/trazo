// Abre una web por dentro sin pasar por el servidor y escribe el resumen: node --env-file=.env scripts/por-dentro.ts https://… [páginas]
// (comprueba solo https; el servidor además bloquea la red interna).
import { abrirPorDentro, clasificadorIA } from '../server/por-dentro.ts'
import { completar, elegirModelo, leerProveedores } from '../server/proveedores.ts'
const url = process.argv[2]
const provs = leerProveedores()
const ia = elegirModelo(provs, process.env.TRAZO_VISION_MODEL || null)!
const r = await abrirPorDentro(url, {
  safe: async (u) => { if (!/^https:\/\//.test(u)) throw new Error('solo https') },
  robots: async (u) => { const r = await fetch(u); return r.ok ? r.text() : null },
  clasificar: clasificadorIA((b) => completar(ia.prov, b, { timeoutMs: 120000 }), ia.model),
  paginas: Number(process.argv[3] ?? 7),
  onPaso: (t) => console.log('·', t),
})
console.log(r.lineas.join('\n')); console.log(JSON.stringify(r.hechos), r.ms, r.clave)
