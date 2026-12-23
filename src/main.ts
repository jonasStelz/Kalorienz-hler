import { registerSW } from 'virtual:pwa-register'
import { parseCode } from './core/gtin'
import { emptyNutrients, type Nutrients } from './core/nutrition'
import { db, log, type Product } from './data/db'
import { lookUpProduct } from './data/openFoodFacts'
import type { LabelReading } from './ocr/parseLabel'
import { diagnosticsView } from './ui/diagnosticsView'
import { h } from './ui/dom'
import { editView, type Draft } from './ui/editView'
import { labelView } from './ui/labelView'
import { formatNutrient, header } from './ui/labels'
import { failureView, loadingView } from './ui/lookupView'
import { productView } from './ui/productView'
import { back, open, replace, startRouter, type View } from './ui/router'
import { scanView } from './ui/scanView'
import './style.css'

const CODE_ERRORS = {
  format: 'Bitte nur Ziffern eingeben.',
  length: 'Die Nummer muss 8, 12 oder 13 Ziffern haben.',
  checksum: 'Die Prüfziffer passt nicht. Bitte die Nummer noch einmal vergleichen.',
}

const blank = (code: string): Product => ({
  code, name: '', brand: '', basis: 'g', nutrients: emptyNutrients(), source: 'manual', edited: false, notes: [], lastAmount: null, savedAt: Date.now(),
})

/** Local first, then online. A saved product never needs the network again. */
async function showProduct(code: string): Promise<View> {
  const saved = await db.products.get(code)
  if (!saved) return onlineView(code)
  return productView(saved, {
    edit: () => open(() => editView(saved, back)),
    photo: () => openLabel(saved, back),
    refresh: () => replace(() => onlineView(code)),
  })
}

/** Shows a waiting view and replaces it with the product or the reason why there is none. */
function onlineView(code: string): View {
  let left = false
  void (async () => {
    const result = await lookUpProduct(code)
    void log(`Online ${code}: ${result.status}${result.status === 'found' ? ` ${result.product.name} ${JSON.stringify(result.product.nutrients)}` : ''}`)
    if (left) return
    const previous = await db.products.get(code)
    if (result.status === 'found') {
      await db.products.put({ ...blank(code), ...result.product, source: 'off', lastAmount: previous?.lastAmount ?? null })
      if (!left) replace(() => showProduct(code))
      return
    }
    const product = previous ?? blank(code)
    let savedByHand = false
    const onSaved = () => { savedByHand = true; back() }
    replace(() => (savedByHand ? showProduct(code) : failureView(code, result, {
      retry: () => replace(() => onlineView(code)),
      photo: () => openLabel(product, onSaved),
      manual: () => open(() => editView(product, onSaved)),
    })))
  })()
  return { ...loadingView(code), leave: () => { left = true } }
}

function openLabel(product: Product, onSaved: () => void): void {
  open(() => labelView(
    (reading) => replace(() => editView(mergeReading(product, reading), onSaved)),
    () => replace(() => editView(product, onSaved)),
  ))
}

function mergeReading(product: Product, reading: LabelReading): Draft {
  // The label is the better source, but an unread value must not erase a known one.
  const nutrients = { ...product.nutrients } as Nutrients
  for (const key of Object.keys(nutrients) as (keyof Nutrients)[]) nutrients[key] = reading.nutrients[key] ?? nutrients[key]
  const hint = [
    'Vergleiche jeden Wert mit der Packung.',
    reading.basisFound ? '' : 'Die Angabe „100 g“ oder „100 ml“ wurde nicht gelesen. Achte darauf, dass die Werte nicht pro Portion gelten.',
    ...reading.notes,
  ].filter(Boolean).join(' ')
  return { ...product, nutrients, basis: reading.basisFound ? reading.basis : product.basis, source: product.source === 'off' ? 'off' : 'label', check: reading.uncertain, hint }
}

async function homeView(): Promise<View> {
  const products = await db.products.orderBy('savedAt').reverse().limit(200).toArray()
  const error = h('p', { className: 'error', role: 'alert' })
  const number = h('input', { id: 'code', inputMode: 'numeric', autocomplete: 'off', placeholder: '8, 12 oder 13 Ziffern' })
  const submit = (event: Event) => {
    event.preventDefault()
    const parsed = parseCode(number.value)
    if (!parsed.ok) return void (error.textContent = CODE_ERRORS[parsed.reason])
    void log(`Eingetippt ${parsed.key} (${parsed.kind})`)
    open(() => showProduct(parsed.key))
  }
  return {
    element: h('main', {}, header('Kalorientracker'),
      h('button', { type: 'button', className: 'primary scan-button', onclick: () => open(() => scanView((hit) => replace(() => showProduct(hit.key)))) }, 'Strichcode scannen'),
      h('form', { className: 'code-form', onsubmit: submit, noValidate: true },
        h('label', { htmlFor: 'code' }, 'Nummer eintippen'), h('div', { className: 'row' }, number, h('button', { type: 'submit' }, 'Suchen')), error),
      h('h2', {}, 'Am Gerät gespeichert'),
      products.length === 0
        ? h('p', { className: 'muted' }, 'Noch nichts. Gescannte Produkte erscheinen hier und gehen dann auch ohne Internet.')
        : h('ul', { className: 'products' }, ...products.map((product) => h('li', {},
          h('button', { type: 'button', onclick: () => open(() => showProduct(product.code)) },
            h('span', {}, product.name || product.code, product.brand && h('small', {}, product.brand)),
            h('span', { className: 'kcal' }, formatNutrient('kcal', product.nutrients.kcal), h('small', {}, `je 100 ${product.basis}`)))))),
      h('button', { type: 'button', className: 'quiet', onclick: () => open(diagnosticsView) }, 'Test und Diagnose'),
      h('footer', {}, 'Produktdaten: ', h('a', { href: 'https://world.openfoodfacts.org', target: '_blank', rel: 'noreferrer' }, 'Open Food Facts'),
        ', Lizenz ', h('a', { href: 'https://opendatacommons.org/licenses/odbl/1-0/', target: '_blank', rel: 'noreferrer' }, 'ODbL'),
        '. Von Freiwilligen erfasst, ohne Gewähr.')),
  }
}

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
startRouter(homeView)
