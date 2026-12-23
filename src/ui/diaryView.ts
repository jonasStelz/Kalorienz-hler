import { addDays, dayTitle, isDay, toDay, type Day } from '../core/dates'
import { NUTRIENT_LABELS } from '../core/nutrition'
import { db, MEALS, newId } from '../data/db'
import { emptyDay, entryNutrients, getGoals, loadDays } from '../data/days'
import { activityView } from './activityView'
import { addView } from './addView'
import { button, field, formatNumber, h, numberInput, readNumber } from './dom'
import { entryView } from './entryView'
import { openScanner } from './flow'
import { goalsView } from './goalsView'
import { formatAmount, formatNutrient, formatTotal, MEAL_LABELS, totalsTable } from './labels'
import { depth, onNewDay, open, refresh, type View } from './router'
import { mealByTime } from './target'

// null follows the calendar, so the diary shows the new day after midnight.
let chosen: Day | null = null

function meter(label: string, value: number, goal: number | null, text: string): HTMLElement {
  const share = goal ? Math.min(100, (value / goal) * 100) : 0
  return h('div', { className: `meter${goal && value > goal * 1.02 ? ' over' : ''}` },
    h('div', { className: 'meter-text' }, h('span', {}, label), h('span', {}, text)),
    goal !== null && h('div', { className: 'track' }, h('div', { className: 'fill', style: `width:${share}%` })))
}

