// Diseño → código: un frame a React + Tailwind (v4), con un archivo por componente y las variables como tokens.
// El auto layout pasa a flex; lo demás, a posiciones absolutas dentro de su frame. Los textos, imágenes e iconos
// de cada componente son props, y cada instancia pasa los suyos.
import type { Doc, TNode, Variable } from '../shared/ops.ts'
import { googleFontsUrl, LOCAL_FONTS, modeOf, paintCss } from './paint.ts'
import { MOTION_CSS, MOTION_JS, motionMarks, splitWords } from '../shared/motion.ts'

const px = (v: number) => `${Math.round(v * 100) / 100}px`
const arb = (v: string) => v.replace(/\s+/g, '_')
const pascal = (s: string) => (s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toUpperCase()).replace(/^[^A-Z]/, 'C') || 'Componente')
const camel = (s: string) => pascal(s).replace(/^./, (c) => c.toLowerCase())
const token = (v: Variable) => v.id.replace(/^(color|colour)-/, '')

/** Tokens: las variables como tema de Tailwind (colores) y variables CSS, con su valor oscuro aparte. */
export function tokensCss(doc: Doc): string {
  const vars = doc.variables ?? []
  const modes = doc.modes ?? ['light', 'dark']
  const val = (v: Variable, m: string) => {
    const x = v.values[m] ?? Object.values(v.values)[0]
    return v.type === 'number' ? px(Number(x)) : String(x)
  }
  const line = (v: Variable, m: string) => (v.type === 'color' ? `  --color-${token(v)}: ${val(v, m)};` : v.type === 'number' ? `  --${v.id}: ${val(v, m)};` : '')
  // Las letras del diseño (de Google Fonts); van antes que Tailwind porque un @import tiene que ir arriba.
  const fonts = googleFontsUrl([...new Set(Object.values(doc.nodes).filter((n) => n.type === 'text').map((n) => n.fontFamily))])
  // Las propias (Hanken Grotesk, Doto Trazo) van en fonts/ dentro del zip.
  const local = [...new Set(Object.values(doc.nodes).filter((n) => n.type === 'text').map((n) => n.fontFamily))].filter((f) => LOCAL_FONTS[f])
  const faces = local.map((f) => `@font-face { font-family: '${f}'; src: url('./fonts/${LOCAL_FONTS[f].file}') format('woff2-variations'); font-weight: 100 900; font-display: swap;${LOCAL_FONTS[f].range ? ` unicode-range: ${LOCAL_FONTS[f].range};` : ''} }`)
  const out = [...(fonts ? [`@import url("${fonts}");`] : []), '@import "tailwindcss";', ...faces, '', '/* Tokens del documento de Trazo. Los colores son clases de Tailwind: bg-<token>, text-<token>, border-<token>. */', '@theme {']
  out.push(...vars.map((v) => line(v, modes[0])).filter(Boolean), '}')
  for (const m of modes.slice(1)) {
    const lines = vars.filter((v) => v.values[m] !== undefined && v.values[m] !== v.values[modes[0]]).map((v) => line(v, m)).filter(Boolean)
    if (lines.length) out.push('', `/* Modo «${m}»: añade la clase .${m} (o data-theme="${m}") a un contenedor. */`, `.${m}, [data-theme="${m}"] {`, ...lines, '}')
  }
  return out.join('\n') + '\n'
}

type Ctx = { doc: Doc; comps: Map<string, Comp>; propsOf?: Map<string, string>; marks?: Map<string, Record<string, string>> }
interface Comp { main: TNode; name: string; props: { ref: string; prop: string; kind: 'text' | 'src' | 'path'; def: string }[] }

function color(doc: Doc, n: TNode, key: 'fill' | 'stroke', prefix: 'bg' | 'text' | 'border'): string {
  const vid = n.bind?.[key]
  const v = vid ? doc.variables?.find((x) => x.id === vid) : undefined
  if (v?.type === 'color') return `${prefix}-${token(v)}`
  const c = n[key]
  return c === 'transparent' ? '' : `${prefix}-[${c}]`
}

