import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, expect, test } from 'vitest'

// La caché de imágenes de la referencia, en una carpeta temporal.
const tmp = mkdtempSync(join(tmpdir(), 'trazo-ref-'))
process.env.TRAZO_DATA = join(tmp, 'data')
process.env.TRAZO_REF_ROOT = join(tmp, 'webs')
const { inventory, referenceAllow, referenceIn, safeLocal, RefError } = await import('../server/ref-web.ts')

const root = join(tmp, 'webs')
const outside = join(tmp, 'fuera')
beforeAll(() => {
  mkdirSync(join(root, 'web', 'assets'), { recursive: true })
  mkdirSync(outside, { recursive: true })
  writeFileSync(join(root, 'web', 'index.html'), '<html></html>')
  writeFileSync(join(outside, 'secreto.html'), 'no')
  symlinkSync(join(outside, 'secreto.html'), join(root, 'web', 'enlace.html'))
})

test('Solo se leen referencias dentro de la carpeta permitida (realpath, sin rodeos)', () => {
  expect(safeLocal(join(root, 'web', 'index.html'), root)).toBe(join(root, 'web', 'index.html'))
  // Subir con .. o entrar por un enlace simbólico que apunta fuera: no.
  expect(() => safeLocal(join(root, 'web', '..', '..', 'fuera', 'secreto.html'), root)).toThrow(RefError)
  expect(() => safeLocal(join(root, 'web', 'enlace.html'), root)).toThrow(RefError)
  expect(() => safeLocal('web/index.html', root)).toThrow(RefError)
  expect(() => safeLocal(join(root, 'web'), root)).toThrow(RefError)
})

test('La referencia se reconoce en el encargo (ruta de la carpeta de webs o URL https)', () => {
  expect(referenceIn(`Mejora ${root}/a/b/v3.html con estilo Apple.`)).toBe(`${root}/a/b/v3.html`)
  expect(referenceIn('Mejora /otra/carpeta/v3.html')).toBeNull()
  expect(referenceIn('Rediseña https://ejemplo.es/inicio, por favor')).toBe('https://ejemplo.es/inicio')
  expect(referenceIn('Una clínica dental en Zaragoza')).toBeNull()
})

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const HTML = `<!doctype html><html><head><title>Mi web</title><style>
.pill{border-radius:980px}
[data-theme="dark"] .img-light{display:none}
</style></head><body>
<header><a href="#inicio">mi marca</a><button data-theme-toggle>Claro</button><a class="pill" href="#c">Empezar</a></header>
<main>
<section id="inicio"><img class="img-light" src="data:image/png;base64,${PNG}" alt="Portátil" width="1344" height="756">
<h1>Webs que trabajan solas.</h1><p class="sub">Desde 450&nbsp;€ con <strong>IVA</strong> incluido.</p></section>
<section id="casos"><h2>Lo principal.</h2><div class="carousel-track">
<article><p>836 correos clasificados</p></article><article><p>+3 M$ movidos</p></article><article><p>41 procesos</p></article></div>
<button aria-label="Tarjeta anterior"></button><button aria-label="Tarjeta siguiente"></button></section>
<section id="precios"><div class="cols">
<article class="plan"><div class="spec-item">7 días</div><div class="spec-item">1 página</div><div class="spec-item">30 días</div></article>
<article class="plan"><div class="spec-item">2 semanas</div><div class="spec-item">5 secciones</div><div class="spec-item">30 días</div></article></div>
<div role="group"><button aria-pressed="false">450 €</button><button aria-pressed="true">850 €</button></div>
<div style="width:70%"></div></section>
<section id="sobre"><blockquote>«Todo lo aprendí probando.»</blockquote><span>01</span><h3>Hablamos</h3><span>02</span><h3>Publicamos</h3></section>
<section id="contacto"><form><div class="pair"><div><label for="n">Tu nombre</label><input id="n" required placeholder="Cómo te llamas"></div>
<div><label for="e">Correo</label><input id="e" type="email"></div></div>
<select id="s" aria-label="Ayuda"><option>Elige</option><option>Otra cosa</option></select>
<div class="trap" aria-hidden="true"><input name="website"></div><script>alert(1)</script></form></section>
<div hidden><p>Oculto</p></div>
</main><footer><p>1. Datos de ejemplo.</p><p>2. Cifras comprobadas.</p></footer></body></html>`

test('Inventario: secciones en orden, textos tal cual, componentes e imágenes propias', () => {
  const inv = inventory(HTML, 'x.html', null)
  expect(inv.sections.map((s) => s.id)).toEqual(['header-1', 'inicio', 'casos', 'precios', 'sobre', 'contacto', 'footer-7'])
  const by = Object.fromEntries(inv.sections.map((s) => [s.id, s]))
  // El texto de un párrafo va entero, con lo que tenga dentro (y las entidades, decodificadas).
  expect(by.inicio.lines).toContain('texto: [sub] Desde 450 € con IVA incluido.') // el &nbsp; sale como espacio
  expect(by.inicio.lines.some((l) => l.startsWith('imagen: ref:') && l.includes('solo en claro') && l.includes('«Portátil»'))).toBe(true)
  expect(by.inicio.components).toContain('portada con imagen')
  expect(by.casos.components[0]).toBe('carrusel de 3 tarjetas con botones anterior y siguiente')
  expect(by.precios.components).toContain('matriz comparativa: 2 columnas × 3 filas')
  expect(by.precios.components).toContain('pestañas: 450 € | 850 € (activa: 850 €)')
  expect(by.precios.components).toContain('barras de reparto')
  expect(by.sobre.components).toEqual(expect.arrayContaining(['cita', 'pasos numerados: 01, 02']))
  expect(by.contacto.components).toContain('formulario de 3 campos, en 2 columnas (1 filas de dos)')
  expect(by.contacto.lines).toContain('campo text obligatorio: «Tu nombre» (ejemplo «Cómo te llamas»)')
  expect(by.contacto.lines.some((l) => l.includes('opciones: Elige | Otra cosa'))).toBe(true)
  expect(by['header-1'].components).toEqual(expect.arrayContaining(['botón de tema claro/oscuro', 'píldoras (botones o etiquetas con los extremos redondos)']))
  expect(by['footer-7'].components).toContain('notas y avisos legales')
  // Lo oculto, el campo trampa y los scripts no entran.
  const all = inv.sections.flatMap((s) => s.lines).join('\n')
  expect(all).not.toMatch(/Oculto|alert|website/)
  expect(inv.assets).toHaveLength(1)
  expect(inv.assets[0]).toMatchObject({ mime: 'image/png', w: 1344, h: 756, mode: 'light', used: true })
})

test('Lo que ya trae la referencia (sus textos y cifras) no cuenta como inventado', () => {
  const allow = referenceAllow(inventory(HTML, 'x.html', null))
  expect(allow.has('Lo principal.')).toBe(true)
  expect(allow.has('"Todo lo aprendí probando."')).toBe(true) // con comillas rectas también
  expect(allow.has('Más elegido')).toBe(false)
  expect(allow.numbers.has('836')).toBe(true)
  expect(allow.pills).toBe(true)
})
