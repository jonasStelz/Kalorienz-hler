import { registerSW } from 'virtual:pwa-register'
import { log } from './data/db'
import { h } from './ui/dom'
import { startRouter } from './ui/router'
import { tab } from './ui/tabs'
import { startTheme } from './ui/theme'
import './theme.css'
import './style.css'

startTheme()

const updateSW = registerSW({
  onNeedRefresh() {
    document.body.append(h('div', { className: 'toast', role: 'status' }, 'Neue Version verfügbar.',
      h('button', { type: 'button', onclick: () => void updateSW(true) }, 'Neu laden')))
  },
  onOfflineReady() { void log('Offline bereit') },
  onRegisterError(error) { void log(`Service Worker Fehler: ${String(error)}`) },
})

// Ask the browser not to clear our data when storage runs low.
void navigator.storage?.persist?.()
startRouter(tab(0))