function classes(ctx: Ctx, n: TNode, parent: TNode | undefined, root: boolean): { cls: string[]; style: Record<string, string> } {
  const { doc } = ctx
  const c: string[] = []
  const style: Record<string, string> = {}
  const L = parent?.layout
  if (root) c.push('relative')
  else if (!L) c.push('absolute', `left-[${px(n.x)}]`, `top-[${px(n.y)}]`)
  // Tamaño
  const row = L?.dir === 'row'
  const fillMain = L && (row ? n.sizeW : n.sizeH) === 'fill'
  const fillCross = L && ((row ? n.sizeH : n.sizeW) === 'fill' || L.align === 'stretch')
  if (fillMain) c.push('flex-1', row ? 'min-w-0' : 'min-h-0')
  if (fillCross) c.push('self-stretch')
  if (!(L && (row ? fillMain : fillCross)) && n.sizeW !== 'hug') c.push(`w-[${px(n.w)}]`)
  if (!(L && (row ? fillCross : fillMain)) && n.sizeH !== 'hug' && !(n.type === 'text')) c.push(`h-[${px(n.h)}]`)
  if (L && !fillMain && !fillCross) c.push('shrink-0')
  // Frame
  if (n.type === 'frame') {
    if (n.layout) {
      const l = n.layout
      c.push('flex', l.dir === 'row' ? 'flex-row' : 'flex-col')
      if (l.gap) c.push(`gap-[${px(l.gap)}]`)
      const [t, r, b, lf] = l.pad
      if (t) c.push(`pt-[${px(t)}]`); if (r) c.push(`pr-[${px(r)}]`); if (b) c.push(`pb-[${px(b)}]`); if (lf) c.push(`pl-[${px(lf)}]`)
      c.push({ start: 'items-start', center: 'items-center', end: 'items-end', stretch: 'items-stretch' }[l.align])
      c.push({ start: 'justify-start', center: 'justify-center', end: 'justify-end', between: 'justify-between' }[l.justify])
    } else if (n.children.length && !root) c.push('relative')
    if (n.clip) c.push('overflow-hidden')
  }
  if (n.type !== 'text' && n.type !== 'path') {
    if (n.fills?.length) style.background = paintCss(n, modeOf(doc, n.id))
    else c.push(color(doc, n, 'fill', 'bg'))
    if (n.strokeWidth) c.push(`border-[${px(n.strokeWidth)}]`, color(doc, n, 'stroke', 'border'))
    if (n.type === 'ellipse') c.push('rounded-full')
    else if (n.radius) c.push(n.bind?.radius ? `rounded-[var(--${n.bind.radius})]` : `rounded-[${px(n.radius)}]`)
  }
  if (n.opacity !== 1) c.push(`opacity-[${n.opacity}]`)
  if (n.shadow) c.push(`shadow-[${arb(`${px(n.shadow.x)} ${px(n.shadow.y)} ${px(n.shadow.blur)} ${n.shadow.color}`)}]`)
  if (n.rotation) c.push(`rotate-[${n.rotation}deg]`)
  if (n.flipX) c.push('-scale-x-100')
  if (n.flipY) c.push('-scale-y-100')
  if (n.type === 'text') {
    c.push(`text-[${px(n.fontSize)}]`, `font-[${n.fontWeight}]`, `leading-[${n.lineHeight}]`, color(doc, n, 'fill', 'text'), `font-['${arb(n.fontFamily)}']`, 'whitespace-pre-wrap')
    if (n.letterSpacing) c.push(`tracking-[${px(n.letterSpacing)}]`)
    if (n.align !== 'left') c.push(`text-${n.align}`)
  }
  if (n.type === 'image') c.push('object-cover')
  return { cls: c.filter(Boolean), style }
}

const attr = (cls: string[], style: Record<string, string>, extra = '') =>
  ` className="${cls.join(' ')}"${Object.keys(style).length ? ` style={${JSON.stringify(style)}}` : ''}${extra}`

