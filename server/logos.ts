// Tres propuestas de símbolo y un juez que las mira sin contexto: «¿qué objeto ves?». Gana la que se reconoce (si sin
// leer nada parece una boca o un monedero, no vale). Las tres se quedan en la marca para elegir otra en Trazo.
import type { Identity } from './alma.ts'
import { handDrawn } from './mano.ts'

export interface Proposal { objeto: string; path: string; fillRule: 'nonzero' | 'evenodd'; visto: string; nota: number }

async function render(paths: { path: string; fillRule: string }[]): Promise<string[]> {
  const { chromium } = await import('playwright')
  const b = await chromium.launch()
  try {
    const p = await b.newPage({ viewport: { width: 280, height: 280 } })
    const out: string[] = []
    for (const s of paths) {
      await p.setContent(`<body style="margin:0;background:#fff;display:grid;place-items:center;height:100vh"><svg width="220" height="220" viewBox="0 0 100 100"><path d="${s.path}" fill="#111" fill-rule="${s.fillRule}"/></svg></body>`)
      out.push(`data:image/png;base64,${(await p.screenshot()).toString('base64')}`)
    }
    return out
  } finally {
    await b.close()
  }
}

/** Dibuja las propuestas a mano, se las enseña al juez y devuelve todas con lo que vio y su nota (la mejor primero no: en su orden). */
export async function judgeSymbols(id: Identity, ai: { url: string; key: string; model: string; signal?: AbortSignal }, seed: number): Promise<{ list: Proposal[]; best: number } | null> {
  const props = (id.propuestas.length >= 2 ? id.propuestas : [{ objeto: id.simbolo.objeto, path: id.simbolo.path, fillRule: id.simbolo.fillRule }]).filter((p) => p.path).slice(0, 3)
  if (!props.length) return null
  const hand = props.map((p, i) => ({ ...p, path: handDrawn(p.path, seed + i * 101, 0.75) }))
  if (hand.length === 1) return { list: [{ ...hand[0], visto: '', nota: 0 }], best: 0 }
  const chat = async (content: unknown) => {
    const res = await fetch(`${ai.url}/chat/completions`, { method: 'POST', signal: ai.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${ai.key}` }, body: JSON.stringify({ model: ai.model, max_tokens: 400, messages: [{ role: 'user', content }] }) })
    const t: string = (await res.json())?.choices?.[0]?.message?.content ?? ''
    try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)) as Record<string, unknown> } catch { return {} }
  }
  try {
    const imgs = await render(hand)
    const seen = await chat([
      { type: 'text', text: `Son ${imgs.length} símbolos de marca, sin contexto. Para cada uno, di en 1 a 4 palabras qué objeto ves (lo primero que diría cualquiera). Solo JSON: {${imgs.map((_, i) => `"${i + 1}":"…"`).join(',')}}` },
      ...imgs.map((url) => ({ type: 'image_url', image_url: { url } })),
    ])
    const grade = await chat(`Para cada símbolo, del 0 al 10: ¿lo que vio alguien sin contexto es el objeto que se quería dibujar (o algo tan cercano que se entiende)? 10 si es eso, 0 si es otra cosa.\n${hand.map((p, i) => `${i + 1}. Quería: «${p.objeto}». Vio: «${seen[String(i + 1)] ?? ''}».`).join('\n')}\nSolo JSON: {${hand.map((_, i) => `"${i + 1}":0`).join(',')}}`)
    const list = hand.map((p, i) => ({ ...p, visto: String(seen[String(i + 1)] ?? ''), nota: Number(grade[String(i + 1)]) || 0 }))
    const best = list.reduce((b, p, i) => (p.nota > list[b].nota ? i : b), 0)
    return { list, best }
  } catch (e) {
    if (!ai.signal?.aborted) console.warn(`logos: ${(e as Error).message}`)
    return { list: hand.map((p) => ({ ...p, visto: '', nota: 0 })), best: 0 }
  }
}
