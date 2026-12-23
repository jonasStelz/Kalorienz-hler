import { dayTitle, periodRange, periodTitle, shiftPeriod, toDay, type Day, type Period } from '../core/dates'
import { goalFor, mean, MEASURES, series, type Measure } from '../core/stats'
import { emptyDay, getGoals, loadDays } from '../data/days'
import { db } from '../data/db'
import { chart } from './chart'
import { choice, formatNumber, h } from './dom'
import { formatAmount, header, MEAL_LABELS, totalsTable } from './labels'
import { refresh, type View } from './router'

const PERIODS: [Period, string][] = [['day', 'Tag'], ['week', 'Woche'], ['month', 'Monat'], ['year', 'Jahr']]
let period: Period = 'week'
let anchor: Day | null = null
let measure: Measure = 'kcal'

export async function statsView(): Promise<View> {
  const day = anchor ?? toDay()
  const [first, last] = periodRange(period, day)
  const [days, goals, fasts] = await Promise.all([loadDays(first, last), getGoals(), db.fasts.toArray()])
  const { label, unit, digits } = MEASURES[measure]
  const format = (value: number) => `${formatNumber(value, digits)}${unit && ` ${unit}`}`
  const go = (target: Day) => { const today = toDay(); anchor = target === today ? null : target; refresh() }

  const controls = [
    choice('Zeitraum', PERIODS, period, (value) => { period = value; refresh() }),
    h('div', { className: 'day-bar' },
      h('button', { type: 'button', 'aria-label': 'Früher', onclick: () => go(shiftPeriod(period, day, -1)) }, '‹'),
      h('h2', {}, periodTitle(period, day)),
      h('button', { type: 'button', 'aria-label': 'Später', disabled: last >= toDay(), onclick: () => go(shiftPeriod(period, day, 1)) }, '›')),
  ]

  if (period === 'day') {
    const data = days.get(day) ?? emptyDay()
    const facts: [string, string][] = [
      ['Wasser', data.water.length > 0 ? `${formatNumber(data.waterMl, 0)} ml` : ''],
      ['Gewicht', data.weight ? `${formatNumber(data.weight.kg, 1)} kg` : ''],
      ['Schritte', data.steps ? formatNumber(data.steps.count, 0) : ''],
      ['Aktivität', data.activities.map((item) => `${item.name}${item.kcal === null ? '' : ` ${formatNumber(item.kcal, 0)} kcal`}`).join(', ')],
    ]
    const { carbs, protein, fat } = data.totals
    const energy = carbs.value * 4 + protein.value * 4 + fat.value * 9
    return { element: h('main', {}, header('Auswertung'), ...controls,
      data.entries.length === 0 ? h('p', { className: 'muted' }, `${dayTitle(day)} ist nichts gegessen eingetragen.`) : h('section', { className: 'card' },
        totalsTable('Gegessen', data.totals),
        energy > 0 && !carbs.partial && !protein.partial && !fat.partial && h('p', {}, `Energie aus Kohlenhydraten ${formatNumber((carbs.value * 400) / energy, 0)} %, Eiweiß ${formatNumber((protein.value * 400) / energy, 0)} %, Fett ${formatNumber((fat.value * 900) / energy, 0)} %.`),
        h('ul', {}, ...data.entries.map((entry) => h('li', {}, `${MEAL_LABELS[entry.meal]}: ${entry.name}, ${formatAmount(entry.amount, entry.unit)}${entry.estimated ? ', geschätzt' : ''}`)))),
      facts.some(([, value]) => value) && h('section', { className: 'card' }, h('dl', {}, ...facts.flatMap(([key, value]) => (value ? [h('dt', {}, key), h('dd', {}, value)] : []))))) }
  }

  const { points, daily } = series(measure, period, day, days, fasts, toDay)
  const recorded = daily.filter((point) => point.value !== null)
  const values = recorded.map((point) => point.value!)
  // Lower bounds would give a wrong range.
  const exact = recorded.filter((point) => !point.partial).map((point) => point.value!)
  const partial = recorded.some((point) => point.partial) ? 'mind. ' : ''
  const goal = goalFor(measure, goals)
  const picker = h('select', { id: 'measure', onchange: () => { measure = picker.value as Measure; refresh() } },
    ...Object.entries(MEASURES).map(([key, item]) => h('option', { value: key, selected: key === measure }, item.label)))
  const change = measure === 'weight' && values.length > 1 ? values.at(-1)! - values[0]! : null

  return { element: h('main', {}, header('Auswertung'), ...controls,
    h('div', { className: 'text-field' }, h('label', { htmlFor: 'measure' }, 'Wert'), picker),
    values.length === 0 ? h('p', { className: 'muted' }, `Für diesen Zeitraum ist bei „${label}“ nichts eingetragen.`) : h('section', { className: 'card' },
      h('div', { className: 'tiles' },
        h('div', {}, h('span', {}, 'Durchschnitt pro Tag'), h('strong', {}, partial + format(mean(values)!))),
        change === null
          ? h('div', {}, h('span', {}, 'Spanne'), h('strong', {}, exact.length === 0 ? 'unbekannt' : `${formatNumber(Math.min(...exact), digits)} bis ${format(Math.max(...exact))}`))
          : h('div', {}, h('span', {}, 'Veränderung'), h('strong', {}, `${change > 0 ? '+' : change < 0 ? '−' : ''}${format(Math.abs(change))}`))),
      chart(points, { kind: measure === 'weight' ? 'line' : 'columns', goal, format, name: `${label}, ${periodTitle(period, day)}` }),
      h('p', { className: 'muted' }, `Aus ${values.length} ${values.length === 1 ? 'Tag' : 'Tagen'} mit Einträgen. Tage ohne Eintrag zählen nicht als 0.${period === 'year' ? ' Gezeigt ist der Schnitt je Monat.' : ''}${partial ? ' Helle Säulen sind Mindestwerte, weil Angaben fehlen.' : ''}`),
      h('details', {}, h('summary', {}, 'Als Tabelle'), h('table', { className: 'nutrients' }, h('tbody', {}, ...points.filter((point) => point.value !== null).map((point) =>
        h('tr', {}, h('th', { scope: 'row' }, point.title), h('td', {}, (point.partial ? 'mind. ' : '') + format(point.value!)))))),
        goal !== null && h('p', { className: 'muted' }, `Ziel: ${format(goal)}`)))) }
}
