import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { argsCaja, imagenDeSesion, permiso } from '../server/antigravity.ts'
import { proveedorImagenes } from '../server/imagenes.ts'

const OPCIONES = [{ optionId: 'si', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }]

test('Antigravity: solo se aprueba el subagente de imágenes y leer; un comando o una escritura, no', () => {
  expect(permiso({ kind: 'other', rawInput: { TypeName: 'image-generator' } }, OPCIONES)).toBe('si')
  expect(permiso({ kind: 'read', rawInput: { Path: '/x.jpg' } }, OPCIONES)).toBe('si')
  expect(permiso({ kind: 'execute', rawInput: { CommandLine: 'cat ~/.trazo-antigravity/token' } }, OPCIONES)).toBe('no')
  expect(permiso({ kind: 'edit', rawInput: { Path: '/etc/hosts' } }, OPCIONES)).toBe('no')
  expect(permiso({ kind: 'other', rawInput: { TypeName: 'browser' } }, OPCIONES)).toBe('no')
})

test('La imagen de la sesión: la más reciente de su carpeta, y nada que no sea imagen', () => {
  const d = mkdtempSync(join(tmpdir(), 'agy-'))
  for (const [f, t] of [['vieja.jpg', 1000], ['nueva.png', 2000], ['notas.md', 3000], ['token', 4000]] as const) { writeFileSync(join(d, f), 'x'); utimesSync(join(d, f), t, t) }
  expect(imagenDeSesion(d)).toBe(join(d, 'nueva.png'))
  expect(imagenDeSesion(join(d, 'no-existe'))).toBeNull()
})

test('Cadena de proveedores: si Antigravity no arranca, la imagen sale del siguiente (formato OpenAI)', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex')
  const srv = createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }], usage: { cost_in_usd_ticks: 2e8 } })) })
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
  const port = (srv.address() as { port: number }).port
  try {
    const prov = proveedorImagenes({ TRAZO_IMG_PROVEEDOR: 'antigravity,openai', TRAZO_AGY_BIN: '/no/existe/antigravity', TRAZO_AGY_DIR: tmpdir(), TRAZO_IMG_URL: `http://127.0.0.1:${port}`, TRAZO_IMG_MODEL: 'modelo-x' })!
    const img = await prov.generar('una llave')
    expect([img.proveedor, img.modelo, img.costeUsd]).toEqual(['openai', 'modelo-x', 0.02])
    expect(img.buf.equals(png)).toBe(true)
  } finally { srv.close() }
})

describe.skipIf(!existsSync('/usr/bin/bwrap'))('Antigravity corre en una caja (bubblewrap)', () => {
  test('dentro solo se ve su carpeta de sesión y su carpeta de trabajo: ni otros archivos de casa ni las variables del servidor', () => {
    const casa = mkdtempSync(join(homedir(), '.trazo-test-'))
    try {
      const sesion = join(casa, 'sesion'), fuera = join(casa, 'otro')
      mkdirSync(sesion); mkdirSync(fuera)
      writeFileSync(join(sesion, 'img.jpg'), 'IMAGEN')
      writeFileSync(join(fuera, '.env'), 'CLAVE=CANARIO-SECRETO')
      const cwd = mkdtempSync(join(tmpdir(), 'trazo-agy-test-'))
      const dentro = (cmd: string) => spawnSync('/usr/bin/bwrap', [...argsCaja({ bin: '/usr/bin/true', dir: sesion, cwd }), '/bin/sh', '-c', cmd], { env: { ...process.env, CLIPROXY_API_KEY: 'CANARIO-ENV' }, encoding: 'utf8' })
      expect(dentro(`cat ${join(sesion, 'img.jpg')}`).stdout).toBe('IMAGEN')
      const env = dentro(`cat ${join(fuera, '.env')}; env`)
      expect(env.stdout + env.stderr).not.toMatch(/CANARIO/)
      expect(dentro(`ls -A ${homedir()}`).stdout.trim().split('\n')).toEqual([basename(casa)])
      rmSync(cwd, { recursive: true, force: true })
    } finally { rmSync(casa, { recursive: true, force: true }) }
  })
})
