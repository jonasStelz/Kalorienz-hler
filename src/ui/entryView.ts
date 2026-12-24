import { isDay } from '../core/dates'
import { scale } from '../core/totals'
import { correctionOf, guessOf } from '../data/corrections'
import { db, MEALS } from '../data/db'
import { button, choice, h, iconButton, numberInput, readNumber, toInput } from './dom'
import { icon } from './icons'
import { formatAmount, header, MEAL_LABELS, nutrientSummary, nutrientTable } from './labels'
import { back, type View } from './router'
import { showLearned } from './toast'

/** Changes or removes one diary entry. Its nutrition values are the ones from when it was added. */
export async function entryView(id: string): Promise<View> {
  const entry = await db.entries.get(id)
  if (!entry) return { element: h('main', {}, header('Eintrag gelöscht', back)) }
  let { meal } = entry
  const result = h('div', { 'aria-live': 'polite' })
  const table = h('section', { className: 'card' })
  const maximum = entry.unit === 'portion' ? 100 : 10_000
  const update = () => {
    const value = readNumber(amount, 0, maximum)
    save.disabled = !value
    result.replaceChildren(value ? nutrientSummary(scale(entry.per, entry.unit, value), ` in ${formatAmount(value, entry.unit)}`) : '')
    table.replaceChildren(value ? nutrientTable('Alle Nährwerte', scale(entry.per, entry.unit, value)) : '')
  }
  const amount = numberInput('amount', entry.amount, { 'aria-label': 'Menge', oninput: update })
  const date = h('input', { id: 'date', type: 'date', value: entry.date })
  const save = button('Speichern', async () => {
    const value = readNumber(amount, 0, maximum)
    if (!value) return
    if (!isDay(date.value)) return date.focus()
    const guess = guessOf(entry)
    await db.entries.update(id, { amount: value, meal, date: date.value, ...(entry.estimated && { guess }) })
    back()
    if (value !== entry.amount && correctionOf({ ...entry, amount: value, guess })) showLearned([id])
  }, 'primary')
  const step = (direction: 1 | -1) => {
    const by = direction * (entry.unit === 'portion' ? 0.5 : 10)
    amount.value = toInput(Math.min(maximum, Math.max(0, (readNumber(amount, 0, maximum) ?? 0) + by)))
    update()
  }
  update()
  return {
    element: h('main', {}, header(entry.name, back), entry.estimated && h('p', { className: 'muted' }, 'Geschätzt. Menge falsch? Hier ändern.'),
      h('section', { className: 'amount' }, result,
        h('div', { className: 'stepper' },
          h('button', { type: 'button', className: 'round', 'aria-label': 'Weniger', onclick: () => step(-1) }, icon('minus')),
          h('label', {}, amount, h('span', {}, entry.unit === 'portion' ? 'Portionen' : entry.unit)),
          h('button', { type: 'button', className: 'round', 'aria-label': 'Mehr', onclick: () => step(1) }, icon('plus'))),
        choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), meal, (value) => { meal = value }),
        h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), date)),
      h('div', { className: 'dock' }, save), table,
      h('div', { className: 'stack' }, iconButton('trash', 'Löschen', () => void db.entries.delete(id).then(back)))),
  }
}
