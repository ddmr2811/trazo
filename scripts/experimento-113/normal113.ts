import { writeFileSync } from 'node:fs'
import { ask } from '../../server/headless.ts'
import { emptyDoc } from '../../src/doc.ts'
import { ENCARGOS } from './encargos113.ts'
await Promise.all(ENCARGOS.map(async (e) => {
  const t0 = Date.now()
  const r = await ask({ ...emptyDoc(), name: e.nombre }, e.prompt, [], true)
  writeFileSync(`tmp/e113/normal-${e.id}.json`, JSON.stringify(r.doc))
  console.log(e.id, 'normal', Math.round((Date.now() - t0) / 1000), 's', r.error ?? 'ok')
}))
