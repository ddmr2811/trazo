// Abre una web por dentro sin pasar por el servidor y escribe el resumen: node --env-file=.env scripts/por-dentro.ts https://… [páginas]
// (las mismas comprobaciones de red que el servidor: solo https públicas, sin rutas sensibles y cada redirección comprobada).
import { abrirPorDentro, clasificadorIA } from '../server/por-dentro.ts'
import { completar, elegirModelo, leerProveedores } from '../server/proveedores.ts'
import { fetchPublic, safeUrl } from '../server/red.ts'
const url = process.argv[2]
const provs = leerProveedores()
const ia = elegirModelo(provs, process.env.TRAZO_VISION_MODEL || null)!
const r = await abrirPorDentro(url, {
  safe: safeUrl,
  robots: async (u) => { const r = await fetchPublic(u, () => new Error('demasiadas redirecciones'), { 'user-agent': 'Mozilla/5.0 (compatible; Trazo; referencia por dentro)' }); return r.ok ? (await r.text()).slice(0, 200_000) : null },
  clasificar: clasificadorIA((b) => completar(ia.prov, b, { timeoutMs: 120000 }), ia.model),
  paginas: Number(process.argv[3] ?? 7),
  onPaso: (t) => console.log('·', t),
})
console.log(r.lineas.join('\n')); console.log(JSON.stringify(r.hechos), r.ms, r.clave)
