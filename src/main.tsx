import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/host-grotesk'
import '@fontsource-variable/schibsted-grotesk'
import '@fontsource-variable/funnel-display'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/familjen-grotesk'
import '@fontsource-variable/literata'
import './styles.css'
import { App } from './App.tsx'
import { installKeys } from './keys.ts'
import { EMBEDDED, VIEWER, initDraft, getState, setState } from './store.ts'
import { startViewer } from './share.ts'
import { startEmbed } from './embed.ts'
import { standaloneHtml } from './io.ts'
import { installMeasure, relayoutWhenFontsLoad } from './measure.ts'

const root = createRoot(document.getElementById('root')!)
async function start() {
  const ready = await initDraft().catch(() => null)
  if (ready === false || ready === null) {
    root.render(<main className="draft-error">
      <p role="alert">{ready === false ? 'Esta copia no está disponible en este navegador.' : 'No se pudo abrir el documento local. Comprueba el almacenamiento del navegador.'}</p>
      <button className="btn primary" onClick={() => location.assign('/')}>{location.pathname === '/' ? 'Reintentar' : 'Volver al editor'}</button>
    </main>)
    return
  }
  installKeys()
  // Para las pruebas: ?debug deja ver el estado desde la consola.
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __trazo: {
    getState: async () => getState(),
    setState: async (p: object) => setState(p),
    html: (id: string) => standaloneHtml(getState().doc, id),
  } })
  installMeasure()
  relayoutWhenFontsLoad()
  if (EMBEDDED) startEmbed()
  if (VIEWER) startViewer()
  root.render(<App />)
}
void start()