function jsx(ctx: Ctx, id: string, parent: TNode | undefined, depth: number, root = false): string {
  const { doc } = ctx
  const n = doc.nodes[id]
  if (!n || n.hidden) return ''
  const pad = '  '.repeat(depth)
  const { cls, style } = classes(ctx, n, parent, root)
  // Movimiento (shared/motion.ts): sus marcas como atributos data-m* y el orden de entrada como --i.
  const mk = ctx.marks?.get(n.id) ?? {}
  for (const [k, v] of Object.entries(mk)) if (k.startsWith('--')) style[k] = v
  const mx = Object.entries(mk).filter(([k]) => !k.startsWith('--')).map(([k, v]) => ` ${k}="${v}"`).join('')
  const propOf = (kind: string) => ctx.propsOf?.get(`${n.ref ?? n.id}:${kind}`)
  // Instancia de un componente: <Componente prop="…" />
  if (n.instanceOf && ctx.comps.has(n.instanceOf) && !root) {
    const comp = ctx.comps.get(n.instanceOf)!
    const ov = n.overrides ?? {}
    const args = comp.props.flatMap((p) => {
      const o = ov[p.ref] as Record<string, unknown> | undefined
      const v = p.kind === 'text' ? o?.text : p.kind === 'src' ? o?.src : o?.path
      return typeof v === 'string' ? [`${p.prop}={${JSON.stringify(v)}}`] : []
    })
    const self = { ...(ov.$self ?? {}), ...(ov[n.instanceOf] ?? {}) } as Record<string, unknown>
    const st: Record<string, string> = {}
    if (typeof self.fill === 'string') st.background = self.fill
    const pos = cls.filter((k) => /^(absolute|left-|top-|flex-1|min-|self-|shrink-)/.test(k))
    return `${pad}<${comp.name}${args.length ? ' ' + args.join(' ') : ''}${pos.length ? ` className="${pos.join(' ')}"` : ''}${Object.keys(st).length ? ` style={${JSON.stringify(st)}}` : ''} />\n`
  }
  // Estilo Glass: el control es el componente real del kit Liquid Glass (su motor y su shader, tal cual).
  if (n.type === 'frame' && n.web?.glass) return glassJsx(ctx, n, cls, pad, depth)
  if (n.type === 'text') {
    const p = propOf('text')
    const body = !p && n.web?.motion === 'encender' ? splitWords(n.text).map((w) => (/^\s*$/.test(w) ? `{${JSON.stringify(w)}}` : `<span data-w>{${JSON.stringify(w)}}</span>`)).join('') : `{${p ?? JSON.stringify(n.text)}}`
    return `${pad}<p${attr(cls, style, mx)}>${body}</p>\n`
  }
  if (n.type === 'image') {
    const p = propOf('src')
    return `${pad}<img src={${p ?? JSON.stringify(n.src)}} alt=${JSON.stringify(n.name)}${attr(cls, style, mx)} />\n`
  }
  if (n.type === 'path') {
    const p = propOf('path')
    const [vw, vh] = n.vb ?? [n.w, n.h]
    return `${pad}<svg viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none"${attr(cls, style, mx)} aria-hidden="true"><path d={${p ?? JSON.stringify(n.path ?? '')}} fill="${n.fill === 'transparent' ? 'none' : n.fill}" stroke="${n.strokeWidth ? n.stroke : 'none'}" strokeWidth={${n.strokeWidth}} strokeLinecap="${n.cap ?? 'round'}" strokeLinejoin="${n.join ?? 'round'}" vectorEffect="non-scaling-stroke" /></svg>\n`
  }
  const kids = n.children.map((c) => jsx(ctx, c, n, depth + 1)).join('')
  // La raíz de un componente acepta className y style de quien lo usa (posición, fondo propio de una instancia).
  const open = root && ctx.propsOf
    ? `<div className={\`${cls.join(' ')} \${className}\`} ${Object.keys(style).length ? `style={{ ...${JSON.stringify(style)}, ...style }}` : "style={style}"}`
    : `<div${attr(cls, style, mx)}`
  return kids ? `${pad}${open}>\n${kids}${pad}</div>\n` : `${pad}${open} />\n`
}

