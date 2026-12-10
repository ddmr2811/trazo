#!/usr/bin/env node
// Servidor MCP de Trazo (stdio): para que Claude Code, T3 u otro agente diseñen sobre un .trazo.json.
// Alta en Claude Code: claude mcp add trazo -- node /ruta/a/trazo/bin/trazo-mcp.ts
// Las rutas de los archivos son relativas al directorio desde el que se arranca.
import { createInterface } from 'node:readline'
import { existsSync, writeFileSync } from 'node:fs'
import { apply, ask, capture, create, html, instructions, load, react, save, summary } from '../server/headless.ts'

const archivo = { type: 'string', description: 'Ruta del .trazo.json' }
const frame = { type: 'string', description: 'Id del frame (opcional: por defecto, el primero de la página activa)' }
const TOOLS = [
  { name: 'trazo_instrucciones', description: 'Formato de las operaciones de Trazo (create, update, move, delete, component, var, page…) y sus propiedades. Léelo antes de aplicar operaciones.', inputSchema: { type: 'object', properties: {} } },
  { name: 'trazo_nuevo', description: 'Crea un documento de Trazo vacío.', inputSchema: { type: 'object', properties: { archivo, nombre: { type: 'string' } }, required: ['archivo'] } },
  { name: 'trazo_leer', description: 'Resumen del documento: nodos de la página activa con sus ids y propiedades, páginas y variables.', inputSchema: { type: 'object', properties: { archivo }, required: ['archivo'] } },
  { name: 'trazo_aplicar', description: 'Aplica operaciones (una por línea, JSON Lines, o una lista) y guarda. Devuelve qué pasó con cada una.', inputSchema: { type: 'object', properties: { archivo, operaciones: { description: 'JSON Lines (texto) o lista de operaciones', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'object' } }] } }, required: ['archivo', 'operaciones'] } },
  { name: 'trazo_pedir', description: 'Pide un diseño o un cambio al Claude de Trazo (con su estilo, componentes, iconos y fotos) y guarda el resultado.', inputSchema: { type: 'object', properties: { archivo, peticion: { type: 'string' }, seleccion: { type: 'array', items: { type: 'string' } } }, required: ['archivo', 'peticion'] } },
  { name: 'trazo_captura', description: 'Captura PNG de un frame a tamaño real (para ver cómo queda).', inputSchema: { type: 'object', properties: { archivo, frame }, required: ['archivo'] } },
  { name: 'trazo_exportar', description: 'Exporta un frame a HTML/CSS o a React + Tailwind (.zip) en la ruta de salida.', inputSchema: { type: 'object', properties: { archivo, frame, formato: { type: 'string', enum: ['html', 'react'] }, salida: { type: 'string' } }, required: ['archivo', 'formato', 'salida'] } },
]

type Args = Record<string, unknown>
async function call(name: string, a: Args) {
  const f = String(a.archivo ?? '')
  const text = (t: string) => ({ content: [{ type: 'text', text: t }] })
  switch (name) {
    case 'trazo_instrucciones': return text(instructions())
    case 'trazo_nuevo': if (existsSync(f)) return text(`Ya existe ${f}`); create(f, a.nombre as string | undefined); return text(`Creado ${f}`)
    case 'trazo_leer': return text(summary(load(f)))
    case 'trazo_aplicar': { const r = await apply(load(f), a.operaciones as string | unknown[]); save(f, r.doc); return text(r.results.join('\n')) }
    case 'trazo_pedir': { const r = await ask(load(f), String(a.peticion), (a.seleccion as string[]) ?? []); save(f, r.doc); return text(`${r.error ? `Error: ${r.error}\n` : ''}${r.note}\n${r.results.length} operaciones aplicadas`) }
    case 'trazo_captura': { const png = await capture(load(f), a.frame as string | undefined); return { content: [{ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }] } }
    case 'trazo_exportar': {
      const doc = load(f)
      if (a.formato === 'react') writeFileSync(String(a.salida), await react(doc, a.frame as string | undefined))
      else writeFileSync(String(a.salida), await html(doc, a.frame as string | undefined))
      return text(`Exportado en ${a.salida}`)
    }
  }
  throw new Error(`No hay ninguna herramienta «${name}»`)
}

const send = (m: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
createInterface({ input: process.stdin }).on('line', async (line) => {
  let msg: { id?: number | string; method?: string; params?: Record<string, unknown> }
  try { msg = JSON.parse(line) } catch { return }
  const { id, method, params } = msg
  if (id === undefined) return // notificaciones (initialized, cancelled…)
  try {
    if (method === 'initialize') send({ id, result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'trazo', version: '2.0.0' } } })
    else if (method === 'ping') send({ id, result: {} })
    else if (method === 'tools/list') send({ id, result: { tools: TOOLS } })
    else if (method === 'tools/call') {
      try { send({ id, result: await call(String(params?.name), (params?.arguments as Args) ?? {}) }) }
      catch (e) { send({ id, result: { content: [{ type: 'text', text: (e as Error).message }], isError: true } }) }
    } else send({ id, error: { code: -32601, message: `Método desconocido: ${method}` } })
  } catch (e) {
    send({ id, error: { code: -32603, message: (e as Error).message } })
  }
})
