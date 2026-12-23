import { db, log } from '../data/db'
import { CLIENT_ID, lookUpProduct } from '../data/openFoodFacts'
import { failureText } from './lookupView'
import { h } from './dom'
import { header } from './labels'
import { back, type View } from './router'

const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

async function offlineReady(): Promise<boolean> {
  if (!('caches' in window)) return false
  // Every file the scanner and text recognition need without a connection.
  const needed = ['zxing_reader', 'ocr/worker.min.js', 'ocr/core-simd.js', 'ocr/deu.traineddata.gz', 'bls.json']
  const urls: string[] = []
  for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) urls.push(request.url)
  return needed.every((part) => urls.some((url) => url.includes(part)))
}

export async function diagnosticsView(): Promise<View> {
  const entries = await db.log.orderBy('id').reverse().limit(300).toArray()
  const facts: [string, string][] = [
    ['Version', CLIENT_ID],
    ['Als App installiert', isInstalled() ? 'ja' : 'nein, läuft im Browser'],
    ['Offline bereit', (await offlineReady()) ? 'ja' : 'noch nicht, bitte mit Internet offen lassen'],
    ['Speicher geschützt', (await navigator.storage?.persisted?.()) ? 'ja' : 'nicht zugesichert'],
    ['Gespeicherte Produkte', String(await db.products.count())],
  ]
  const result = h('p', { role: 'status' })
  const test = async () => {
    result.textContent = 'Test läuft …'
    const outcome = await lookUpProduct('3017620422003')
    result.textContent = outcome.status === 'found' ? `Verbindung geht. Geladen: ${outcome.product.name}.` : `Verbindung geht nicht. ${failureText(outcome).join(': ')}`
    void log(`Verbindungstest: ${outcome.status}`)
  }
  const report = [...facts.map(([key, value]) => `${key}: ${value}`), `Browser: ${navigator.userAgent}`, '',
    ...entries.map((entry) => `${new Date(entry.at).toLocaleString('de-DE')} ${entry.text}`)].join('\n')
  const output = h('textarea', { readOnly: true, rows: 10, value: report, 'aria-label': 'Testprotokoll' })
  const copied = h('p', { role: 'status' })
  const copy = async () => {
    try { await navigator.clipboard.writeText(report); copied.textContent = 'Kopiert.' }
    catch { output.select(); copied.textContent = 'Bitte den markierten Text von Hand kopieren.' }
  }

  return {
    element: h('main', {}, header('Test und Diagnose', back),
      h('dl', {}, ...facts.flatMap(([key, value]) => [h('dt', {}, key), h('dd', {}, value)])),
      h('button', { type: 'button', className: 'primary', onclick: () => void test() }, 'Verbindung testen'), result,
      h('h2', {}, 'Testprotokoll'), h('p', { className: 'muted' }, 'Bleibt am Gerät, bis du es kopierst.'), output,
      h('div', { className: 'stack' },
        h('button', { type: 'button', onclick: () => void copy() }, 'Protokoll kopieren'), copied,
        h('button', { type: 'button', className: 'quiet', onclick: async () => { await db.log.clear(); back() } }, 'Protokoll leeren'))),
  }
}
