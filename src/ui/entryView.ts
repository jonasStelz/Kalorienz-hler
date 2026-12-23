import { isDay } from '../core/dates'
import { scale } from '../core/totals'
import { db, MEALS } from '../data/db'
import { button, choice, h, numberInput, readNumber } from './dom'
import { formatAmount, header, MEAL_LABELS, nutrientTable } from './labels'
import { back, type View } from './router'

/** Changes or removes one diary entry. Its nutrition values are the ones from when it was added. */
export async function entryView(id: string): Promise<View> {
  const entry = await db.entries.get(id)
  if (!entry) return { element: h('main', {}, header('Eintrag gelöscht', back)) }
  let { meal } = entry
  const result = h('div', { 'aria-live': 'polite' })
  const maximum = entry.unit === 'portion' ? 100 : 10_000
  const update = () => {
    const value = readNumber(amount, 0, maximum)
    save.disabled = !value
    result.replaceChildren(value ? nutrientTable(`In ${formatAmount(value, entry.unit)}`, scale(entry.per, entry.unit, value)) : '')
  }
  const amount = numberInput('amount', entry.amount, { oninput: update })
  const date = h('input', { id: 'date', type: 'date', value: entry.date })
  const save = button('Speichern', async () => {
    const value = readNumber(amount, 0, maximum)
    if (!value) return
    if (!isDay(date.value)) return date.focus()
    await db.entries.update(id, { amount: value, meal, date: date.value })
    back()
  }, 'primary')
  update()
  return {
    element: h('main', {}, header(entry.name, back), entry.estimated && h('p', { className: 'muted' }, 'Nach einem Foto geschätzt.'),
      h('section', { className: 'amount' }, h('label', { htmlFor: 'amount' }, 'Menge'),
        h('div', { className: 'amount-row' }, amount, h('span', {}, entry.unit === 'portion' ? 'Portionen' : entry.unit)), result,
        choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), meal, (value) => { meal = value }),
        h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), date), save),
      h('div', { className: 'stack' }, button('Eintrag löschen', () => void db.entries.delete(id).then(back), 'quiet'))),
  }
}
