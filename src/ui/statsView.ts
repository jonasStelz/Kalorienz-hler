import { periodRange, periodTitle, shiftPeriod, toDay, type Day, type Period } from '../core/dates'
import { goalFor, isLimit, mean, MEASURES, series, type Measure } from '../core/stats'
import { groupDishes } from '../core/dish'
import { drinkUnit } from '../core/drinks'
import { emptyDay, getGoals, loadDays } from '../data/days'
import { db } from '../data/db'
import { chart } from './chart'
import { choice, formatNumber, h, iconButton, onLayout } from './dom'
import { forecastView } from './forecastView'
import { icon } from './icons'
import { formatAmount, header, MACROS, MEAL_LABELS, totalsTable } from './labels'
import { NUTRIENT_LABELS } from '../core/nutrition'
import { back, open, refresh, type View } from './router'

const PERIODS: [Period, string][] = [['day', 'Tag'], ['week', 'Woche'], ['month', 'Monat'], ['year', 'Jahr']]
let period: Period = 'week'
let anchor: Day | null = null
let measure: Measure = 'kcal'
let chipScroll = 0

/** Opens the evaluation at one value and period. */
export function openStats(nextMeasure: Measure, nextPeriod: Period, day: Day = toDay()): void {
  measure = nextMeasure
  period = nextPeriod
  anchor = day === toDay() ? null : day
  open(statsView)
}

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
      h('button', { type: 'button', className: 'round', 'aria-label': 'Früher', onclick: () => go(shiftPeriod(period, day, -1)) }, icon('back')),
      h('h2', {}, periodTitle(period, day)),
      h('button', { type: 'button', className: 'round', 'aria-label': 'Später', disabled: last >= toDay(), onclick: () => go(shiftPeriod(period, day, 1)) }, icon('next'))),
  ]

  if (period === 'day') {
    const data = days.get(day) ?? emptyDay()
    const facts: [string, string][] = [
      ['Wasser', data.waterMl > 0 ? `${formatNumber(data.waterMl, 0)} ml` : ''],
      ['Koffein', data.caffeineMg > 0 ? `ca. ${formatNumber(data.caffeineMg, 0)} mg` : ''],
      ['Gewicht', data.weight ? `${formatNumber(data.weight.kg, 1)} kg` : ''],
      ['Schritte', data.steps ? formatNumber(data.steps.count, 0) : ''],
      ['Sport', data.activities.map((item) => `${item.name}${item.kcal === null ? '' : ` ${formatNumber(item.kcal, 0)} kcal`}`).join(', ')],
    ]
    const { carbs, protein, fat } = data.totals
    const energy = carbs.value * 4 + protein.value * 4 + fat.value * 9
    const part = (key: (typeof MACROS)[number]) => (data.totals[key].value * (key === 'fat' ? 900 : 400)) / energy
    return { element: h('main', {}, header('Auswertung', back), ...controls,
      data.entries.length === 0 ? h('p', { className: 'empty-state' }, 'Noch nichts eingetragen') : h('section', { className: 'card' },
        totalsTable('Gegessen', data.totals)),
      data.entries.length > 0 && h('section', { className: 'card' },
        energy > 0 && !carbs.partial && !protein.partial && !fat.partial && h('div', { className: 'energy-split' }, h('h2', {}, 'Woher die Energie kommt'),
          h('div', { className: 'split-bar', 'aria-hidden': 'true' }, ...MACROS.map((key) => h('i', { className: key, style: `flex:${part(key)}` }))),
          h('dl', { className: 'macro-tiles' }, ...MACROS.map((key) => h('div', { className: key }, h('dt', {}, NUTRIENT_LABELS[key]), h('dd', {}, `${formatNumber(part(key), 0)} %`))))),
        h('ul', { className: 'plain' }, ...groupDishes(data.entries).map(({ dish, entries: [entry] }) => h('li', {},
          `${MEAL_LABELS[entry!.meal]}: ${dish ? dish.name : `${entry!.name}, ${formatAmount(entry!.amount, drinkUnit(entry!))}`}${entry!.estimated ? ', geschätzt' : ''}`)))),
      facts.some(([, value]) => value) && h('section', { className: 'card' }, h('dl', {}, ...facts.flatMap(([key, value]) => (value ? [h('dt', {}, key), h('dd', {}, value)] : []))))) }
  }

  const { points, daily } = series(measure, period, day, days, fasts, toDay)
  const recorded = daily.filter((point) => point.value !== null)
  const values = recorded.map((point) => point.value!)
  // Lower bounds would give a wrong range.
  const exact = recorded.filter((point) => !point.partial).map((point) => point.value!)
  const partial = recorded.some((point) => point.partial) ? 'mind. ' : ''
  const goal = goalFor(measure, goals)
  const picker = choice('Wert', Object.entries(MEASURES).map(([key, item]) => [key as Measure, item.label]), measure, (value) => { chipScroll = picker.scrollLeft; measure = value; refresh() })
  picker.className = 'scroll-chips'
  onLayout(picker, () => {
    picker.scrollLeft = chipScroll
    // Opened from another page, the chosen value may be out of sight.
    const chosen = picker.querySelector<HTMLElement>('[aria-pressed=true]')
    if (chosen && (chosen.offsetLeft < picker.scrollLeft || chosen.offsetLeft + chosen.offsetWidth > picker.scrollLeft + picker.clientWidth)) chosen.scrollIntoView({ block: 'nearest', inline: 'center' })
  })
  const change = measure === 'weight' && values.length > 1 ? values.at(-1)! - values[0]! : null

  return { element: h('main', {}, header('Auswertung', back), ...controls,
    picker,
    values.length === 0 ? h('p', { className: 'empty-state' }, 'Noch nichts eingetragen') : h('section', { className: 'card' },
      h('div', { className: 'tiles' },
        h('div', {}, h('span', {}, 'Schnitt pro Tag'), h('strong', {}, partial + format(mean(values)!))),
        change === null
          ? h('div', {}, h('span', {}, 'Spanne'), h('strong', {}, exact.length === 0 ? 'unbekannt' : `${formatNumber(Math.min(...exact), digits)} bis ${format(Math.max(...exact))}`))
          : h('div', {}, h('span', {}, 'Veränderung'), h('strong', {}, `${change > 0 ? '+' : change < 0 ? '−' : ''}${format(Math.abs(change))}`))),
      chart(points, { kind: measure === 'weight' ? 'line' : 'columns', goal, limit: isLimit(measure), format, name: `${label}, ${periodTitle(period, day)}` }),
      h('p', { className: 'muted' }, `${values.length} ${values.length === 1 ? 'Tag' : 'Tage'} mit Einträgen${partial ? ', hell: mindestens' : ''}`),
      h('details', {}, h('summary', {}, 'Als Tabelle'), h('table', { className: 'nutrients' }, h('tbody', {}, ...points.filter((point) => point.value !== null).map((point) =>
        h('tr', {}, h('th', { scope: 'row' }, point.title), h('td', {}, (point.partial ? 'mind. ' : '') + format(point.value!)))))),
        goal !== null && h('p', { className: 'muted' }, `${isLimit(measure) ? 'Grenze' : 'Ziel'}: ${format(goal)}`))),
    measure === 'weight' && iconButton('forecast', 'Prognose', () => open(forecastView))) }
}
