// Movimiento de las webs de Trazo (tasteskill motion.md y moments.md, con los muelles de Liquid Glass): tres capas y
// nada más. (1) La entrada de la portada al cargar: sus textos suben por orden y su foto se asienta. (2) Los muelles de
// lo que se pulsa: botones, tarjetas con enlace y sus fotos. (3) Los gestos de la marca, que salen de su idea (la página
// Identidad los nombra) y la IA pone con web.motion: aterrizar, revelar, abrir, subir, encender y lupa.
// Solo se mueven translate, scale, opacity, clip-path, filter y el color de las palabras; nada en reposo, nada en
// bucle; con «reducir movimiento» (o sin script) la página se ve entera y quieta. Ningún gesto deja un tramo
// invisible: abrir y subir empiezan con un tercio a la vista y las palabras apagadas de «encender» se leen.
import type { Doc, Gesture, TNode } from './ops.ts'

/** Qué hace cada gesto (para el prompt y para la página Identidad). */
export const GESTURES: Record<Gesture, { cuando: string; que: string }> = {
  aterrizar: { cuando: 'al aparecer', que: 'baja y se posa con un muelle (un símbolo, un objeto, una pieza)' },
  revelar: { cuando: 'al aparecer', que: 'una foto se revela como una copia: de un gris lavado a su color, en 1,6 s' },
  abrir: { cuando: 'con el scroll', que: 'se abre desde el centro hacia los lados, como una greña o una persiana' },
  subir: { cuando: 'con el scroll', que: 'se descubre de abajo arriba, como la luz que sube o el agua que llena' },
  encender: { cuando: 'con el scroll', que: 'las palabras de una frase grande se encienden una a una al leerla' },
  lupa: { cuando: 'con el ratón', que: 'la foto se acerca hacia donde apunta el ratón, como una lupa' },
}

type Marks = Map<string, Record<string, string>>

/** Marcas de movimiento de los nodos de un frame: entrada de la portada, muelles y gestos. */
export function motionMarks(doc: Doc, rootId: string): Marks {
  const marks: Marks = new Map()
  const set = (id: string, k: string, v = '') => marks.set(id, { ...(marks.get(id) ?? {}), [k]: v })
  const root = doc.nodes[rootId]
  if (!root) return marks
  const all: TNode[] = []
  const walk = (id: string) => { const n = doc.nodes[id]; if (!n || n.hidden) return; all.push(n); n.children.forEach(walk) }
  walk(rootId)
  // La portada: el primer tramo alto (sin contar una cabecera fina) de arriba abajo.
  const kids = root.children.map((c) => doc.nodes[c]).filter((n): n is TNode => !!n && !n.hidden).sort((a, b) => a.y - b.y)
  const hero = kids.find((n) => n.type === 'frame' && n.h >= 420) ?? kids.find((n) => n.type === 'frame')
  if (hero) {
    const inHero: TNode[] = []
    const w2 = (id: string) => { const n = doc.nodes[id]; if (!n || n.hidden) return; inHero.push(n); n.children.forEach(w2) }
    hero.children.forEach(w2)
    const abs = (n: TNode): number => n.y + (n.parent && n.parent !== hero.id && doc.nodes[n.parent] ? abs(doc.nodes[n.parent]) : 0)
    // Los textos (y los botones como un bloque) entran por orden de arriba abajo; la foto mayor se asienta.
    const steps = inHero.filter((n) => (n.type === 'text' && !isButton(doc, doc.nodes[n.parent ?? ''])) || isButton(doc, n) || (n.type === 'path' && n.w >= 48))
    steps.sort((a, b) => abs(a) - abs(b)).slice(0, 8).forEach((n, i) => { set(n.id, 'data-m-enter'); set(n.id, '--i', String(i)) })
    const img = inHero.filter((n) => n.type === 'image').sort((a, b) => b.w * b.h - a.w * a.h)[0]
    if (img && !img.web?.motion) set(img.id, 'data-m-enter-media')
  }
  for (const n of all) {
    if (n.web?.motion) set(n.id, 'data-m', n.web.motion)
    if (n.web?.glass) continue
    if (isButton(doc, n)) set(n.id, 'data-m-btn')
    else if (n.type === 'frame' && n.web?.link) set(n.id, 'data-m-card')
    if (n.type === 'image' && linked(doc, n)) set(n.id, 'data-m-zoom')
  }
  return marks
}

/** Un botón: un frame pequeño con su texto y fondo o borde (o un enlace de ese tamaño). */
function isButton(doc: Doc, n: TNode | undefined): boolean {
  if (!n || n.type !== 'frame' || n.h < 32 || n.h > 72 || n.w > 480) return false
  const kids = n.children.map((c) => doc.nodes[c]).filter(Boolean)
  return kids.some((c) => c.type === 'text') && kids.every((c) => c.type === 'text' || c.type === 'path') && (n.fill !== 'transparent' || n.strokeWidth > 0 || !!n.web?.link)
}
function linked(doc: Doc, n: TNode): boolean {
  for (let p = n.parent ? doc.nodes[n.parent] : undefined; p; p = p.parent ? doc.nodes[p.parent] : undefined) if (p.web?.link) return true
  return false
}

