// Guardar, abrir y exportar.
import { toPng } from 'html-to-image'
import { docSchema } from '../shared/ops.ts'
import { getState, restore, setState } from './store.ts'
import { normalizeDoc, topFrame, type Doc, type TNode } from './doc.ts'
import { bakeTreated } from './treat.ts'
import { GF_WGHT, pageToggle, paintsIn } from './paint.ts'
import { controlCss, glassRules } from './glass.ts'
import { MOTION_CSS, MOTION_JS, motionMarks, splitWords } from '../shared/motion.ts'
import { sinTilde } from '../shared/nombre.ts'
import { FONT_CSS, LOCAL_FONTS, dotsCss, fontFace, nodeTransform, paintCss, shadowCss } from './canvas/NodeView.tsx'

/** Flecha ↗ de los enlaces de fuera, como máscara (toma el color del texto). */
const ARROW = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M5 3h8v8h-2V6.4l-6.3 6.3-1.4-1.4L9.6 5H5z"/></svg>')}")`

function download(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'trazo'

export function saveDoc() {
  const d = getState().doc
  download(`${safeName(d.name)}.trazo.json`, new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }))
}

export function openDoc() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,.trazo,application/json'
  input.onchange = async () => {
    const f = input.files?.[0]
    if (!f) return
    try {
      const r = docSchema.safeParse(JSON.parse(await f.text()))
      if (!r.success) throw new Error(r.error.issues[0]?.message)
      const doc = normalizeDoc(r.data as Doc)
      restore((st) => ({ doc, past: [...st.past, st.doc], future: [], selection: [] }))
      setState({ selection: [] })
      window.dispatchEvent(new Event('trazo:fit'))
    } catch (e) {
      alert(`No se pudo abrir: ${(e as Error).message}`)
    }
  }
  input.click()
}

/** Frame que se exporta: el de la selección o, si no hay, el primero. */
export function exportTarget(): string | null {
  const s = getState()
  for (const id of s.selection) {
    const f = topFrame(s.doc, id)
    if (f) return f
  }
  return s.doc.root.find((id) => s.doc.nodes[id].type === 'frame') ?? null
}

export async function exportPng() {
  const id = exportTarget()
  if (!id) return alert('No hay ningún frame que exportar')
  const s = getState()
  const n = s.doc.nodes[id]
  const el = document.querySelector<HTMLElement>(`.world [data-node="${CSS.escape(id)}"]`)
  if (!el) return
  const url = await toPng(el, { pixelRatio: 2, width: n.w, height: n.h, style: { left: '0', top: '0', margin: '0' }, cacheBust: false })
  const blob = await (await fetch(url)).blob()
  download(`${safeName(n.name)}.png`, blob)
}

/** HTML/CSS estático con posiciones absolutas: fiel al lienzo, para arrancar la maqueta real. */
/** «Créditos de fotos»: origen, autor, licencia y enlace de cada foto (comentario, no se ve en la página). */
function creditsHtml(nodes: TNode[]) {
  const seen = new Set<string>()
  const lines = nodes.flatMap((n) => {
    const c = n.credit
    if (!c || seen.has(c.link)) return []
    seen.add(c.link)
    return [`  ${c.author} · ${c.source} · ${c.license} · ${c.link}`.replace(/--/g, '-')]
  })
  return lines.length ? `<!--\nCréditos de fotos\n${lines.join('\n')}\n-->\n` : ''
}

/** Marca en el índice el capítulo que se está viendo. */
const NAV_SCRIPT = `<script>
const links = [...document.querySelectorAll('a[href^="#"]')].filter((a) => !a.closest('[data-m-btn]'))
const io = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) for (const a of links) a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + e.target.id)
}, { rootMargin: '-80px 0px -70% 0px' })
for (const a of links) { const t = document.getElementById(a.getAttribute('href').slice(1)); if (t) io.observe(t) }
</script>
`

/** Las fuentes propias van en el HTML: incrustadas (`embedded`, data: URL) o enlazadas a este servidor. */
export function frameToHtml(doc: Doc, id: string, embedded: Record<string, string> = {}): string {
  // Todo lo que sale en la web pasa por aquí: el nombre de Dani, sin tilde (regla fija), aunque el documento lo traiga.
  const esc = (s: string) => sinTilde(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  const cls = (n: TNode) => `n-${n.id}`
  const css: string[] = []
  // Destinos de los enlaces del índice y alto de lo que se queda pegado arriba (para que el capítulo no quede debajo).
  // Versión móvil: otro frame de la página con web.mobile; la web exportada enseña uno u otro según el ancho.
  const mob = doc.root.map((r) => doc.nodes[r]).find((x) => x && x.id !== id && x.type === 'frame' && x.web?.mobile && !doc.nodes[id]?.web?.mobile)?.id
  const inFrame = (x: TNode | undefined): boolean => !!x && (x.id === id || x.id === mob || inFrame(x.parent ? doc.nodes[x.parent] : undefined))
  const nodesIn = Object.values(doc.nodes).filter((x) => inFrame(x))
  const targets = new Set(nodesIn.flatMap((x) => (x.web?.link?.startsWith('#') ? [x.web.link.slice(1)] : [])))
  const stickyH = Math.max(0, ...nodesIn.filter((x) => x.web?.sticky).map((x) => x.h))
  // Movimiento (shared/motion.ts): marcas de la entrada, los muelles y los gestos de la marca.
  const marks = motionMarks(doc, id)
  if (mob) for (const [k, v] of motionMarks(doc, mob)) marks.set(k, v)
  // Pestañas: la activa de cada grupo (la marcada con on, o la primera) y cómo se ve una activa y una que no lo es.
  const tabs = nodesIn.filter((x) => x.web?.tab)
  const onTab = (g: string) => tabs.find((t) => t.web!.tab!.group === g && t.web!.tab!.on)?.web!.tab!.i ?? 0
  // Tema claro y oscuro: los colores atados a variables son var(--v-…) con un valor por modo, los rellenos de cada
  // modo van en [data-theme="…"] y un frame con web.theme es el botón que los alterna (y recuerda la elección).
  const modes = doc.modes ?? ['light', 'dark']
  // Con botón de tema, el themeMode de la página es el tema de inicio (no se fija en el frame: el botón no podría cambiarlo).
  const startMode = doc.nodes[id]?.themeMode && pageToggle(doc, doc.nodes[id]) ? doc.nodes[id].themeMode : undefined
  const def = startMode ?? doc.mode ?? modes[0]
  const colorVars = new Map((doc.variables ?? []).filter((v) => v.type === 'color').map((v) => [v.id, v]))
  const col = (n: TNode, k: 'fill' | 'stroke') => { const v = n.bind?.[k]; return v && colorVars.has(v) ? `var(--v-${v})` : n[k] }
  const toggles = nodesIn.some((x) => x.web?.theme)
  const themeCss: string[] = []
  if (colorVars.size) {
    const val = (v: { values: Record<string, unknown> }, m: string) => String(v.values[m] ?? v.values[def] ?? Object.values(v.values)[0])
    themeCss.push(`:root,[data-theme="${def}"]{color-scheme:${def === 'dark' ? 'dark' : 'light'};${[...colorVars.values()].map((v) => `--v-${v.id}:${val(v, def)}`).join(';')}}`)
    for (const m of modes.filter((x) => x !== def)) themeCss.push(`[data-theme="${m}"]{color-scheme:${m === 'dark' ? 'dark' : 'light'};${[...colorVars.values()].map((v) => `--v-${v.id}:${val(v, m)}`).join(';')}}`)
  }
  /** Reglas de un nodo que cambian con el modo (sus capas de fondo): una por modo distinto del de por defecto. */
  const perMode = (n: TNode, rule: (m: string) => string) => { for (const m of modes) if (m !== def && n.fills?.some((p) => p.mode)) themeCss.push(`[data-theme="${m}"] .${cls(n)}{${rule(m)}}`) }
  const mattr = (nid: string) => Object.entries(marks.get(nid) ?? {}).map(([k, v]) => (k.startsWith('--') ? `style="${k}:${v}"` : v ? `${k}="${esc(v)}"` : k)).map((a) => ' ' + a).join('')
  const words = (n: TNode) => (n.web?.motion === 'encender' ? splitWords(n.text).map((w) => (/^\s+$/.test(w) || !w ? esc(w) : `<span data-w>${esc(w)}</span>`)).join('') : esc(n.text))
  const kids = (n: TNode) => n.children.map((c) => doc.nodes[c]).filter((x): x is TNode => !!x && !x.hidden)
  /** El campo de un nodo: el suyo o, en una instancia, el de su componente principal. */
  const inputOf = (n: TNode) => n.web?.input ?? (n.instanceOf ? doc.nodes[n.instanceOf]?.web?.input : undefined)
  /** El check de una opción: un círculo o cuadradito de 16–32 px en una esquina de la tarjeta. */
  /** El check de una opción (círculo o cuadradito de 14–32 px cerca de la esquina de arriba a la izquierda). */
  const checkOf = (n: TNode): TNode | undefined => (inputOf(n)?.type === 'radio' || inputOf(n)?.type === 'checkbox')
    ? kids(n).find((k) => (k.type === 'ellipse' || k.type === 'frame' || k.type === 'rect') && k.w >= 14 && k.w <= 32 && Math.abs(k.w - k.h) < 2 && k.x <= 28 && k.y <= 28)
    : undefined
  // La muesca (un rombo de lado 2·c alrededor del check) tiene que caber en la tarjeta: si no, tarjeta normal.
  const cornerCheck = (n: TNode): TNode | undefined => { const c = checkOf(n); return c && n.h >= 2 * Math.max(c.x + c.w / 2, c.y + c.h / 2) + 4 ? c : undefined }
  /** La etiqueta de un campo: el texto hermano más cercano (a su izquierda o encima). */
  const labelOf = (n: TNode): string => {
    const sib = n.parent ? kids(doc.nodes[n.parent]).filter((c) => c.type === 'text' && c.id !== n.id) : []
    const near = sib.map((t) => ({ t, d: Math.abs(t.y + t.h / 2 - (n.y + n.h / 2)) + Math.max(0, n.x - (t.x + t.w)) * 0.2 + (t.y > n.y + n.h ? 999 : 0) })).sort((a, b) => a.d - b.d)[0]
    return near?.t.text.replace(/\s*\*$/, '') ?? n.name
  }
  const fieldOf = (n: TNode): { html: string; css: string[]; placeholder?: TNode } | null => {
    const f = inputOf(n)
    if (!f || (n.type !== 'frame' && n.type !== 'rect' && n.type !== 'ellipse')) return null
    const c = cls(n)
    const txt = kids(n).find((k) => k.type === 'text')
    const req = f.required ? ' required' : ''
    if (f.type === 'radio' || f.type === 'checkbox' || f.type === 'submit') {
      const name = txt?.text ?? n.name
      const ctl = f.type === 'submit'
        ? `<button class="hit" type="submit" aria-label="${esc(name)}"></button>`
        : `<input class="hit" type="${f.type}" name="${esc(f.name ?? 'opcion')}" value="${esc(name)}"${req} aria-label="${esc(name)}">`
      const chk = checkOf(n)
      // Marcada y con el foco: en el color de su propio texto (se lee sobre la tarjeta), nunca un azul más.
      // Con tema claro y oscuro, la tinta es la variable del texto (si no, se quedaría con el color del modo del lienzo).
      const ink = txt?.fill && /^#[0-9a-f]{6}/i.test(txt.fill) ? (col(txt, 'fill') !== txt.fill ? col(txt, 'fill') : txt.fill.slice(0, 7)) : '#F2F3F5'
      const out = [`.${c}:has(.hit:checked){outline:2px solid ${ink};outline-offset:-2px}`, `.${c}:has(.hit:focus-visible){outline:2px solid ${ink};outline-offset:3px}`]
      if (chk) out.push(`.${cls(chk)}{transition:background .16s${f.type === 'radio' ? ';border-radius:50%' : ''}}`, `.${c}:has(.hit:checked) .${cls(chk)}{background:${ink} !important}`)
      if (chk && cornerCheck(n)) {
        // EST-002: el borde rodea el check. c = centro del check; r = mitad del check + un hueco de 4 px.
        const cc = Math.round(Math.max(chk.x + chk.w / 2, chk.y + chk.h / 2)), r = Math.round(chk.w / 2 + 4)
        out.push(
          // El check queda fuera de la forma: la tarjeta no recorta (si no, lo taparía).
          `@supports (border-shape: circle(50%)){.${c}{border-radius:0;overflow:visible;border-shape:polygon(round ${r}px, 0 ${cc}px, ${cc}px ${cc * 2}px, ${cc * 2}px ${cc}px, ${cc}px 0, 100% 0, 100% 100%, 0 100%)}}`)
      }
      // Una casilla suelta (sin tarjeta): marcada, se rellena con el color de la tinta.
      if (f.type === 'checkbox' && n.w <= 32) out.push(`.${c}:has(.hit:checked){background:${n.stroke && /^#[0-9a-f]{6}/i.test(n.stroke) ? (col(n, 'stroke') !== n.stroke ? col(n, 'stroke') : n.stroke.slice(0, 7)) : ink}}`)
      return { html: ctl, css: out }
    }
    // Texto, email, teléfono o área: el control llena la caja con la letra y el sitio del texto de ejemplo.
    const ph = txt
    const style = ph ? `font-family:${FONT_CSS[ph.fontFamily]};font-size:${ph.fontSize}px;font-weight:${ph.fontWeight};color:${ph.bind?.fill && colorVars.has(ph.bind.fill) ? col(ph, 'fill') : ph.fill === '#A6AAB5' || ph.opacity < 1 ? '#F2F3F5' : ph.fill};padding:${f.type === 'textarea' ? `${ph.y}px ${Math.max(8, n.w - ph.x - ph.w)}px 0 ${ph.x}px` : `0 ${Math.max(8, n.w - ph.x - ph.w)}px 0 ${ph.x}px`}` : 'padding:0 12px'
    const attrs = `class="fld" name="${esc(f.name ?? 'campo')}"${req}${f.autocomplete ? ` autocomplete="${esc(f.autocomplete)}"` : ''} aria-label="${esc(labelOf(n))}"${ph ? ` placeholder="${esc(ph.text)}"` : ''}`
    // Desplegable: sus opciones (la primera, la de «elige», sin valor); se ve como el texto de ejemplo dibujado.
    const opts = f.options?.length ? f.options : ph ? [ph.text] : ['Elige una opción']
    const ctl = f.type === 'textarea' ? `<textarea ${attrs}></textarea>`
      : f.type === 'select' ? `<select ${attrs.replace(/ placeholder="[^"]*"/, '')}>${opts.map((o, i) => `<option value="${i ? esc(o) : ''}">${esc(o)}</option>`).join('')}</select>`
      : `<input type="${f.type}" ${attrs}>`
    return { html: ctl, placeholder: ph, css: [`.${c} .fld{${style}}`, `.${c} .fld::placeholder{color:${ph ? col(ph, 'fill') : '#A6AAB5'};opacity:1}`, `.${c}:has(.fld:focus-visible){outline:2px solid currentColor;outline-offset:2px}`] }
  }
  const html = (nid: string, top: boolean, depth: number): string => {
    const n = doc.nodes[nid]
    if (!n || n.hidden) return ''
    // Pegajoso: en el flujo (con margen hasta su sitio) para que position: sticky funcione dentro de su padre.
    const sticky = !top && n.web?.sticky
    const rules: string[] = [
      `position:${top ? 'relative' : sticky ? 'sticky' : 'absolute'}`,
      ...(top ? [] : sticky ? ['top:0', 'z-index:10', `margin-left:${n.x}px`, `margin-top:${n.y}px`] : [`left:${n.x}px`, `top:${n.y}px`]),
      `width:${n.w}px`, `height:${n.h}px`,
    ]
    if (n.type === 'frame') rules.push('display:flow-root')
    if (targets.has(n.id)) rules.push(`scroll-margin-top:${stickyH}px`)
    if (n.pattern === 'dots') rules.push(`background:${dotsCss(n.fill, n.h)}`)
    else if (n.type !== 'text' && n.type !== 'path' && (n.fill !== 'transparent' || n.fills?.length)) {
      rules.push(`background:${paintCss(n, def, col(n, 'fill'))}`)
      perMode(n, (m) => `background:${paintCss(n, m, col(n, 'fill'))}`)
    }
    // Lo que solo se ve en un modo (la palabra «Claro» del botón de tema, que se lee en oscuro).
    if (n.web?.mode) themeCss.push(`:root:not([data-theme="${n.web.mode}"]) .${cls(n)}{display:none}`)
    const tf = nodeTransform(n)
    if (tf) rules.push(`transform:${tf}`)
    if (n.type === 'ellipse') rules.push('border-radius:50%')
    else if (n.radius) rules.push(`border-radius:${n.radius}px`)
    // Borde por dentro sin mover a los hijos: outline hacia dentro (no un box-shadow, que se confunde con un halo).
    // Una opción con su check en la esquina lleva borde de verdad (border-shape lo rodea, EST-002); lo demás, outline.
    if (n.strokeWidth && n.type !== 'path') rules.push(...(cornerCheck(n) ? [`border:${n.strokeWidth}px solid ${col(n, 'stroke')}`] : [`outline:${n.strokeWidth}px solid ${col(n, 'stroke')}`, `outline-offset:-${n.strokeWidth}px`]))
    if (n.shadow) rules.push(`box-shadow:${shadowCss(n)}`)
    if (n.opacity !== 1) rules.push(`opacity:${n.opacity}`)
    // overflow: clip (no hidden) para no romper el índice pegajoso, que necesita que ningún padre haga de caja de scroll.
    // Etiqueta de estado (EST-008): fondo, borde y texto salen de un solo color con color-mix (se lee en cualquier fondo).
    if (n.web?.status) rules.push(`background:color-mix(in oklab, ${n.web.status} 18%, transparent)`, `outline:1px solid color-mix(in oklab, ${n.web.status} 32%, transparent)`, 'outline-offset:-1px')
    // Estilo Glass: en el HTML, el cristal como CSS (el del kit, con WebGL2, va en la exportación a React).
    const gl = n.type === 'frame' ? glassRules(n) : null
    if (gl) rules.push(...Object.entries(gl).map(([k, v]) => `${k}:${v}`))
    if (n.web?.scrollX) rules.push('overflow-x:auto', 'overflow-y:hidden', 'scrollbar-width:thin')
    else if (n.type === 'frame' && n.clip) rules.push('overflow:clip')
    else if (n.type === 'image') rules.push('overflow:hidden')
    if (n.type === 'text') {
      const st = n.parent ? doc.nodes[n.parent]?.web?.status : undefined
      rules.push(st ? `color:color-mix(in oklab, ${st} 56%, ${col(n, 'fill')})` : `color:${col(n, 'fill')}`, `font-family:${FONT_CSS[n.fontFamily]}`, `font-size:${n.fontSize}px`, `font-weight:${n.fontWeight}`,
        `line-height:${n.lineHeight}`, `text-align:${n.align}`, 'white-space:pre-wrap', 'margin:0')
      if (n.letterSpacing) rules.push(`letter-spacing:${n.letterSpacing}px`)
      // Titular con degradado: el relleno recortado a las letras (en los modos que lo tengan).
      const clip = (m: string) => paintsIn(n.fills, m).length ? `background:${paintCss(n, m, col(n, 'fill'))};-webkit-background-clip:text;background-clip:text;color:transparent` : `background:none;color:${col(n, 'fill')}`
      if (paintsIn(n.fills, def).length) rules.push(clip(def))
      if (n.fills?.length) perMode(n, clip)
    }
    css.push(`.${cls(n)}{${rules.join(';')}}`)
    if (n.type === 'frame' && n.web?.glass) css.push(controlCss(n, `.${cls(n)}`))
    const pad = '  '.repeat(depth + 1)
    const link = n.web?.link && /^(#[A-Za-z0-9_-]+|https:\/\/)/.test(n.web.link) ? n.web.link : null
    // Enlace de fuera (EST-007): la flecha ↗ va en ::after, pegada a la última palabra y fuera del nombre accesible.
    if (n.type === 'text' && link) return `${pad}<a class="${cls(n)}${link.startsWith('https://') ? ' ext' : ''}" href="${esc(link)}"${link.startsWith('https://') ? ' target="_blank" rel="noopener"' : ''}${mattr(nid)}>${words(n)}</a>\n`
    if (n.type === 'text') return `${pad}<p class="${cls(n)}"${mattr(nid)}>${words(n)}</p>\n`
    if (n.type === 'path') {
      const [vw, vh] = n.vb ?? [n.w || 1, n.h || 1]
      return `${pad}<svg class="${cls(n)}"${mattr(nid)} viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" aria-hidden="true"><path d="${esc(n.path ?? '')}" fill="${n.fill === 'transparent' ? 'none' : n.fill}"${['fill', 'stroke'].some((k) => n.bind?.[k] && colorVars.has(n.bind[k])) ? ` style="${(['fill', 'stroke'] as const).filter((k) => n.bind?.[k] && colorVars.has(n.bind[k])).map((k) => `${k}:var(--v-${n.bind![k]})`).join(';')}"` : ''} fill-rule="${n.fillRule ?? 'nonzero'}" stroke="${n.strokeWidth > 0 ? n.stroke : 'none'}" stroke-width="${n.strokeWidth}" stroke-linecap="${n.cap ?? 'round'}" stroke-linejoin="${n.join ?? 'round'}" vector-effect="non-scaling-stroke"/></svg>\n`
    }
    if (n.type === 'image') return `${pad}<img class="${cls(n)}"${mattr(nid).replace(/ style="([^"]*)"/, '')} src="${esc(n.src)}" alt="${esc(n.name)}" style="object-fit:cover${/ style="([^"]*)"/.exec(mattr(nid))?.[1] ? ';' + / style="([^"]*)"/.exec(mattr(nid))![1] : ''}">\n`
    // Campos reales (web.input): el control va encima de lo dibujado; el texto de ejemplo pasa a ser su placeholder.
    const field = fieldOf(n)
    // Botón de tema (web.theme), pestaña (web.tab) o flecha de un carrusel (web.scroll): un botón real encima de lo dibujado.
    const tab = n.web?.tab
    const label = kids(n).find((k) => k.type === 'text')?.text ?? n.name
    const themeBtn = n.web?.theme ? `${pad}  <button class="hit" type="button" data-theme-toggle aria-label="Cambiar entre modo claro y oscuro"></button>\n`
      : tab ? `${pad}  <button class="hit" type="button" role="tab" data-tab="${esc(tab.group)}" data-i="${tab.i}" aria-selected="${tab.i === onTab(tab.group)}" aria-label="${esc(label)}"></button>\n`
      : n.web?.scroll ? `${pad}  <button class="hit" type="button" data-scroll="${esc(n.web.scroll.target)}" data-dir="${n.web.scroll.dir}" aria-label="${n.web.scroll.dir < 0 ? 'Anterior' : 'Siguiente'}"></button>\n` : ''
    if (tab) {
      // La activa con su fondo y su texto; las demás como la que no lo es (las dos, dibujadas por la IA).
      const on = tabs.find((t) => t.web!.tab!.group === tab.group && t.web!.tab!.i === onTab(tab.group)), off = tabs.find((t) => t.web!.tab!.group === tab.group && t.web!.tab!.i !== onTab(tab.group))
      const txt = (t?: TNode) => (t ? kids(t).find((k) => k.type === 'text') : undefined)
      for (const [st, ref] of [['true', on], ['false', off]] as const) if (ref) css.push(`.${cls(n)}:has(>.hit[aria-selected="${st}"]){background:${ref.fill === 'transparent' ? 'transparent' : col(ref, 'fill')} !important}${txt(ref) ? `.${cls(n)}:has(>.hit[aria-selected="${st}"]) > p{color:${col(txt(ref)!, 'fill')} !important}` : ''}`)
    }
    const inner = n.children.filter((c) => c !== field?.placeholder?.id).map((c) => html(c, false, depth + 1)).join('') + (field?.html ? `${pad}  ${field.html}\n` : '') + themeBtn
    if (field) css.push(...field.css)
    const attrs = [targets.has(n.id) && `id="${esc(n.id)}"`, n.themeMode && !(n.parent === null && pageToggle(doc, n)) && `data-theme="${esc(n.themeMode)}"`, n.web?.panel && `role="tabpanel" data-panel="${esc(n.web.panel.group)}" data-i="${n.web.panel.i}"${n.web.panel.i === onTab(n.web.panel.group) ? '' : ' hidden'}`, n.dish && `data-n="${n.dish.n}" data-price="${n.dish.price ?? ''}"${n.dish.price2 != null ? ` data-price2="${n.dish.price2}"` : ''}`].filter(Boolean).join(' ')
    // Un formulario es un <form> (validación del navegador) con su campo trampa «website» oculto.
    const tag = n.web?.form ? 'form' : 'div'
    const trap = n.web?.form ? `${pad}  <div class="trap" aria-hidden="true"><label>No rellenes este campo <input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>\n` : ''
    return `${pad}<${tag} class="${cls(n)}"${attrs ? ' ' + attrs : ''}${mattr(nid)} data-name="${esc(n.name)}"${tag === 'form' ? ' action="#" method="post"' : ''}>\n${inner}${trap}${pad}</${tag}>\n`
  }
  const frame = doc.nodes[id]
  const body = mob ? `<div class="v-desk">\n${html(id, true, 0)}</div>\n<div class="v-mob">\n${html(mob, true, 0)}</div>\n` : html(id, true, 0)
  // Escritorio y móvil: por debajo de 760 px se ve el de 390 (sin desbordar); entre 760 y el ancho de escritorio, este a escala.
  const respCss = mob ? `@media (max-width:760px){.v-desk{display:none}body{display:block}}@media (min-width:761px){.v-mob{display:none}}` : ''
  const respJs = mob ? `<script>(()=>{const d=document.querySelector('.v-desk');const W=${Math.ceil(frame.w)};const fit=()=>{d.style.zoom=innerWidth>760&&innerWidth<W?String(innerWidth/W):''};addEventListener('resize',fit);fit()})()</script>\n` : ''
  // Pestañas y carruseles: un panel cada vez; las flechas desplazan el carril.
  const uiJs = tabs.length || nodesIn.some((x) => x.web?.scroll) ? `<script>(()=>{document.querySelectorAll('[data-tab]').forEach((b)=>b.addEventListener('click',()=>{const g=b.dataset.tab,i=b.dataset.i;document.querySelectorAll('[data-tab="'+CSS.escape(g)+'"]').forEach((x)=>x.setAttribute('aria-selected',String(x.dataset.i===i)));document.querySelectorAll('[data-panel="'+CSS.escape(g)+'"]').forEach((p)=>{p.hidden=p.dataset.i!==i})}));document.querySelectorAll('[data-scroll]').forEach((b)=>b.addEventListener('click',()=>{const t=document.querySelector('.n-'+CSS.escape(b.dataset.scroll));if(t)t.scrollBy({left:Number(b.dataset.dir)*t.clientWidth*0.8,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}))})()</script>\n` : ''
  const fonts = new Set<string>()
  Object.values(doc.nodes).forEach((n) => n.type === 'text' && fonts.add(n.fontFamily))
  const gf = [...fonts].filter((f) => !LOCAL_FONTS[f]).map((f) => `family=${f.replace(/ /g, '+')}:wght@${GF_WGHT[f] ?? '300..800'}`).join('&')
  const faces = [...fonts].filter((f) => LOCAL_FONTS[f]).map((f) => fontFace(f, embedded[f] ?? `${location.origin}/fonts/${LOCAL_FONTS[f].file}`))
  // Con botón de tema: la elección guardada o la del sistema, antes de pintar (sin destello del otro tema).
  const themeHead = toggles ? `<script>try{const s=localStorage.getItem('trazo-tema');document.documentElement.dataset.theme=s&&${JSON.stringify(modes)}.includes(s)?s:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){}</script>\n` : ''
  const themeJs = toggles ? `<script>(()=>{const d=document.documentElement,ms=${JSON.stringify(modes)},bs=document.querySelectorAll('[data-theme-toggle]');const set=(m)=>{d.dataset.theme=m;const nx=ms[(ms.indexOf(m)+1)%ms.length];bs.forEach((b)=>b.setAttribute('aria-label',nx==='dark'?'Cambiar a modo oscuro':nx==='light'?'Cambiar a modo claro':'Cambiar a '+nx))};bs.forEach((b)=>b.addEventListener('click',()=>{const m=ms[(ms.indexOf(d.dataset.theme)+1)%ms.length];try{localStorage.setItem('trazo-tema',m)}catch(e){}set(m)}));set(d.dataset.theme||${JSON.stringify(def)})})()</script>\n` : ''
  return `<!doctype html>
<html lang="es"${colorVars.size || toggles ? ` data-theme="${def}"` : ''}>
<head>
<meta charset="utf-8">
${themeHead}
<meta name="viewport" content="${mob ? 'width=device-width, initial-scale=1' : `width=${Math.ceil(frame.w)}`}">
<title>${esc(frame.name)}</title>
${gf ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${gf}&display=swap">` : ''}
<style>
${faces.join('\n')}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;display:flex;justify-content:center;background:#f4f4f5}
a{color:inherit;text-decoration:none;display:block}
[hidden]{display:none!important}
${respCss}
a[aria-current]{font-weight:600;background:color-mix(in oklab,currentColor 9%,transparent);border-radius:4px}
a[aria-current]::after{content:"";position:absolute;left:2px;right:2px;bottom:-9px;height:2px;border-radius:2px;background:currentColor}
.fld{position:absolute;inset:0;width:100%;height:100%;margin:0;border:0;background:transparent;outline:none;resize:none;box-sizing:border-box}
.hit{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;border:0;background:transparent}
.trap{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
a.ext::after{content:"\\2060" / "";padding-inline-start:.95em;background:currentColor;-webkit-mask:${ARROW} right center/.8em .8em no-repeat;mask:${ARROW} right center/.8em .8em no-repeat}
${MOTION_CSS}
${themeCss.join('\n')}
${css.join('\n').replace(/'(Geist|Newsreader|Geist Mono|Instrument Sans|Host Grotesk|Schibsted Grotesk|Literata|Funnel Display|Bricolage Grotesque|Familjen Grotesk) Variable'/g, "'$1'")}
</style>
</head>
<body>
${body}${themeJs}${respJs}${uiJs}${targets.size ? NAV_SCRIPT : ''}${creditsHtml(nodesIn)}<script>${MOTION_JS}</script>
</body>
</html>
`
}

/** «Ver en movimiento»: la web exportada (la misma que se descarga) dentro de Trazo, con su movimiento, en un panel. */
export async function previewWeb() {
  const id = exportTarget()
  if (!id) return alert('No hay ningún frame que ver')
  const d = getState().doc
  const html = await standaloneHtml(d, id)
  const wrap = document.createElement('div')
  wrap.className = 'web-preview'
  wrap.setAttribute('role', 'dialog')
  wrap.setAttribute('aria-label', 'Web en movimiento')
  const frame = document.createElement('iframe')
  frame.title = d.nodes[id].name
  frame.srcdoc = html
  const close = document.createElement('button')
  close.className = 'web-preview-close'
  close.textContent = 'Cerrar'
  const end = () => { wrap.remove(); removeEventListener('keydown', esc) }
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') end() }
  close.onclick = end
  addEventListener('keydown', esc)
  wrap.append(close, frame)
  document.body.append(wrap)
  frame.focus()
}

export async function exportHtml() {
  const id = exportTarget()
  if (!id) return alert('No hay ningún frame que exportar')
  // Las fotos con el tratamiento de la marca y las letras propias van incrustadas: el HTML funciona sin este servidor.
  download(`${safeName(getState().doc.nodes[id].name)}.html`, new Blob([await standaloneHtml(getState().doc, id)], { type: 'text/html' }))
}

/** Las letras propias de Trazo (Hanken Grotesk, Doto Trazo) que usa el documento, como data URL. */
export async function embeddedFonts(d: Doc): Promise<Record<string, string>> {
  const used = new Set(Object.values(d.nodes).filter((n) => n.type === 'text').map((n) => n.fontFamily))
  const embedded: Record<string, string> = {}
  for (const f of used) {
    if (!LOCAL_FONTS[f]) continue
    const blob = await fetch(`/fonts/${LOCAL_FONTS[f].file}`).then((r) => r.blob()).catch(() => null)
    if (blob) embedded[f] = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).replace(/^data:[^;]*;/, 'data:font/woff2;')); fr.readAsDataURL(blob) })
  }
  return embedded
}

/** El HTML de un frame que se abre en cualquier sitio: fotos tratadas y letras propias incrustadas. */
export async function standaloneHtml(d: Doc, id: string): Promise<string> {
  return frameToHtml(await bakeTreated(d), id, await embeddedFonts(d))
}
