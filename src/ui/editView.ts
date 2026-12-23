import { findIssues, NUTRIENT_LABELS, NUTRIENTS, parseDecimal, type Basis, type Nutrient, type Nutrients } from '../core/nutrition'
import { db, type Product } from '../data/db'
import { formatNumber, h } from './dom'
import { header, issueBox } from './labels'
import { back, type View } from './router'

export interface Draft extends Product {
  /** Fields to look at first, e.g. uncertain OCR results. */
  check?: Nutrient[]
  hint?: string
}

/** Every value is confirmed or corrected here before it is stored. */
export function editView(draft: Draft, onSaved: () => void): View {
  const inputs = {} as Record<Nutrient, HTMLInputElement>
  let basis: Basis = draft.basis
  const problems = h('div')
  const error = h('p', { className: 'error', role: 'alert' })
  const name = h('input', { id: 'name', value: draft.name, autocomplete: 'off', required: true })
  const brand = h('input', { id: 'brand', value: draft.brand, autocomplete: 'off' })

  const readForm = (): Nutrients | null => {
    const values = {} as Nutrients
    let valid = true
    for (const key of NUTRIENTS) {
      const value = parseDecimal(inputs[key].value)
      const bad = Number.isNaN(value)
      inputs[key].setAttribute('aria-invalid', String(bad))
      if (bad) valid = false
      values[key] = value
    }
    return valid ? values : null
  }
  const refresh = () => {
    const values = readForm()
    problems.replaceChildren(...[values && issueBox(findIssues(values, basis))].filter((node) => node !== null))
  }

  const fields = NUTRIENTS.map((key) => {
    const value = draft.nutrients[key]
    inputs[key] = h('input', {
      id: key, inputMode: 'decimal', autocomplete: 'off', placeholder: 'unbekannt', oninput: refresh,
      value: value === null ? '' : formatNumber(value, 3).replace(/\./g, ''),
    })
    const check = draft.check?.includes(key)
    return h('div', { className: `field${check ? ' check' : ''}` },
      h('label', { htmlFor: key }, NUTRIENT_LABELS[key], check && h('small', {}, ' unsicher gelesen')),
      inputs[key], h('span', {}, key === 'kcal' ? 'kcal' : 'g'))
  })

  const kj = h('button', { type: 'button', className: 'quiet', onclick: () => {
    const value = parseDecimal(inputs.kcal.value)
    if (value === null || Number.isNaN(value)) return
    inputs.kcal.value = String(Math.round(value / 4.184))
    refresh()
  } }, 'Eingegebener Wert ist kJ: umrechnen')

  const basisChoice = h('fieldset', { className: 'choice' }, h('legend', {}, 'Werte gelten für'),
    ...(['g', 'ml'] as const).map((unit) => h('label', {},
      h('input', { type: 'radio', name: 'basis', checked: basis === unit, onchange: () => { basis = unit; refresh() } }), `100 ${unit}`)))

  const save = async (event: Event) => {
    event.preventDefault()
    const nutrients = readForm()
    if (!nutrients) return void (error.textContent = 'Bitte nur Zahlen eingeben, zum Beispiel 12,5. Leer bedeutet unbekannt.')
    if (!name.value.trim()) { error.textContent = 'Bitte einen Namen eingeben.'; return name.focus() }
    const { check: _check, hint: _hint, ...product } = draft
    try {
      await db.products.put({ ...product, name: name.value.trim(), brand: brand.value.trim(), basis, nutrients, edited: true, notes: [], savedAt: Date.now() })
    } catch (reason) {
      return void (error.textContent = `Speichern fehlgeschlagen: ${String(reason)}`)
    }
    onSaved()
  }

  refresh()
  return {
    element: h('main', {}, header('Werte bestätigen', back),
      draft.hint && h('p', { className: 'notice' }, draft.hint),
      h('form', { onsubmit: (event: Event) => void save(event), noValidate: true },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Name'), name),
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'brand' }, 'Marke (freiwillig)'), brand),
        basisChoice, ...fields, kj, problems,
        h('p', { className: 'muted' }, 'Leere Felder werden als „unbekannt“ gespeichert, nicht als 0.'),
        error, h('button', { className: 'primary', type: 'submit' }, 'Bestätigen und speichern'))),
  }
}
