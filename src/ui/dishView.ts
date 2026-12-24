import { isDay } from '../core/dates'
import { drinkUnit } from '../core/drinks'
import { addUp } from '../core/totals'
import { db, MEALS, type Entry } from '../data/db'
import { entryNutrients } from '../data/days'
import { choice, confirmButton, h } from './dom'
import { entryView } from './entryView'
import { formatAmount, formatNutrient, formatTotal, header, MEAL_LABELS, totalsTable } from './labels'
import { back, open, type View } from './router'

/** A dish from a photo with its parts. Changes are saved at once and apply to all parts. */
export async function dishView(date: string, id: string): Promise<View> {
  let day = date
  const load = async () => (await db.entries.where('date').equals(day).toArray()).filter((entry) => entry.dish?.id === id).sort((a, b) => a.createdAt - b.createdAt)
  const parts = await load()
  const [first] = parts
  if (!first) return { element: h('main', {}, header('Gericht gelöscht', back)) }
  const ids = parts.map((entry) => entry.id)
  const change = (values: Partial<Entry>) => void db.entries.where('id').anyOf(ids).modify(values)
  const totals = addUp(parts.map(entryNutrients))

  const top = header(first.dish!.name, back)
  const name = h('input', { id: 'name', value: first.dish!.name, autocomplete: 'off', maxLength: 200, oninput: () => {
    const value = name.value.trim()
    if (!value) return
    top.querySelector('h1')!.textContent = value
    change({ dish: { id, name: value } })
  } })
  const when = h('input', { id: 'date', type: 'date', value: day, onchange: () => {
    if (!isDay(when.value)) return
    day = when.value
    change({ date: day })
  } })
  return {
    element: h('main', {}, top,
      h('p', { className: 'hero' }, formatTotal('kcal', totals.kcal), h('small', {}, ' geschätzt')),
      h('section', { className: 'card' }, h('h2', {}, 'Bestandteile'),
        h('ul', { className: 'products' }, ...parts.map((entry) => h('li', {},
          h('button', { type: 'button', onclick: () => open(() => entryView(entry.id)) },
            h('span', {}, entry.name, h('small', {}, formatAmount(entry.amount, drinkUnit(entry)))),
            h('span', { className: 'kcal' }, formatNutrient('kcal', entryNutrients(entry).kcal))))))),
      h('section', { className: 'card' },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Name'), name),
        choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), first.meal, (meal) => change({ meal })),
        h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), when)),
      h('section', { className: 'card' }, totalsTable('Alle Nährwerte', totals)),
      h('div', { className: 'stack' }, confirmButton('Gericht löschen', 'Wirklich löschen?', () => void db.entries.bulkDelete(ids).then(back)))),
  }
}
