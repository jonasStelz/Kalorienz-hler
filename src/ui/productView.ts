import { isInStoreCode } from '../core/gtin'
import { findIssues, forAmount, missingNutrients, NUTRIENT_LABELS, NUTRIENTS, parseDecimal } from '../core/nutrition'
import { db, type Product } from '../data/db'
import { h } from './dom'
import { header, issueBox, nutrientTable, SOURCE_LABELS } from './labels'
import { back, type View } from './router'

export interface ProductActions { edit(): void; photo(): void; refresh(): void }

export function productView(product: Product, actions: ProductActions): View {
  const issues = findIssues(product.nutrients, product.basis, product)
  const missing = missingNutrients(product.nutrients)
  const empty = missing.length === NUTRIENTS.length
  const result = h('div', { 'aria-live': 'polite' })
  const amount = h('input', {
    id: 'amount', inputMode: 'decimal', autocomplete: 'off', placeholder: '100',
    value: product.lastAmount === null ? '' : String(product.lastAmount).replace('.', ','),
    oninput: () => update(true),
  })

  function update(store: boolean): void {
    const value = parseDecimal(amount.value)
    if (value === null || Number.isNaN(value) || value > 10_000) {
      result.replaceChildren(h('p', { className: 'muted' }, value === null ? 'Gib die Menge ein.' : 'Bitte eine Menge bis 10.000 eingeben.'))
      return
    }
    result.replaceChildren(nutrientTable(`In ${amount.value.trim()} ${product.basis}`, forAmount(product.nutrients, value)))
    if (store) void db.products.update(product.code, { lastAmount: value })
  }
  update(false)

  const remove = async () => {
    await db.products.delete(product.code)
    back()
  }

  return {
    element: h('main', {}, header(product.name || 'Ohne Namen', back),
      h('p', { className: 'muted' }, [product.brand, product.code].filter(Boolean).join(' · ')),
      isInStoreCode(product.code) && h('p', { className: 'notice' }, 'Diese Nummer vergibt der Markt selbst, oft mit eingerechnetem Gewicht. Prüfe, ob das Produkt stimmt.'),
      empty && h('div', { className: 'notice warn' },
        h('strong', {}, 'Noch keine Nährwerte'),
        h('p', {}, product.source === 'off'
          ? 'Open Food Facts kennt dieses Produkt, aber dort hat noch niemand die Nährwerte eingetragen. Übernimm sie einmal von der Packung, danach sind sie gespeichert.'
          : 'Übernimm die Werte einmal von der Packung, danach sind sie gespeichert.'),
        h('div', { className: 'stack' },
          h('button', { type: 'button', className: 'primary', onclick: actions.photo }, 'Tabelle fotografieren'),
          h('button', { type: 'button', onclick: actions.edit }, 'Werte eintippen'))),
      !empty && missing.length > 0 && h('div', { className: 'notice warn' },
        h('strong', {}, 'Angaben fehlen'), h('p', {}, `Unbekannt: ${missing.map((key) => NUTRIENT_LABELS[key].replace('davon ', '')).join(', ')}.`),
        h('button', { type: 'button', onclick: actions.photo }, 'Tabelle fotografieren')),
      issueBox(issues),
      !empty && h('section', { className: 'amount' }, h('label', { htmlFor: 'amount' }, 'Menge'), h('div', { className: 'amount-row' }, amount, h('span', {}, product.basis)), result),
      !empty && nutrientTable(`Je 100 ${product.basis}`, product.nutrients, issues),
      ...product.notes.map((note) => h('p', { className: 'muted' }, note)),
      h('p', { className: 'muted' }, `Quelle: ${SOURCE_LABELS[product.source]}${product.edited && product.source === 'off' ? ', von dir geändert' : ''}. Am Gerät gespeichert.`),
      h('div', { className: 'stack' },
        !empty && h('button', { type: 'button', onclick: actions.edit }, 'Werte ändern'),
        missing.length === 0 && h('button', { type: 'button', onclick: actions.photo }, 'Tabelle fotografieren'),
        h('button', { type: 'button', className: 'quiet', onclick: actions.refresh }, product.edited ? 'Online-Werte laden (ersetzt deine Änderungen)' : 'Online-Werte neu laden'),
        h('button', { type: 'button', className: 'quiet', onclick: () => void remove() }, 'Vom Gerät löschen'))),
  }
}
