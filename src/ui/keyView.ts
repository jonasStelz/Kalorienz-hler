import { describeCorrection } from '../core/estimate'
import { forgetCorrections, latestCorrections } from '../data/corrections'
import { checkKey, getKey, removeKey, setKey, type EstimateFailure } from '../data/gemini'
import { confirmButton, h } from './dom'
import { icon } from './icons'
import { header } from './labels'
import { back, refresh, type View } from './router'

export const FAILURES: Record<EstimateFailure, string> = {
  offline: 'Keine Verbindung. Für die Auswertung braucht die App Internet.',
  timeout: 'Google hat nicht rechtzeitig geantwortet.',
  key: 'Google lehnt den Schlüssel ab. Prüfe unter „Mehr“, „Essen per Foto und Text“, ob er vollständig ist.',
  region: 'Google bietet den Gratis-Tarif für diesen Schlüssel oder dieses Land nicht an.',
  limit: 'Das Gratis-Kontingent ist gerade aufgebraucht. Versuche es in einer Minute wieder. Hilft das nicht, geht es am nächsten Tag weiter.',
  unreachable: 'Google ist nicht erreichbar. Vielleicht blockiert ein Werbeblocker oder das WLAN die Verbindung.',
  busy: 'Der Dienst von Google ist gerade überlastet. Versuche es in ein paar Minuten wieder.',
  nothing: 'Es wurde kein Essen erkannt.',
  answer: 'Google hat keine brauchbare Antwort geschickt.',
  cancelled: 'Abgebrochen.',
}

/** Setup of the person's own Google key for meal estimates. */
export function keyView(onSaved: () => void = refresh): View {
  const saved = getKey()
  const learned = h('div')
  const showLearnt = async () => {
    const list = await latestCorrections()
    learned.replaceChildren(...list.length === 0 ? [] : [h('h2', {}, 'Gelernt'), h('ul', { className: 'plain learned' }, ...list.map(({ id, correction }) => {
      const text = describeCorrection(correction)
      return h('li', {}, h('span', {}, text), h('button', { type: 'button', className: 'round', 'aria-label': `Vergessen: ${text}`, onclick: () => void forgetCorrections([id]).then(showLearnt) }, icon('trash')))
    }))])
  }
  void showLearnt()
  const status = h('p', { role: 'status' })
  const input = h('input', { id: 'key', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: saved ? 'gespeichert, hier ersetzen' : '' })
  const save = h('button', { type: 'submit', className: 'primary' }, 'Prüfen und speichern')
  const submit = async (event: Event) => {
    event.preventDefault()
    const key = input.value.trim()
    if (!/^[\w.-]{20,}$/.test(key)) return void (status.textContent = 'Das sieht nicht nach einem vollständigen Schlüssel aus.')
    save.disabled = true
    status.textContent = 'Schlüssel wird geprüft …'
    const problem = await checkKey(key)
    save.disabled = false
    if (problem) return void (status.textContent = problem.failure === 'key' ? 'Google lehnt diesen Schlüssel ab. Kopiere ihn noch einmal vollständig.' : FAILURES[problem.failure])
    setKey(key)
    onSaved()
  }
  return {
    element: h('main', {}, header('Essen per Foto und Text', back),
      h('p', {}, 'Google schätzt dein Essen aus einem Foto oder deiner Beschreibung. Einmalig einrichten, kostenlos, ab 18.'),
      saved && h('p', { className: 'notice' }, 'Ein Schlüssel ist gespeichert.'), learned,
      h('ol', {},
        h('li', {}, h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noreferrer' }, 'Google AI Studio öffnen'), ' und mit deinem Google-Konto anmelden.'),
        h('li', {}, '„API-Schlüssel erstellen“ und kopieren. Keine Zahlungsdaten hinterlegen.'),
        h('li', {}, 'Hier einfügen.')),
      h('form', { noValidate: true, onsubmit: (event: Event) => void submit(event) },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'key' }, 'Schlüssel'), input), status, save),
      h('ul', { className: 'muted' },
        h('li', {}, 'Der Schlüssel bleibt auf diesem Handy.'),
        h('li', {}, 'An Google gehen nur das Foto, ohne Ortsangabe, oder dein Text und deine letzten Korrekturen.'),
        h('li', {}, 'Es gelten die ', h('a', { href: 'https://ai.google.dev/gemini-api/terms', target: '_blank', rel: 'noreferrer' }, 'Bedingungen von Google'), '.')),
      saved && confirmButton('Schlüssel entfernen', 'Wirklich entfernen?', () => { removeKey(); refresh() })),
  }
}
