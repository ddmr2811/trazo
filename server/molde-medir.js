// Se ejecuta DENTRO de la página (Chromium): mide la lista de trabajos de una web ya pintada para las comprobaciones de
// server/molde.ts. JavaScript plano a propósito: se pasa como texto a page.evaluate, sin transformar.
// Devuelve una promesa con la medida (espera a que carguen las imágenes).
(async () => {
  const W = innerWidth
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height } }
  const vis = (e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1 }
  const rgba = (c) => { const m = (c || '').match(/[\d.]+/g); return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2]), m[3] === undefined ? 1 : Number(m[3])] : null }
  const fondoDe = (e) => { for (let a = e; a; a = a.parentElement) { const c = rgba(getComputedStyle(a).backgroundColor); if (c && c[3] >= 0.5) return c } return [255, 255, 255, 1] }
  const urlDe = (e) => { const m = getComputedStyle(e).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/); return m ? m[1] : null }

  // Todas las imágenes, cargadas (las perezosas también).
  for (const i of document.images) { i.loading = 'eager'; i.decoding = 'sync' }
  const H = document.documentElement.scrollHeight
  for (let y = 0; y < H; y += 900) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)) }
  scrollTo(0, 0)
  await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000) }))))

  // Píxeles de una imagen entera reducida (384 px de lado como mucho): rectas largas (las de una interfaz), luz y color.
  const pixeles = async (src, el) => {
    let img = el && el.tagName === 'IMG' ? el : null
    if (!img) { img = new Image(); img.src = src; await new Promise((r) => { img.onload = img.onerror = r; setTimeout(r, 4000) }) }
    if (!img.naturalWidth) return null
    const k = Math.min(1, 384 / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(8, Math.round(img.naturalWidth * k)), h = Math.max(8, Math.round(img.naturalHeight * k))
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(img, 0, 0, w, h)
    let d
    try { d = g.getImageData(0, 0, w, h).data } catch { return null }
    const L = new Float32Array(w * h); let croma = 0
    for (let i = 0; i < w * h; i++) {
      const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]
      L[i] = 0.2126 * r + 0.7152 * gg + 0.0722 * b
      croma += (Math.max(r, gg, b) - Math.min(r, gg, b)) / 255
    }
    // Una recta: una fila (o columna) donde al menos el 40 % cambia respecto a la siguiente (barras, cajas y bandas de
    // una interfaz; en una foto de un objeto casi nunca van alineadas con los píxeles).
    let rectas = 0
    for (let y = 0; y < h - 1; y++) { let n = 0; for (let x = 0; x < w; x++) if (Math.abs(L[y * w + x] - L[(y + 1) * w + x]) > 8) n++; if (n >= w * 0.4) rectas++ }
    for (let x = 0; x < w - 1; x++) { let n = 0; for (let y = 0; y < h; y++) if (Math.abs(L[y * w + x] - L[y * w + x + 1]) > 8) n++; if (n >= h * 0.4) rectas++ }
    // Planitud: vecinos con la misma luz (los fondos lisos de una interfaz; una foto, aun tratada, tiene grano o trama).
    let plano = 0
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; if (Math.abs(L[i] - L[i + 1]) + Math.abs(L[i] - L[i + w]) <= 1) plano++ }
    const orden = Array.from(L).sort((a, z) => a - z)
    return { plano: plano / ((w - 1) * (h - 1)), rectas: rectas / (w + h), luz: orden[orden.length >> 1] / 255, croma: croma / (w * h) }
  }

  // ── La lista de trabajos: elementos que se repiten (3 o más), con texto y tamaño de caja ──
  const fuera = (e) => !!e.closest('header, nav, footer, [role="dialog"], [hidden]')
  const todos = [...document.body.querySelectorAll('*')].filter((e) => vis(e) && !fuera(e) && !['A', 'BUTTON', 'IMG', 'svg', 'P', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'DT', 'DD', 'B', 'STRONG', 'LI'].includes(e.tagName))
  // Lo que cuelga directamente de la página (body, main o el frame raíz de una web exportada) son sus secciones, no
  // trabajos: los trabajos están dentro de una sección.
  const hondo = (e) => { let n = 0; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (!a.matches('.v-desk, .v-mob')) n++; return n }
  const medidos = todos.map((e) => ({ e, b: box(e) })).filter(({ e, b }) => hondo(e) >= 2 && b.w >= 200 && b.h >= 100 && b.w <= W * 1.01 && (e.textContent || '').trim().length >= 3)
  const visuales = (e, b) => [...e.querySelectorAll('img, picture, video, canvas, svg, div, figure, span')].filter((m) => {
    if (!vis(m) || (m.parentElement && m.parentElement.closest('svg'))) return false
    const q = box(m)
    if (q.w * q.h < b.w * b.h * 0.25) return false
    if (['IMG', 'PICTURE', 'VIDEO', 'CANVAS', 'svg'].includes(m.tagName) || urlDe(m)) return true
    // Un marcador liso: una caja pintada con un color propio y casi sin texto suyo.
    const c = rgba(getComputedStyle(m).backgroundColor), p = m.parentElement ? fondoDe(m.parentElement) : [255, 255, 255, 1]
    const propio = [...m.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent.trim()).join('')
    return !!c && c[3] >= 0.9 && Math.abs(c[0] - p[0]) + Math.abs(c[1] - p[1]) + Math.abs(c[2] - p[2]) > 12 && propio.length < 40 && (m.textContent || '').trim().length < 120
  })
  const clave = (e, b) => {
    const c0 = (e.getAttribute('class') || '').split(/\s+/).filter((c) => c && !/^n-/.test(c))[0]
    if (c0) return `${e.tagName}.${c0}`
    return `${e.tagName}|${Math.round(b.w / 12)}|${visuales(e, b).length > 0}|${!!e.querySelector('a, button')}`
  }
  const grupos = new Map()
  for (const m of medidos) { const k = clave(m.e, m.b); grupos.set(k, [...(grupos.get(k) || []), m]) }
  let lista = []
  for (const [k, g] of grupos) {
    // Por clase, los de fuera (un trabajo puede llevar dentro piezas con otra clase); por medidas (una web exportada, sin
    // clases propias), los de dentro: la lista tiene el mismo ancho que sus trabajos y los contiene.
    const ext = k.includes('|') ? g.filter((m) => !g.some((o) => o !== m && m.e.contains(o.e))) : g.filter((m) => !g.some((o) => o !== m && o.e.contains(m.e)))
    if (ext.length < 3) continue
    if (!ext.every((m) => m.e.querySelector('h1, h2, h3, h4, a, button, [data-name]'))) continue
    // La lista de trabajos: la de más elementos con imagen; a igualdad, la de más elementos y luego la de más área.
    const nota = (g) => [g.filter((m) => visuales(m.e, m.b).length).length, g.length, g.reduce((s, m) => s + m.b.w * m.b.h, 0)]
    const [a1, a2, a3] = nota(ext), [b1, b2, b3] = lista.length ? nota(lista) : [-1, -1, -1]
    if (a1 > b1 || (a1 === b1 && (a2 > b2 || (a2 === b2 && a3 > b3)))) lista = ext
  }

  const items = []
  for (const { e, b } of lista) {
    // Si una caja pintada lleva dentro la imagen, cuenta la imagen.
    const vs0 = visuales(e, b), media = (v) => ['IMG', 'PICTURE', 'VIDEO', 'CANVAS', 'svg'].includes(v.tagName) || !!urlDe(v)
    const vs = vs0.filter((v) => media(v) || !vs0.some((o) => o !== v && media(o) && v.contains(o)))
    const imgs = []
    for (const v of vs) {
      const src = v.tagName === 'IMG' ? v.currentSrc || v.src : urlDe(v)
      const px = src ? await pixeles(src, v.tagName === 'IMG' ? v : null) : null
      const alt = v.tagName === 'IMG' ? v.alt : v.getAttribute('aria-label') || v.getAttribute('data-name') || ''
      imgs.push({ ...box(v), alt, src: (src || '').startsWith('data:') ? '' : (src || '').slice(-120), media: !!src || ['PICTURE', 'VIDEO', 'CANVAS', 'svg'].includes(v.tagName), px })
    }
    // Cobertura horizontal: imágenes, cajas pintadas y renglones de texto (rectángulos reales del texto).
    const tramos = vs.map((v) => { const q = box(v); return [q.x, q.x + q.w] })
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.textContent.trim() || !vis(t.parentElement)) continue
      const r = document.createRange(); r.selectNodeContents(t)
      for (const q of r.getClientRects()) if (q.width > 1) tramos.push([q.left + scrollX, q.right + scrollX])
    }
    for (const x of e.querySelectorAll('a, button')) { if (!vis(x)) continue; const s = getComputedStyle(x); if ((rgba(s.backgroundColor) || [0, 0, 0, 0])[3] > 0.5 || parseFloat(s.borderTopWidth) > 0) { const q = box(x); tramos.push([q.x, q.x + q.w]) } }
    tramos.sort((a, z) => a[0] - z[0])
    let cubierto = 0, fin = b.x
    for (const [a, z] of tramos) { const a2 = Math.max(a, fin, b.x), z2 = Math.min(z, b.x + b.w); if (z2 > a2) { cubierto += z2 - a2; fin = z2 } }
    // Una cifra grande: un texto con dígitos de 32 px o más.
    const cifra = [...e.querySelectorAll('*')].some((x) => vis(x) && parseFloat(getComputedStyle(x).fontSize) >= 32 && /\d/.test([...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')))
    items.push({ ...b, imgs, cubierto: cubierto / b.w, cifra })
  }

  // ── Acentos: colores vivos en textos, fondos y bordes (no en imágenes) ──
  const acentos = []
  for (const e of document.body.querySelectorAll('*')) {
    if (!vis(e) || (e.parentElement && e.parentElement.closest('svg')) || ['IMG', 'VIDEO', 'CANVAS'].includes(e.tagName)) continue
    const s = getComputedStyle(e), b = e.getBoundingClientRect()
    const usos = []
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) usos.push(s.color)
    if (b.width * b.height >= 300) usos.push(s.backgroundColor)
    if (parseFloat(s.borderTopWidth) >= 1) usos.push(s.borderTopColor)
    for (const u of usos) {
      const c = rgba(u)
      if (!c || c[3] < 0.5) continue
      const [r, g, bb] = c, mx = Math.max(r, g, bb), mn = Math.min(r, g, bb)
      if (mx - mn < 60) continue
      const d = mx - mn
      let h = mx === r ? ((g - bb) / d) % 6 : mx === g ? (bb - r) / d + 2 : (r - g) / d + 4
      acentos.push(Math.round((h * 60 + 360) % 360))
    }
  }

  // ── Tarjetas dentro de tarjetas: una caja con aspecto de tarjeta dentro de otra ──
  const tarjeta = (e) => {
    if (!vis(e) || ['A', 'BUTTON', 'INPUT', 'LABEL', 'IMG', 'FIGURE', 'PICTURE'].includes(e.tagName)) return false
    const s = getComputedStyle(e), b = e.getBoundingClientRect()
    if (b.width < 160 || b.height < 100 || parseFloat(s.borderTopLeftRadius) < 4) return false
    const c = rgba(s.backgroundColor), p = e.parentElement ? fondoDe(e.parentElement) : [255, 255, 255, 1]
    const pinta = (c && c[3] >= 0.5 && Math.abs(c[0] - p[0]) + Math.abs(c[1] - p[1]) + Math.abs(c[2] - p[2]) > 8) || parseFloat(s.borderTopWidth) >= 1 || s.boxShadow !== 'none'
    // Una imagen con su marco no es una tarjeta: tiene que llevar texto suyo.
    return pinta && (e.textContent || '').trim().length >= 20
  }
  let anidadas = 0
  for (const e of document.body.querySelectorAll('*')) {
    if (fuera(e) || !tarjeta(e)) continue
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (tarjeta(a)) { anidadas++; break }
  }

  return { ancho: W, items, acentos, anidadas }
})()