/** Un control de cristal como su componente del kit. Su contenido sale de sus textos; su sitio, de las clases. */
function glassJsx(ctx: Ctx, n: TNode, cls: string[], pad: string, depth: number): string {
  const g = n.web!.glass!
  const { doc } = ctx
  const texts: TNode[] = []
  const walk = (i: string) => { const x = doc.nodes[i]; if (!x || x.hidden) return; if (x.type === 'text') texts.push(x); x.children.forEach(walk) }
  n.children.forEach(walk)
  // Dentro de un componente, el texto es su prop (cada instancia pone el suyo).
  const textOf = (t: TNode | undefined, fallback: string) => {
    const prop = t && ctx.propsOf?.get(`${t.ref ?? t.id}:text`)
    return prop ? `{${prop}}` : `{${JSON.stringify(t?.text ?? fallback)}}`
  }
  const label = texts[0]?.text ?? n.name
  const labelJsx = textOf(texts[0], n.name)
  // El sitio va en un envoltorio (el kit pone su propio position en el control); el alto lo da size.
  const pos = cls.filter((k) => /^(absolute|left-|top-|flex-1|min-|self-|shrink-)/.test(k))
  const width = cls.filter((k) => k.startsWith('w-['))
  const tinted = g.material === 'tinted' && n.fill !== 'transparent'
  const paint = tinted ? [`bg-[${n.fill}]`, ...(texts[0] ? [`text-[${texts[0].fill}]`] : [])] : []
  const size = g.size ?? 'md'
  const mat = g.material ?? 'clear'
  const q = JSON.stringify
  const wrap = (inner: string, extra: string[] = []) => `${pad}<div className="${[...pos, ...extra, 'flex', 'items-center'].join(' ')}">\n${pad}  ${inner}\n${pad}</div>\n`
  switch (g.c) {
    case 'button':
      // El ancho del diseño (si es más que el de su texto); el alto, el de size.
      return wrap(`<GlassButton material="${mat}" size="${size}"${paint.length || width.length ? ` className="${[...width, ...paint].join(' ')}"` : ''}>${labelJsx}</GlassButton>`)
    case 'badge':
      return wrap(`<GlassBadge${paint.length ? ` className="${paint.join(' ')}"` : ''}>{${q(label.split(/\s+/)[0])}}</GlassBadge>`)
    case 'tabs':
      return wrap(`<GlassTabsLocal aria-label=${q(n.name)} size="${size}" options={[${texts.map((t, i) => `{ value: '${i}', label: ${textOf(t, '').slice(1, -1)} }`).join(', ')}]} />`)
    case 'switch': {
      // Si en el diseño la etiqueta va a la izquierda (el interruptor a la derecha), igual en el kit.
      const left = texts[0] && texts[0].x < n.w / 2
      return wrap(`<SwitchLocal label=${labelJsx} size="${size}"${left ? ' labelSide="left"' : ''} defaultChecked={${g.checked ?? true}} />`, left ? ['w-[' + px(n.w) + ']', 'justify-between'] : [])
    }
    case 'checkbox':
      return wrap(`<CheckboxLocal label=${labelJsx} size="${size}" defaultChecked={${g.checked ?? true}} />`)
    case 'input':
      return wrap(`<GlassInput material="${mat}" size="${size}" placeholder=${labelJsx} className="${[...(width.length ? width : ['w-full']), ...paint.slice(0, 1)].join(' ')}" />`, width)
    case 'card': {
      // La tarjeta llena su envoltorio (que lleva el sitio y el tamaño); su contenido va como en el diseño.
      const kids = n.children.map((c) => jsx(ctx, c, n, depth + 2)).join('')
      const size_ = cls.filter((k) => /^(w-|h-)/.test(k))
      const inner = cls.filter((k) => /^(rounded|flex|items-|justify-|gap-|p[trblxy]?-)/.test(k))
      return `${pad}<div className="${[...pos, ...size_].join(' ')}">\n${pad}  <GlassCard material="${mat}" className="${['relative', 'w-full', 'h-full', ...inner, ...paint.slice(0, 1)].join(' ')}">\n${kids}${pad}  </GlassCard>\n${pad}</div>\n`
    }
  }
}