export async function diaryView(): Promise<View> {
  const day = chosen ?? toDay()
  const [days, goals, lastWeight] = await Promise.all([
    loadDays(day, day), getGoals(), db.weights.where('date').below(day).last(),
  ])
  const data = days.get(day) ?? emptyDay()
  const go = (target: Day) => { chosen = target === toDay() ? null : target; refresh() }

  const picker = h('input', { type: 'date', value: day, 'aria-label': 'Tag wählen', onchange: () => { if (isDay(picker.value)) go(picker.value) } })
  const top = h('div', { className: 'day-bar' },
    h('button', { type: 'button', 'aria-label': 'Tag zurück', onclick: () => go(addDays(day, -1)) }, '‹'),
    h('label', { className: 'day-title' }, h('h1', {}, dayTitle(day)), picker),
    h('button', { type: 'button', 'aria-label': 'Tag vor', onclick: () => go(addDays(day, 1)) }, '›'))

  const { totals } = data
  const goal = goals.kcal === null ? null : goals.kcal + (goals.addActivity ? data.activityKcal : 0)
  const rest = goal === null ? null : goal - totals.kcal.value
  const summary = h('section', { className: 'card summary' },
    h('p', { className: 'hero' }, (rest === null ? totals.kcal.partial : totals.kcal.partial && rest < 0) && h('small', {}, 'mind. '),
      formatNumber(Math.abs(rest ?? totals.kcal.value), 0), h('small', {}, rest === null ? ' kcal gegessen' : rest >= 0 ? ' kcal übrig' : ' kcal über dem Ziel')),
    goal !== null && meter('Gegessen', totals.kcal.value, goal, `${formatTotal('kcal', totals.kcal)} von ${formatNumber(goal, 0)}`),
    h('div', { className: 'macros' }, ...(['carbs', 'protein', 'fat'] as const).map((key) =>
      meter(NUTRIENT_LABELS[key], totals[key].value, goals[key], formatTotal(key, totals[key]) + (goals[key] === null ? '' : ` / ${goals[key]}`)))),
    goals.addActivity && data.activityKcal > 0 && h('p', { className: 'muted' }, `Ziel enthält ${formatNumber(data.activityKcal, 0)} kcal aus Aktivitäten.`),
    totals.kcal.partial && h('p', { className: 'muted' }, 'Bei mindestens einem Eintrag fehlt die Energie, der wahre Wert ist also höher.'),
    data.entries.length > 0 && h('details', {}, h('summary', {}, 'Alle Nährwerte des Tages'), totalsTable('Summe', totals)),
    goals.kcal === null && button('Tagesziel festlegen', () => open(goalsView)))

  const meals = MEALS.map((meal) => {
    const entries = data.entries.filter((entry) => entry.meal === meal)
    const kcal = entries.map((entry) => entryNutrients(entry).kcal)
    const sum = kcal.reduce<number>((total, value) => total + (value ?? 0), 0)
    return h('section', { className: 'card meal' },
      h('div', { className: 'card-head' }, h('h2', {}, MEAL_LABELS[meal]),
        entries.length > 0 && h('span', { className: 'muted' }, `${kcal.includes(null) ? 'mind. ' : ''}${formatNumber(sum, 0)} kcal`),
        h('button', { type: 'button', className: 'add', 'aria-label': `${MEAL_LABELS[meal]}: hinzufügen`, onclick: () => {
          const target = { kind: 'diary' as const, date: day, meal, depth: depth() }
          open(() => addView(target))
        } }, '+')),
      entries.length > 0 && h('ul', { className: 'products' }, ...entries.map((entry, index) => h('li', {},
        h('button', { type: 'button', onclick: () => open(() => entryView(entry.id)) },
          h('span', {}, entry.name, h('small', {}, formatAmount(entry.amount, entry.unit) + (entry.estimated ? ', geschätzt' : ''))),
          h('span', { className: 'kcal' }, formatNutrient('kcal', kcal[index]!)))))))
  })

  const addWater = async (ml: number) => { await db.water.add({ id: newId(), date: day, ml, at: Date.now() }); refresh() }
  const ownWater = numberInput('water', null, { placeholder: 'andere Menge' })
  const water = h('section', { className: 'card' },
    h('div', { className: 'card-head' }, h('h2', {}, 'Wasser')),
    meter('Getrunken', data.waterMl, goals.water, `${formatNumber(data.waterMl, 0)}${goals.water === null ? '' : ` von ${formatNumber(goals.water, 0)}`} ml`),
    h('div', { className: 'chips' }, ...[200, 300, 500].map((ml) => button(`+ ${ml} ml`, () => void addWater(ml)))),
    h('form', { className: 'row', noValidate: true, onsubmit: (event: Event) => {
      event.preventDefault()
      const ml = readNumber(ownWater, 1, 5000)
      if (ml) void addWater(ml)
    } }, ownWater, h('button', { type: 'submit' }, 'Hinzufügen')),
    data.water.length > 0 && button(`Letzte Menge entfernen (${formatNumber(data.water.at(-1)!.ml, 0)} ml)`, () => void db.water.delete(data.water.at(-1)!.id).then(refresh), 'quiet'))

  // Valid input is stored at once, so closing the app in the middle loses nothing.
  const bodyError = h('p', { className: 'error', role: 'alert' })
  const bodyField = (id: string, value: number | undefined, [min, max]: [number, number], store: (value: number | null) => unknown, props = {}) => {
    const input = numberInput(id, value, { ...props,
      oninput: () => { const next = readNumber(input, min, max); input.removeAttribute('aria-invalid'); if (next !== undefined) store(next) },
      onchange: () => { bodyError.textContent = readNumber(input, min, max) === undefined ? `Erlaubt sind ${formatNumber(min, 0)} bis ${formatNumber(max, 0)}.` : '' } })
    return input
  }
  const weight = bodyField('weight', data.weight?.kg, [20, 400], (kg) => (kg === null ? db.weights.delete(day) : db.weights.put({ date: day, kg })),
    { placeholder: lastWeight ? formatNumber(lastWeight.kg, 1) : '' })
  const steps = bodyField('steps', data.steps?.count, [0, 200_000], (count) => (count === null ? db.steps.delete(day) : db.steps.put({ date: day, count: Math.round(count) })),
    { inputMode: 'numeric' })
  const body = h('section', { className: 'card' }, h('h2', {}, 'Körper und Bewegung'),
    field('Gewicht', weight, 'kg'), field('Schritte', steps), bodyError,
    h('ul', { className: 'products' }, ...data.activities.map((activity) => h('li', {}, h('button', { type: 'button', onclick: () => open(() => activityView(day, activity)) },
      h('span', {}, activity.name, activity.minutes !== null && h('small', {}, `${formatNumber(activity.minutes, 0)} min`)), h('span', { className: 'kcal' }, formatNutrient('kcal', activity.kcal)))))),
    button('Aktivität eintragen', () => open(() => activityView(day))))

  // A new day starts with today, whatever was chosen before.
  const stopDayCheck = onNewDay(() => { chosen = null; refresh() })
  return {
    element: h('main', {}, top, summary,
      button('Strichcode scannen', () => openScanner({ kind: 'diary', date: day, meal: mealByTime(), depth: depth() }), 'primary scan-button'),
      ...meals, water, body),
    leave: stopDayCheck,
  }
}
