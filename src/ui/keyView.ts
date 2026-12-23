import { checkKey, getKey, removeKey, setKey, type EstimateFailure } from '../data/gemini'
import { confirmButton, h } from './dom'
import { header } from './labels'
import { back, refresh, type View } from './router'

export const FAILURES: Record<EstimateFailure, string> = {
  offline: 'Keine Verbindung. Für die Auswertung braucht die App Internet.',
  timeout: 'Google hat nicht rechtzeitig geantwortet.',
  key: 'Google lehnt den Schlüssel ab. Prüfe unter „Mehr“, „Essen per Foto“, ob er vollständig ist.',
  region: 'Google bietet den Gratis-Tarif für diesen Schlüssel oder dieses Land nicht an.',
  limit: 'Das Gratis-Kontingent ist gerade aufgebraucht. Versuche es in einer Minute wieder. Hilft das nicht, geht es am nächsten Tag weiter.',
  unreachable: 'Google ist nicht erreichbar. Vielleicht blockiert ein Werbeblocker oder das WLAN die Verbindung.',
  busy: 'Der Dienst von Google ist gerade überlastet. Versuche es in ein paar Minuten wieder.',
  nothing: 'Auf dem Foto wurde kein Essen erkannt.',
  answer: 'Google hat keine brauchbare Antwort geschickt.',
}

/** Setup of the person's own Google key for meal photos. */
export function keyView(onSaved: () => void = refresh): View {
  const saved = getKey()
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
    element: h('main', {}, header('Essen per Foto', back),
      h('p', {}, 'Google Gemini schätzt aus einem Foto Speisen, Mengen und Nährwerte. Dafür brauchst du einmalig einen kostenlosen Schlüssel von Google, ab 18 Jahren.'),
      saved && h('p', { className: 'notice' }, 'Ein Schlüssel ist gespeichert.'),
      h('ol', {},
        h('li', {}, h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noreferrer' }, 'Google AI Studio öffnen'), ' und mit deinem Google-Konto anmelden.'),
        h('li', {}, 'Auf „API-Schlüssel erstellen“ tippen und den Schlüssel kopieren. Keine Zahlungsdaten hinterlegen, dann entstehen keine Kosten.'),
        h('li', {}, 'Den Schlüssel hier einfügen.')),
      h('form', { noValidate: true, onsubmit: (event: Event) => void submit(event) },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'key' }, 'Schlüssel'), input), status, save),
      h('ul', { className: 'muted' },
        h('li', {}, 'Der Schlüssel bleibt auf diesem Gerät und kommt nicht in die Sicherung. Gib ihn nicht weiter.'),
        h('li', {}, 'Nur das Foto geht an Google, ohne Ortsangabe. Tagebuch und Körperdaten nicht. Fotografiere keine Gesichter oder Unterlagen mit.'),
        h('li', {}, 'Es gelten die ', h('a', { href: 'https://ai.google.dev/gemini-api/terms', target: '_blank', rel: 'noreferrer' }, 'Bedingungen von Google'), '. Google kann das Gratis-Angebot jederzeit ändern.')),
      saved && confirmButton('Schlüssel entfernen', 'Wirklich entfernen?', () => { removeKey(); refresh() })),
  }
}
