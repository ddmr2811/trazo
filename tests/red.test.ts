import { expect, test } from 'vitest'
import { safeUrl } from '../server/red.ts'

// Direcciones IP literales: no hace falta DNS para comprobarlas.
test('safeUrl: la red interna no pasa, tampoco escrita como IPv6 (mapeada en hex o de enlace local entera)', async () => {
  for (const u of ['https://127.0.0.1/', 'https://127.9.9.9/', 'https://100.64.0.1/', 'https://100.111.145.60/', 'https://[::ffff:127.0.0.1]/', 'https://[::ffff:100.111.145.60]/', 'https://[::ffff:7f00:1]/', 'https://[fe80::1]/', 'https://[febf::1]/', 'https://[::1]/'])
    await expect(safeUrl(u), u).rejects.toThrow('host no permitido')
  for (const u of ['https://1.1.1.1/', 'https://100.128.0.1/', 'https://[2606:4700:4700::1111]/']) await expect(safeUrl(u), u).resolves.toBeInstanceOf(URL)
})

test('safeUrl: nunca pide rutas sensibles a una web ajena (BASE.md, apartado 5)', async () => {
  for (const p of ['/.env', '/.env.local', '/.git/config', '/admin', '/wp-admin/', '/wp-login.php', '/phpmyadmin/', '/backup/', '/.htaccess', '/web.bak', '/datos/volcado.sql', '/%2Eenv'])
    await expect(safeUrl(`https://1.1.1.1${p}`), p).rejects.toThrow('ruta no permitida')
  for (const p of ['/administracion-de-fincas/', '/casos/env-studio/', '/sql-para-todos/']) await expect(safeUrl(`https://1.1.1.1${p}`), p).resolves.toBeInstanceOf(URL)
})
