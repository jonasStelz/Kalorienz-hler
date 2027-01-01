import { caffeineOf } from '../core/caffeine'
import { isDay } from '../core/dates'
import { drinkUnit, isWater } from '../core/drinks'
import { scale } from '../core/totals'
import { correctionOf, fullAmount, guessOf } from '../data/corrections'
import { db, MEALS } from '../data/db'
import { button, choice, formatNumber, h, iconButton, numberInput, readNumber, toInput } from './dom'
import { icon } from './icons'
import { formatAmount, header, MEAL_LABELS, nutrientSummary, nutrientTable } from './labels'
import { back, type View } from './router'
import { shareButtons } from './shareButtons'
import { showLearned } from './toast'

/** Changes or removes one diary entry. Its nutrition values are the ones from when it was added. */
export async function entryView(id: string): Promise<View> {
  const entry = await db.entries.get(id)
  if (!entry) return { element: h('main', {}, header('Eintrag gelöscht', back)) }
  let { meal, share = 1 } = entry
  const unit = drinkUnit(entry)
  const result = h('div', { 'aria-live': 'polite' })
  const caffeine = h('p', { className: 'caffeine-note' })
  const table = h('section', { className: 'card' })
  const maximum = unit === 'portion' ? 100 : 10_000
  const update = () => {
    const value = readNumber(amount, 0, maximum)
    save.disabled = !value
    result.replaceChildren(value ? nutrientSummary(scale(entry.per, unit, value), ` in ${formatAmount(value, unit)}`) : '')
    const mg = value ? caffeineOf({ ...entry, amount: value }) : 0
    caffeine.hidden = mg === 0
    caffeine.replaceChildren(icon('coffee'), `ca. ${formatNumber(mg, 0)} mg Koffein`)
    table.replaceChildren(value ? nutrientTable('Alle Nährwerte', scale(entry.per, unit, value)) : '')
  }
  const amount = numberInput('amount', entry.amount, { 'aria-label': 'Menge', oninput: update })
  const date = h('input', { id: 'date', type: 'date', value: entry.date })
  const save = button('Speichern', async () => {
    const value = readNumber(amount, 0, maximum)
    if (!value) return
    if (!isDay(date.value)) return date.focus()
    const guess = guessOf(entry)
    const changed = { ...entry, amount: value, guess, share }
    await db.entries.update(id, { amount: value, meal, date: date.value, ...(entry.estimated && { guess, share }) })
    back()
    if (Math.abs(fullAmount(changed) - fullAmount(entry)) > 0.01 && correctionOf(changed)) showLearned([id])
  }, 'primary')
  const step = (direction: 1 | -1) => {
    const by = direction * (unit === 'portion' ? 0.5 : 10)
    amount.value = toInput(Math.min(maximum, Math.max(0, (readNumber(amount, 0, maximum) ?? 0) + by)))
    update()
  }
  // The parts of a dish are changed together, see dishView.
  const shares = entry.estimated && !entry.dish && shareButtons(share, (chosen) => {
    amount.value = toInput(Math.min(maximum, ((readNumber(amount, 0, maximum) || entry.amount) / share) * chosen))
    share = chosen
    update()
  }).element
  update()
  return {
    element: h('main', {}, header(entry.name, back), entry.estimated && h('p', { className: 'muted' }, 'Geschätzt. Menge falsch? Hier ändern.'),
      h('section', { className: 'amount' }, result,
        h('div', { className: 'stepper' },
          h('button', { type: 'button', className: 'round', 'aria-label': 'Weniger', onclick: () => step(-1) }, icon('minus')),
          h('label', {}, amount, h('span', {}, unit === 'portion' ? 'Portionen' : unit)),
          h('button', { type: 'button', className: 'round', 'aria-label': 'Mehr', onclick: () => step(1) }, icon('plus'))),
        shares,
        isWater(entry) && h('p', { className: 'counts-as-water' }, icon('drop'), 'Zählt als Wasser'),
        caffeine,
        !entry.dish && choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), meal, (value) => { meal = value }),
        // The parts of a dish move together, see dishView.
        !entry.dish && h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), date)),
      h('div', { className: 'dock' }, save), table,
      h('div', { className: 'stack' }, iconButton('trash', 'Löschen', () => void db.entries.delete(id).then(back)))),
  }
}
