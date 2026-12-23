import { dayTitle, type Day } from '../core/dates'
import { db, newId, type Activity } from '../data/db'
import { button, field, h, numberInput, readNumber } from './dom'
import { header } from './labels'
import { back, type View } from './router'

export async function activityView(day: Day, activity?: Activity): Promise<View> {
  const known = [...new Set((await db.activities.orderBy('date').reverse().limit(100).toArray()).map((item) => item.name))].slice(0, 8)
  const name = h('input', { id: 'name', value: activity?.name ?? '', autocomplete: 'off', placeholder: 'z. B. Laufen', maxLength: 80 })
  const minutes = numberInput('minutes', activity?.minutes)
  const kcal = numberInput('kcal', activity?.kcal, { placeholder: 'unbekannt' })
  const save = async (event: Event) => {
    event.preventDefault()
    const values = [readNumber(minutes, 0, 1440), readNumber(kcal, 0, 10_000)] as const
    if (!name.value.trim()) return name.focus()
    if (values[0] === undefined || values[1] === undefined) return
    await db.activities.put({ id: activity?.id ?? newId(), date: day, name: name.value.trim(), minutes: values[0], kcal: values[1] })
    back()
  }
  return {
    element: h('main', {}, header('Aktivität', back), h('p', { className: 'muted' }, dayTitle(day)),
      h('form', { noValidate: true, onsubmit: (event: Event) => void save(event) },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Was hast du gemacht?'), name),
        h('div', { className: 'chips' }, ...known.map((text) => button(text, () => { name.value = text }))),
        field('Dauer', minutes, 'min'), field('Verbrauch', kcal, 'kcal'),
        h('p', { className: 'muted' }, 'Den Verbrauch kannst du von Uhr oder Trainingsgerät übernehmen oder leer lassen.'),
        h('button', { type: 'submit', className: 'primary' }, 'Speichern')),
      activity && h('div', { className: 'stack' }, button('Aktivität löschen', () => void db.activities.delete(activity.id).then(back), 'quiet'))),
  }
}
