import { isDay } from '../core/dates'
import { drinkUnit } from '../core/drinks'
import { addUp } from '../core/totals'
import { db, MEALS, type Entry } from '../data/db'
import { entryNutrients } from '../data/days'
import { setShare, withShare } from '../data/corrections'
import { choice, confirmButton, h, numberInput, readNumber, toInput } from './dom'
import { entryView } from './entryView'
import { icon } from './icons'
import { formatAmount, formatNutrient, formatTotal, header, MEAL_LABELS, totalsTable } from './labels'
import { back, open, type View } from './router'
import { shareButtons } from './shareButtons'

const MAX_SHARE = 10

/** A dish from a photo with its parts. Changes are saved at once and apply to all parts. */
export async function dishView(date: string, id: string): Promise<View> {
  let day = date
  const load = async () => (await db.entries.where('date').equals(day).toArray()).filter((entry) => entry.dish?.id === id).sort((a, b) => a.createdAt - b.createdAt)
  let parts = await load()
  const [first] = parts
  if (!first) return { element: h('main', {}, header('Gericht gelöscht', back)) }
  const ids = parts.map((entry) => entry.id)
  const change = (values: Partial<Entry>) => void db.entries.where('id').anyOf(ids).modify(values)

  const energy = h('p', { className: 'hero', 'aria-live': 'polite' })
  const list = h('ul', { className: 'products' })
  const table = h('section', { className: 'card' })
  const show = () => {
    const totals = addUp(parts.map(entryNutrients))
    energy.replaceChildren(formatTotal('kcal', totals.kcal), h('small', {}, ' geschätzt'))
    list.replaceChildren(...parts.map((entry) => h('li', {},
      h('button', { type: 'button', onclick: () => open(() => entryView(entry.id)) },
        h('span', {}, entry.name, h('small', {}, formatAmount(entry.amount, drinkUnit(entry)))),
        h('span', { className: 'kcal' }, formatNutrient('kcal', entryNutrients(entry).kcal))))))
    table.replaceChildren(totalsTable('Alle Nährwerte', totals))
  }
  show()

  // How much of the dish was eaten, from half a plate to a second helping.
  const eat = (share: number) => {
    shares.show(share)
    parts = parts.map((entry) => withShare(entry, share))
    void setShare(ids, share)
    show()
  }
  const choose = (share: number) => { amount.value = toInput(share, 2); readNumber(amount, 0, MAX_SHARE); eat(share) }
  const shares = shareButtons(first.share ?? 1, choose)
  const amount = numberInput('share', null, { 'aria-label': 'Gegessene Portionen', value: toInput(first.share ?? 1, 2), oninput: () => {
    const value = readNumber(amount, 0, MAX_SHARE)
    if (value) eat(value)
  } })
  const step = (by: number) => {
    const value = (parts[0]!.share ?? 1) + by
    if (value > 0.001 && value <= MAX_SHARE) choose(value)
  }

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
      energy,
      h('section', { className: 'card' }, h('h2', {}, 'Gegessen'),
        h('div', { className: 'stepper' },
          h('button', { type: 'button', className: 'round', 'aria-label': 'Weniger', onclick: () => step(-0.25) }, icon('minus')),
          h('label', {}, amount, h('span', {}, 'Port.')),
          h('button', { type: 'button', className: 'round', 'aria-label': 'Mehr', onclick: () => step(0.25) }, icon('plus'))),
        shares.element),
      h('section', { className: 'card' }, h('h2', {}, 'Bestandteile'), list),
      h('section', { className: 'card' },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Name'), name),
        choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), first.meal, (meal) => change({ meal })),
        h('div', { className: 'date-row' }, h('label', { htmlFor: 'date' }, 'Tag'), when)),
      table,
      h('div', { className: 'stack' }, confirmButton('Gericht löschen', 'Wirklich löschen?', () => void db.entries.bulkDelete(ids).then(back)))),
  }
}
