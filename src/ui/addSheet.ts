import { dayTitle, type Day } from '../core/dates'
import { db, MEALS, newId, type Meal } from '../data/db'
import { activityView } from './activityView'
import { addView } from './addView'
import { coffeeTiles } from './coffee'
import { choice, formatNumber, h, iconButton, numberInput, readNumber, toInput } from './dom'
import { openScanner } from './flow'
import { icon, type IconName } from './icons'
import { MEAL_LABELS } from './labels'
import { mealPhotoView } from './mealPhotoView'
import { mealTextView } from './mealTextView'
import { closeSheet, depth, open, openSheet, refresh } from './router'
import { openStats } from './statsView'
import { mealByTime } from './target'

/** Everything that can be recorded, reachable from every main view. */
export function openAddSheet(day: Day): void {
  let meal: Meal = mealByTime()
  const target = () => ({ kind: 'diary' as const, date: day, meal, depth: depth() })
  const tile = (name: IconName, label: string, action: () => void, className = '') =>
    h('button', { type: 'button', className: `tile ${className}`, onclick: action }, h('span', {}, icon(name)), label)
  openSheet(`Eintragen, ${dayTitle(day)}`,
    choice('Mahlzeit', MEALS.map((key) => [key, MEAL_LABELS[key]]), meal, (value) => { meal = value }),
    h('div', { className: 'tile-row' },
      tile('barcode', 'Strichcode', () => openScanner(target()), 'strong'),
      tile('search', 'Suchen', () => { const next = target(); open(() => addView(next)) }, 'strong'),
      tile('camera', 'Foto', () => { const next = target(); const draft = { text: '', photo: null }; open(() => mealPhotoView(next, draft)) }, 'strong'),
      tile('speech', 'Text', () => { const next = target(); const draft = { text: '' }; open(() => mealTextView(next, draft)) }, 'strong')),
    h('div', { className: 'tile-row' },
      tile('drop', 'Wasser', () => openWaterSheet(day), 'water'),
      tile('coffee', 'Kaffee', () => openSheet('Kaffee', coffeeTiles(day, () => meal, () => closeSheet(refresh))), 'coffee'),
      tile('scale', 'Gewicht', () => void openWeightSheet(day)),
      tile('flame', 'Sport', () => open(() => activityView(day)))))
}

const addWater = async (day: Day, ml: number) => { await db.water.add({ id: newId(), date: day, ml, at: Date.now() }) }

export function openWaterSheet(day: Day): void {
  const add = (ml: number) => void addWater(day, ml).then(() => closeSheet(refresh))
  const own = numberInput('water', null, { placeholder: 'andere Menge in ml', 'aria-label': 'Andere Menge in ml' })
  openSheet('Wasser',
    h('div', { className: 'tile-row' }, ...[200, 300, 500, 750].map((ml) => h('button', { type: 'button', className: 'tile water', onclick: () => add(ml) }, h('strong', {}, String(ml)), 'ml'))),
    h('form', { className: 'row', noValidate: true, onsubmit: (event: Event) => {
      event.preventDefault()
      const ml = readNumber(own, 1, 5000)
      if (ml) add(ml)
    } }, own, h('button', { type: 'submit' }, 'Hinzufügen')))
}

interface NumberSheet { title: string; unit: string; value: number | null; saved: boolean; min: number; max: number; step: number; digits: number; store(value: number): Promise<unknown>; remove(): Promise<unknown>; /** Opens the values over time. */ history(): void }

/** One large number with plus and minus. */
function openNumberSheet({ title, unit, value, saved, min, max, step, digits, store, remove, history }: NumberSheet): void {
  const error = h('p', { className: 'error', role: 'alert' })
  const input = numberInput('number', value, { 'aria-label': title, enterKeyHint: 'done', inputMode: digits === 0 ? 'numeric' : 'decimal' })
  const change = (by: number) => {
    const current = readNumber(input, min, max) ?? min
    input.value = toInput(Math.min(max, Math.max(min, current + by)), digits)
  }
  openSheet(title, h('form', { noValidate: true, onsubmit: async (event: Event) => {
    event.preventDefault()
    const next = readNumber(input, min, max)
    if (next === undefined || next === null) { error.textContent = `Bitte eine Zahl von ${formatNumber(min, 0)} bis ${formatNumber(max, 0)} eingeben.`; return input.focus() }
    await store(Number(next.toFixed(digits)))
    closeSheet(refresh)
  } },
    h('div', { className: 'stepper large' },
      h('button', { type: 'button', className: 'round', 'aria-label': `${formatNumber(step, 1)} weniger`, onclick: () => change(-step) }, icon('minus')),
      h('label', {}, input, h('span', {}, unit)),
      h('button', { type: 'button', className: 'round', 'aria-label': `${formatNumber(step, 1)} mehr`, onclick: () => change(step) }, icon('plus'))),
    error, h('button', { type: 'submit', className: 'primary' }, 'Speichern')),
  iconButton('chart', 'Verlauf', history, 'quiet'),
  saved && iconButton('trash', 'Löschen', () => void remove().then(() => closeSheet(refresh)), 'quiet'))
}

export async function openWeightSheet(day: Day): Promise<void> {
  const [own, last] = await Promise.all([db.weights.get(day), db.weights.where('date').below(day).last()])
  openNumberSheet({ title: 'Gewicht', unit: 'kg', value: own?.kg ?? last?.kg ?? null, saved: own !== undefined, min: 20, max: 400, step: 0.1, digits: 1,
    store: (kg) => db.weights.put({ date: day, kg }), remove: () => db.weights.delete(day), history: () => openStats('weight', 'month', day) })
}

export async function openStepsSheet(day: Day): Promise<void> {
  const own = await db.steps.get(day)
  openNumberSheet({ title: 'Schritte', unit: '', value: own?.count ?? null, saved: own !== undefined, min: 0, max: 200_000, step: 500, digits: 0,
    store: (count) => db.steps.put({ date: day, count }), remove: () => db.steps.delete(day), history: () => openStats('steps', 'week', day) })
}