/** Importaciones del kit que usa un archivo (mirando su JSX) y la ruta de los envoltorios con estado. */
function glassImports(text: string, local: string): string {
  const has = (t: string) => text.includes(`<${t}`)
  const out: string[] = []
  const core = ['GlassButton', 'GlassBadge', 'GlassCard'].filter(has)
  if (core.length) out.push(`import { ${core.join(', ')} } from '@/components/liquid-glass'`)
  if (has('GlassInput')) out.push(`import { GlassInput } from '@/components/liquid-glass/glass-input'`)
  const loc = ['GlassTabsLocal', 'SwitchLocal', 'CheckboxLocal'].filter(has)
  if (loc.length) out.push(`import { ${loc.join(', ')} } from '${local}'`)
  return out.length ? out.join('\n') + '\n' : ''
}

/** Envoltorios con su propio estado para los controles del kit que piden value/checked (para que la página funcione). */
const GLASS_LOCAL = `import { useState, type ComponentProps } from 'react'
import { GlassTabs } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'

export function GlassTabsLocal({ options, ...rest }: Omit<ComponentProps<typeof GlassTabs>, 'value' | 'onValueChange'>) {
  const [value, setValue] = useState<string | null>(options[0]?.value ?? null)
  return <GlassTabs {...rest} options={options} value={value} onValueChange={setValue} />
}

export function SwitchLocal({ defaultChecked = false, ...rest }: Omit<ComponentProps<typeof Switch>, 'checked' | 'onChange'> & { defaultChecked?: boolean }) {
  const [on, setOn] = useState(defaultChecked)
  return <Switch {...rest} checked={on} onChange={setOn} />
}

export function CheckboxLocal({ defaultChecked = false, ...rest }: Omit<ComponentProps<typeof Checkbox>, 'checked' | 'onChange'> & { defaultChecked?: boolean }) {
  const [on, setOn] = useState(defaultChecked)
  return <Checkbox {...rest} checked={on} onChange={setOn} />
}
`

const GLASS_README = `
## Cristal (estilo Glass): el kit Liquid Glass

Los controles marcados como cristal usan los componentes reales de [Liquid Glass](https://github.com/bilalgursen/liquid-glass) (MIT), sin reescribir ni imitar su motor. Necesita React 19, Tailwind CSS v4, el alias \`@/\` hacia la carpeta de código y WebGL2 (sin él, cada componente se queda con un CSS normal).

\`\`\`bash
npx shadcn@4.24.1 add https://liquidglass.onemorethink.dev/r/liquid-glass.json
npm install @ui-sdk/core @ui-sdk/react three
\`\`\`

- \`components/glass-local.tsx\`: pestañas, interruptores y casillas con su propio estado (el kit los pide controlados).
- Documentación del kit para una IA: https://liquidglass.onemorethink.dev/llms.txt y docs/layout.md.
`

