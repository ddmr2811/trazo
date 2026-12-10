#!/usr/bin/env node
// CLI de Trazo sin interfaz. Uso: node bin/trazo.ts <orden> <archivo.trazo.json> [...]
//   nuevo <archivo> [nombre]                  crea un documento vacío
//   leer <archivo>                            resumen del documento (nodos, páginas, variables)
//   aplicar <archivo> <ops.jsonl | ->         aplica operaciones (JSON Lines; «-» = entrada estándar)
//   pedir <archivo> "<petición>"              Claude de Trazo diseña o cambia y se guarda
//   captura <archivo> <salida.png> [frame]    PNG de un frame a tamaño real
//   html <archivo> <salida.html> [frame]      exporta a HTML/CSS
//   react <archivo> <salida.zip> [frame]      exporta a React + Tailwind
//   instrucciones                             formato de las operaciones
import { readFileSync, writeFileSync } from 'node:fs'
import { apply, ask, capture, create, html, instructions, load, react, save, summary } from '../server/headless.ts'

const [cmd, file, a, b] = process.argv.slice(2)
const out = (s: string) => process.stdout.write(s.endsWith('\n') ? s : s + '\n')
try {
  if (cmd === 'instrucciones') out(instructions())
  else if (cmd === 'nuevo') { create(file, a); out(`Creado ${file}`) }
  else if (cmd === 'leer') out(summary(load(file)))
  else if (cmd === 'aplicar') {
    const r = await apply(load(file), readFileSync(a === '-' || !a ? 0 : a, 'utf8'))
    save(file, r.doc)
    out(r.results.join('\n'))
  } else if (cmd === 'pedir') {
    const r = await ask(load(file), a)
    if (r.error) out(`Error: ${r.error}`)
    save(file, r.doc)
    out(`${r.note}\n${r.results.length} operaciones`)
  } else if (cmd === 'captura') { writeFileSync(a, await capture(load(file), b)); out(`Captura en ${a}`) }
  else if (cmd === 'html') { writeFileSync(a, await html(load(file), b)); out(`HTML en ${a}`) }
  else if (cmd === 'react') { writeFileSync(a, await react(load(file), b)); out(`React + Tailwind en ${a}`) }
  else {
    out(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))
    process.exitCode = cmd ? 1 : 0
  }
} catch (e) {
  process.stderr.write(`trazo: ${(e as Error).message}\n`)
  process.exitCode = 1
}
