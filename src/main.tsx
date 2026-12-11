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
import { EMBEDDED, VIEWER, getState, setState } from './store.ts'
import { startViewer } from './share.ts'
import { startEmbed } from './embed.ts'
import { standaloneHtml } from './io.ts'
import { installMeasure, relayoutWhenFontsLoad } from './measure.ts'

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
createRoot(document.getElementById('root')!).render(<App />)