/** Archivos de React + Tailwind para un frame: página, componentes que usa y tokens. */
export function frameToReact(doc: Doc, id: string): { name: string; text: string }[] {
  const frame = doc.nodes[id]
  const comps = new Map<string, Comp>()
  const used = new Set<string>()
  const walk = (i: string) => {
    const n = doc.nodes[i]
    if (!n) return
    if (n.instanceOf && doc.nodes[n.instanceOf]) used.add(n.instanceOf)
    n.children.forEach(walk)
  }
  walk(id)
  // Componentes que usan otros: también.
  for (const m of [...used]) walk(m)
  for (const m of doc.nodes[id].main ? [id, ...used] : [...used]) {
    const main = doc.nodes[m]
    const props: Comp['props'] = []
    const taken = new Set<string>(['style', 'className'])
    const collect = (i: string) => {
      const n = doc.nodes[i]
      if (!n || n.instanceOf) return
      const kind = n.type === 'text' ? 'text' : n.type === 'image' ? 'src' : n.type === 'path' ? 'path' : null
      if (kind) {
        let prop = camel(n.name) || kind
        for (let k = 2; taken.has(prop); k++) prop = `${camel(n.name)}${k}`
        taken.add(prop)
        props.push({ ref: n.id, prop, kind, def: kind === 'text' ? n.text : kind === 'src' ? n.src : n.path ?? '' })
      }
      n.children.forEach(collect)
    }
    main.children.forEach(collect)
    let name = pascal(main.name)
    while ([...comps.values()].some((c) => c.name === name)) name += 'B'
    comps.set(m, { main, name, props })
  }
  const files: { name: string; text: string }[] = [{ name: 'tokens.css', text: tokensCss(doc) }]
  for (const comp of comps.values()) {
    if (comp.main.id === id) continue
    const ctx: Ctx = { doc, comps, propsOf: new Map(comp.props.map((p) => [`${p.ref}:${p.kind}`, p.prop])) }
    const sig = comp.props.map((p) => `${p.prop} = ${JSON.stringify(p.def)}`)
    const imports = [...new Set([...comps.values()].filter((c) => c !== comp && jsx({ doc, comps }, comp.main.id, undefined, 0, true).includes(`<${c.name}`)).map((c) => c.name))]
    files.push({
      name: `components/${comp.name}.tsx`,
      text: `${glassImports(jsx(ctx, comp.main.id, undefined, 2, true), './glass-local')}${imports.map((i) => `import { ${i} } from './${i}'\n`).join('')}import type { CSSProperties } from 'react'

export function ${comp.name}({ ${[...sig, 'className = \'\'', 'style'].join(', ')} }: { ${[...comp.props.map((p) => `${p.prop}?: string`), 'className?: string', 'style?: CSSProperties'].join('; ')} }) {
  return (
${jsx(ctx, comp.main.id, undefined, 2, true)}  )
}
`,
    })
  }
  const page = pascal(frame.name)
  const imports = [...comps.values()].filter((c) => c.main.id !== id).map((c) => `import { ${c.name} } from './components/${c.name}'`)
  const body = jsx({ doc, comps, marks: motionMarks(doc, id) }, id, undefined, 2, true)
  files.push({
    name: `${page}.tsx`,
    text: `import './tokens.css'
import './motion.css'
import { useEffect } from 'react'
import { startMotion } from './motion'
${glassImports(body, './components/glass-local')}${imports.join('\n')}

export default function ${page}() {
  // Entrada, muelles y gestos de la marca (con reducir movimiento, todo quieto).
  useEffect(() => startMotion(), [])
  return (
${body}  )
}
`,
  })
  files.push({ name: 'motion.css', text: MOTION_CSS }, { name: 'motion.ts', text: `// @ts-nocheck: el mismo motor que la exportación HTML, en JS sin tipos.\n// Movimiento de Trazo (entrada, muelles y gestos de la marca). Sin dependencias.\nexport function startMotion() {\n  ${MOTION_JS}\n}\n` })
  const glassUsed = Object.values(doc.nodes).some((x) => x.web?.glass)
  if (glassUsed) files.push({ name: 'components/glass-local.tsx', text: GLASS_LOCAL })
  files.push({
    name: 'LEEME.md',
    text: `# ${frame.name}

Exportado de Trazo como React + Tailwind CSS v4.

- \`${page}.tsx\`: la página (importa \`tokens.css\` y los componentes).
- \`components/\`: un archivo por componente; sus textos, imágenes e iconos son props.
- \`tokens.css\`: las variables del documento como tema de Tailwind (\`bg-<token>\`, \`text-<token>\`) y el modo oscuro como clase.

El auto layout es flex; lo que no tiene auto layout va con posiciones absolutas dentro de su contenedor, tal como está en el diseño.
${glassUsed ? GLASS_README : ''}`,
  })
  return files
}