/** Las palabras de un texto con «encender», cada una en su span (el resto de la frase, igual). */
export function splitWords(text: string): string[] {
  return text.split(/(\s+)/)
}

export const MOTION_CSS = `/* Movimiento de Trazo: entrada, muelles y gestos de la marca. Sin script o con reducir movimiento, todo quieto. */
:root{--m-enter:cubic-bezier(.22,1,.36,1);--m-spring:linear(0,.18 6%,.6 17%,.92 29%,1.05 40%,1.07 48%,1.03 62%,.99 78%,1)}
html.m-on [data-m-enter]{opacity:0;translate:0 26px}
html.m-go [data-m-enter]{opacity:1;translate:0 0;transition:opacity .52s var(--m-enter) calc(var(--i,0)*80ms),translate .7s var(--m-enter) calc(var(--i,0)*80ms)}
html.m-on [data-m-enter-media]{scale:1.05}
html.m-go [data-m-enter-media]{scale:1;transition:scale 1.1s var(--m-enter)}
html.m-on [data-m-btn]{cursor:pointer;transition:translate .15s var(--m-enter),scale .22s var(--m-spring),filter .15s}
html.m-on [data-m-btn]:active{scale:.97;transition-duration:.09s}
html.m-on [data-m-card]{transition:translate .18s var(--m-enter)}
html.m-on [data-m-zoom]{transition:scale .6s var(--m-enter)}
@media (hover:hover) and (pointer:fine){
html.m-on [data-m-btn]:hover{translate:0 -1px;filter:brightness(1.06)}
html.m-on [data-m-card]:hover{translate:0 -2px}
html.m-on [data-m-card]:hover [data-m-zoom]{scale:1.03}
html.m-on [data-m=lupa]:hover img{scale:1.18}
}
html.m-on [data-m=aterrizar]{opacity:0;translate:0 -36px;scale:.9}
html.m-on [data-m=aterrizar].m-in{opacity:1;translate:0 0;scale:1;transition:opacity .4s ease-out,translate .9s var(--m-spring),scale .9s var(--m-spring)}
html.m-on [data-m=revelar]{filter:grayscale(1) contrast(.6) brightness(1.3)}
html.m-on [data-m=revelar].m-in{filter:none;transition:filter 1.6s var(--m-enter)}
html.m-on [data-m=abrir]{clip-path:inset(0 calc(33% - 33% * var(--p,0)) 0 calc(33% - 33% * var(--p,0)))}
html.m-on [data-m=subir]{clip-path:inset(calc(66% - 66% * var(--p,0)) 0 0 0)}
html.m-on [data-m=encender] [data-w]{opacity:.42;transition:opacity .35s var(--m-enter)}
html.m-on [data-m=encender] [data-w].m-lit{opacity:1}
[data-m=lupa]{overflow:hidden}
[data-m=lupa] img{transition:scale .5s var(--m-enter);transform-origin:var(--x,50%) var(--y,50%)}
`

/** El motor (sin dependencias): clases, observador de lo que aparece y progreso del scroll para los gestos. */
export const MOTION_JS = `(()=>{const d=document.documentElement;
if(matchMedia('(prefers-reduced-motion: reduce)').matches||d.dataset.motion==='off')return;
d.classList.add('m-on');requestAnimationFrame(()=>requestAnimationFrame(()=>d.classList.add('m-go')));
const io=new IntersectionObserver((es)=>es.forEach((e)=>{if(e.isIntersecting){e.target.classList.add('m-in');io.unobserve(e.target)}}),{threshold:.12});
document.querySelectorAll('[data-m=aterrizar],[data-m=revelar]').forEach((el)=>io.observe(el));
const sc=[...document.querySelectorAll('[data-m=abrir],[data-m=subir],[data-m=encender]')];
const words=new Map(sc.filter((e)=>e.dataset.m==='encender').map((e)=>[e,[...e.querySelectorAll('[data-w]')]]));
let raf=0;const tick=()=>{raf=0;const H=innerHeight;for(const el of sc){const r=el.getBoundingClientRect();const p=Math.min(1,Math.max(0,(H-r.top)/(H*.6)));el.style.setProperty('--p',p.toFixed(3));const ws=words.get(el);if(ws)ws.forEach((w,i)=>w.classList.toggle('m-lit',i<p*ws.length*1.1))}};
const on=()=>{if(!raf)raf=requestAnimationFrame(tick)};addEventListener('scroll',on,{passive:true});addEventListener('resize',on);tick();
if(matchMedia('(hover:hover) and (pointer:fine)').matches)document.querySelectorAll('[data-m=lupa]').forEach((el)=>el.addEventListener('pointermove',(e)=>{const r=el.getBoundingClientRect();el.style.setProperty('--x',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');el.style.setProperty('--y',((e.clientY-r.top)/r.height*100).toFixed(1)+'%')}));
})()`
