import type { LookupResult } from '../data/openFoodFacts'
import { h } from './dom'
import { header } from './labels'
import { back, type View } from './router'

type Failure = Exclude<LookupResult, { status: 'found' }>

export function failureText(result: Failure): [title: string, text: string] {
  switch (result.status) {
    case 'unknown': return ['Produkt nicht gefunden', 'Open Food Facts kennt diese Nummer nicht. Fotografiere die Nährwerttabelle oder tippe die Werte ein.']
    case 'offline': return ['Keine Verbindung', 'Dieses Produkt ist noch nicht am Gerät gespeichert. Du kannst die Werte jetzt erfassen oder es später mit Internet versuchen.']
    case 'timeout': return ['Keine Antwort', 'Open Food Facts hat nach 10 Sekunden nicht geantwortet.']
    case 'rate-limit': return ['Zu viele Abfragen', `Open Food Facts erlaubt 15 Abfragen pro Minute. Versuche es in etwa ${result.retryInSeconds} Sekunden wieder.`]
    case 'unreachable': return ['Open Food Facts nicht erreichbar', 'Die Verbindung ist gestört, oder es waren zu viele Abfragen in kurzer Zeit. Warte eine Minute und versuche es noch einmal.']
    case 'server-error': return ['Fehler bei Open Food Facts', `Der Dienst hat unerwartet geantwortet (Code ${result.code}).`]
  }
}

export const loadingView = (code: string): View => ({
  element: h('main', {}, header('Wird gesucht', back), h('p', { role: 'status' }, `Nummer ${code} bei Open Food Facts …`)),
})

export function failureView(code: string, result: Failure, actions: { retry(): void; photo(): void; manual(): void; /** Only if the product is stored already. */ saved?: () => void }): View {
  const [title, text] = failureText(result)
  if (actions.saved) {
    return { element: h('main', {}, header(result.status === 'offline' ? 'Keine Verbindung' : 'Nicht neu geladen', back),
      h('p', {}, `${result.status === 'offline' ? '' : `${text} `}Die gespeicherten Werte sind unverändert.`),
      h('div', { className: 'stack' }, h('button', { type: 'button', className: 'primary', onclick: actions.saved }, 'Gespeichertes Produkt öffnen'),
        h('button', { type: 'button', onclick: actions.retry }, 'Noch einmal versuchen'))) }
  }
  return {
    element: h('main', {}, header(title, back), h('p', {}, text), h('p', { className: 'muted' }, `Nummer: ${code}`),
      h('div', { className: 'stack' },
        h('button', { type: 'button', className: 'primary', onclick: actions.photo }, 'Tabelle fotografieren'),
        h('button', { type: 'button', onclick: actions.manual }, 'Werte eintippen'),
        result.status !== 'unknown' && h('button', { type: 'button', onclick: actions.retry }, 'Noch einmal versuchen'))),
  }
}
