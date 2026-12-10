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
import { EMBEDDED, VIEWER } from './store.ts'
import { startViewer } from './share.ts'
import { startEmbed } from './embed.ts'
import { installMeasure, relayoutWhenFontsLoad } from './measure.ts'

installKeys()
// Para las pruebas: ?debug deja ver el estado desde la consola.
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __trazo: {
  getState: () => import('./store.ts').then((m) => m.getState()),
  setState: (p: object) => import('./store.ts').then((m) => m.setState(p)),
  html: (id: string) => Promise.all([import('./io.ts'), import('./store.ts')]).then(([io, st]) => io.standaloneHtml(st.getState().doc, id)),
  sync: () => Promise.all([import('./components.ts'), import('./layout.ts')]),
} })
installMeasure()
relayoutWhenFontsLoad()
if (EMBEDDED) startEmbed()
if (VIEWER) startViewer()
createRoot(document.getElementById('root')!).render(<App />)
