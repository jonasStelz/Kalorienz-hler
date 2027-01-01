import { CAFFEINE_LIMIT } from '../core/caffeine'
import { addDays, dayHeading, dayTitle, fromDay, isDay, periodRange, toDay, type Day } from '../core/dates'
import { drinkUnit } from '../core/drinks'
import { groupDishes } from '../core/dish'
import { fastingState, formatDuration, type Fast } from '../core/fasting'
import { saturatedLimit, type Goals } from '../core/goals'
import { NUTRIENT_LABELS } from '../core/nutrition'
import { addUp } from '../core/totals'
import { db, MEALS, newId } from '../data/db'
import { emptyDay, entryNutrients, getGoals, loadDays, type DayData } from '../data/days'
import { activityDetails, activityView } from './activityView'
import { openStepsSheet, openWaterSheet, openWeightSheet } from './addSheet'
import { addView } from './addView'
import { dishView } from './dishView'
import { coffeeTiles } from './coffee'
import { button, formatNumber, h, iconButton } from './dom'
import { entryView } from './entryView'
import { getPlan } from './fastingView'
import { friendsCard } from './friendsView'
import { goalsView } from './goalsView'
import { icon, mealPicture, ring } from './icons'
import { formatAmount, formatNutrient, formatTotal, MACROS, MEAL_LABELS, totalsTable } from './labels'
import { glide } from './motion'
import { depth, onNewDay, open, refresh, replace, type View } from './router'
import { trainingCard } from './trainingCard'
import { openStats } from './statsView'
import { statusCard, statusStart } from './statusCard'
import { tab } from './tabs'
import { mealByTime } from './target'

// null follows the calendar, so the diary shows the new day after midnight.
let chosen: Day | null = null
export const diaryDay = (): Day => chosen ?? toDay()

const GLASS = 250

const energyGoal = (goals: Goals, data: DayData) => (goals.kcal === null ? null : goals.kcal + (goals.addActivity ? data.activityKcal : 0))
const isOver = (value: number, goal: number | null) => goal !== null && value > goal * 1.02

/** Known sum of the recorded activities. Unknown ones make it a lower bound. */
function burned(data: DayData): string {
  if (data.activities.length > 0 && data.activities.every((item) => item.kcal === null)) return 'unbekannt'
  return (data.activities.some((item) => item.kcal === null) ? 'mind. ' : '') + formatNumber(data.activityKcal, 0)
}

export async function diaryView(): Promise<View> {
  const day = diaryDay()
  const today = toDay()
  const [monday, sunday] = periodRange('week', day)
  const [week, recent, recorded, goals, lastWeight, plan, fasts] = await Promise.all([
    loadDays(monday, sunday), loadDays(statusStart(today), today), db.entries.orderBy('date').uniqueKeys(), getGoals(), db.weights.where('date').below(day).last(), getPlan(), db.fasts.orderBy('start').reverse().limit(5).toArray(),
  ])
  const data = week.get(day) ?? emptyDay()
  const go = (target: Day) => { chosen = target === toDay() ? null : target; refresh() }

  const picker = h('input', { type: 'date', value: day, 'aria-label': 'Tag wählen', onchange: () => { if (isDay(picker.value)) go(picker.value) } })
  const [title, subtitle] = dayHeading(day, today)
  const top = h('header', { className: 'main day-head' },
    h('label', { className: 'day-title' }, h('h1', {}, title), h('span', {}, subtitle), picker),
    h('div', { className: 'day-buttons' },
      day !== today && button('Heute', () => go(toDay()), 'small'),
      h('button', { type: 'button', className: 'round', 'aria-label': 'Woche zurück', onclick: () => go(addDays(day, -7)) }, icon('back')),
      h('button', { type: 'button', className: 'round', 'aria-label': 'Woche vor', onclick: () => go(addDays(day, 7)) }, icon('next'))))

  const strip = h('div', { className: 'week', role: 'group', 'aria-label': 'Woche' }, ...Array.from({ length: 7 }, (_, index) => {
    const date = addDays(monday, index)
    const item = week.get(date)
    const eaten = item?.totals.kcal.value ?? 0
    const goal = item ? energyGoal(goals, item) : goals.kcal
    const weekday = fromDay(date).toLocaleDateString('de-DE', { weekday: 'short' })
    const share = goal ? eaten / goal : eaten > 0 ? 1 : 0
    return h('button', { type: 'button', className: date === today ? 'today' : '', 'aria-pressed': String(date === day), 'aria-label': `${dayTitle(date)}, ${eaten > 0 ? `${formatNumber(eaten, 0)} kcal` : 'nichts eingetragen'}`, onclick: () => go(date) },
      weekday, h('span', { className: `week-ring${isOver(eaten, goal) ? ' over' : ''}` }, ring(share, 9).element, String(Number(date.slice(8)))))
  }))
  let touchX: number | null = null
  strip.addEventListener('touchstart', (event) => { touchX = event.touches[0]!.clientX }, { passive: true })
  strip.addEventListener('touchend', (event) => {
    const moved = touchX === null ? 0 : event.changedTouches[0]!.clientX - touchX
    if (Math.abs(moved) > 60) go(addDays(day, moved > 0 ? -7 : 7))
  })

  const training = day === today && (await trainingCard(today))
  const friends = day === today && (await friendsCard())
  const { totals } = data
  const goal = energyGoal(goals, data)
  const rest = goal === null ? null : goal - totals.kcal.value
  const atLeast = totals.kcal.partial ? 'mind. ' : ''
  const status = statusCard({
    today, recorded: new Set(recorded as Day[]), weights: [...recent.values()].flatMap((item) => (item.weight ? [item.weight] : [])).sort((a, b) => (a.date < b.date ? -1 : 1)),
    points: Array.from({ length: 30 }, (_, index) => {
      const date = addDays(today, index - 29)
      const item = recent.get(date)
      const known = item !== undefined && item.entries.length > 0
      return { day: date, kcal: known ? item.totals.kcal.value : null, partial: known && item.totals.kcal.partial, goal: item ? energyGoal(goals, item) : goals.kcal }
    }),
  })

  // Numbers and rings move from the last shown state, so an added food is seen arriving.
  const dial = ring(0, 9)
  const restText = h('strong')
  const eatenText = h('strong')
  glide('dial', goal ? totals.kcal.value / goal : 0, dial.set)
  glide('rest', Math.abs(rest ?? totals.kcal.value), (value) => { restText.textContent = formatNumber(value, 0) })
  glide('eaten', totals.kcal.value, (value) => { eatenText.textContent = atLeast + formatNumber(value, 0) })
  const bar = (key: string, share: number) => {
    const fill = h('div', { className: 'fill' })
    glide(`bar-${key}`, Math.min(1, share), (value) => { fill.style.width = `${value * 100}%` })
    return h('div', { className: 'track' }, fill)
  }
  const summary = h('section', { className: `hero${isOver(totals.kcal.value, goal) ? ' over' : ''}` },
    h('button', { type: 'button', className: 'link energy', onclick: () => openStats('kcal', 'day', day) },
      h('p', { className: 'side' }, eatenText, 'gegessen'),
      h('div', { className: 'gauge' }, dial.element,
        h('p', {}, restText, rest === null ? 'kcal gegessen' : rest >= 0 ? 'kcal übrig' : 'kcal über Ziel')),
      h('p', { className: 'side' }, h('strong', {}, burned(data)), 'verbrannt')),
    goal === null
      ? button('Tagesziel festlegen', () => open(goalsView), 'primary')
      : h('button', { type: 'button', className: 'goal-line', 'aria-label': `Tagesziel ${formatNumber(goal, 0)} kcal ändern`, onclick: () => open(goalsView) }, `Ziel ${formatNumber(goal, 0)} kcal`, icon('pencil')))
  const limit = saturatedLimit(goals)
  const macros = h('section', { className: 'card' }, h('div', { className: 'macros' }, ...MACROS.map((key) => {
      const target = goals[key]
      // More protein than planned is nothing to warn about.
      return h('button', { type: 'button', onclick: () => openStats(key, 'week', day), className: `link macro ${key}${key !== 'protein' && isOver(totals[key].value, target) ? ' over' : ''}` }, h('span', {}, NUTRIENT_LABELS[key]),
        bar(key, target ? totals[key].value / target : 0),
        h('p', {}, h('strong', {}, (totals[key].partial ? 'mind. ' : '') + formatNumber(totals[key].value, 0)), target === null ? ' g' : ` / ${formatNumber(target, 0)} g`))
    })),
    data.entries.length > 0 && h('button', { type: 'button', onclick: () => openStats('saturated', 'week', day), className: `link part-of-fat${isOver(totals.saturated.value, limit) ? ' over' : ''}` }, NUTRIENT_LABELS.saturated,
      h('span', {}, h('strong', {}, (totals.saturated.partial ? 'mind. ' : '') + formatNumber(totals.saturated.value, 0)), limit === null ? ' g' : ` / ${formatNumber(limit, 0)} g`)),
    data.entries.length > 0 && h('details', {}, h('summary', {}, 'Alle Nährwerte'), totalsTable('Summe des Tages', totals)))

  const meals = MEALS.map((meal) => {
    const entries = data.entries.filter((entry) => entry.meal === meal)
    const kcal = entries.map((entry) => entryNutrients(entry).kcal)
    const sum = kcal.reduce<number>((total, value) => total + (value ?? 0), 0)
    const add = () => { const target = { kind: 'diary' as const, date: day, meal, depth: depth() }; open(() => addView(target)) }
    return h('section', { className: 'card meal' },
      h('div', { className: 'meal-head' }, h('span', { className: `meal-badge ${meal}` }, mealPicture(meal)),
        h('div', {}, h('h2', {}, MEAL_LABELS[meal]), entries.length > 0 && h('p', { className: 'muted' }, `${kcal.includes(null) ? 'mind. ' : ''}${formatNumber(sum, 0)} kcal`)),
        h('button', { type: 'button', className: 'round add', 'aria-label': `${MEAL_LABELS[meal]}: hinzufügen`, onclick: add }, icon('plus'))),
      entries.length > 0 && h('ul', { className: 'products' }, ...groupDishes(entries).map(({ dish, entries: [entry, ...others] }) => h('li', {}, dish
        ? h('button', { type: 'button', onclick: () => open(() => dishView(day, dish.id)) },
          h('span', {}, dish.name, h('small', {}, `${(entry!.share ?? 1) !== 1 ? formatAmount(entry!.share!, 'portion') : others.length === 0 ? '1 Bestandteil' : `${others.length + 1} Bestandteile`}, geschätzt`)),
          h('span', { className: 'kcal' }, formatTotal('kcal', addUp([entry!, ...others].map(entryNutrients)).kcal)))
        : h('button', { type: 'button', onclick: () => open(() => entryView(entry!.id)) },
          h('span', {}, entry!.name, h('small', {}, formatAmount(entry!.amount, drinkUnit(entry!)) + (entry!.estimated ? ', geschätzt' : ''))),
          h('span', { className: 'kcal' }, formatNutrient('kcal', entryNutrients(entry!).kcal)))))))
  })

  // Counts down on its own while the diary is open.
  const fastText = h('span')
  const fastRing = ring(0, 12)
  const finished = fasts.find((fast): fast is Fast & { end: number } => fast.end !== null)
  const running = fasts.find((fast) => fast.end === null)
  const tick = () => {
    const state = fastingState(running, finished, plan, Date.now())
    const [title, text, share] = state.phase === 'fasting'
      ? [`Fasten seit ${formatDuration(state.elapsed)}`, state.reached ? 'Ziel erreicht' : `Noch ${formatDuration(state.goalAt - Date.now() + 59_999)}`, state.progress]
      : state.phase === 'eating' && !state.over ? ['Essensfenster offen', `Noch ${formatDuration(state.until - Date.now() + 59_999)}`, 0]
        : ['Fasten', `Rhythmus ${formatNumber(plan.fastHours, 1)}:${formatNumber(plan.eatHours, 1)}`, 0]
    fastText.replaceChildren(h('strong', {}, title), h('small', {}, text))
    fastRing.set(share)
  }
  tick()
  const timer = window.setInterval(tick, 20_000)
  const fasting = day === today && h('button', { type: 'button', className: 'card fast-row', onclick: () => replace(tab(2)) }, h('span', { className: 'fast-ring' }, fastRing.element, icon('clock')), fastText, icon('next'))

  // One glass per 250 ml; the goal decides how many there are.
  const count = Math.min(12, Math.max(1, Math.ceil((goals.water ?? 2000) / GLASS)))
  const full = Math.floor(data.waterMl / GLASS)
  const water = h('section', { className: 'card water' },
    h('button', { type: 'button', className: 'link card-head', onclick: () => openStats('water', 'week', day) }, h('h2', {}, 'Wasser', icon('next')),
      h('p', {}, h('strong', {}, `${formatNumber(data.waterMl / 1000, 2)} l`), goals.water === null ? '' : ` / ${formatNumber(goals.water / 1000, 2)} l`)),
    h('div', { className: 'glasses' }, ...Array.from({ length: count }, (_, index) => h('span', { className: index < full ? 'full' : '' }))),
    data.drinksMl > 0 && h('p', { className: 'counts-as-water' }, icon('drop'), `${formatNumber(data.drinksMl, 0)} ml aus Mahlzeiten`),
    h('div', { className: 'row' },
      h('button', { type: 'button', className: 'round', disabled: data.water.length === 0, 'aria-label': 'Letzte Menge entfernen', onclick: () => void db.water.delete(data.water.at(-1)!.id).then(refresh) }, icon('undo')),
      ...[GLASS, 500].map((ml) => iconButton('plus', `${ml} ml`, () => void db.water.add({ id: newId(), date: day, ml, at: Date.now() }).then(refresh), 'grow')),
      h('button', { type: 'button', className: 'round', 'aria-label': 'Andere Menge', onclick: () => openWaterSheet(day) }, icon('keypad'))))

  const caffeine = h('section', { className: `card caffeine${Math.round(data.caffeineMg) > CAFFEINE_LIMIT ? ' over' : ''}` },
    h('button', { type: 'button', className: 'link card-head', onclick: () => openStats('caffeine', 'week', day) }, h('h2', {}, 'Koffein', icon('next')),
      h('p', {}, data.caffeineMg > 0 && 'ca. ', h('strong', {}, formatNumber(data.caffeineMg, 0)), ` / ${CAFFEINE_LIMIT} mg`)),
    bar('caffeine', data.caffeineMg / CAFFEINE_LIMIT),
    coffeeTiles(day, mealByTime, refresh))

  const body = h('div', { className: 'pair' },
    h('button', { type: 'button', className: 'card measure', onclick: () => void openWeightSheet(day) }, h('span', {}, icon('scale'), 'Gewicht'),
      h('strong', { className: data.weight ? '' : 'empty' }, data.weight ? `${formatNumber(data.weight.kg, 1)} kg` : 'Eintragen'),
      h('small', {}, lastWeight ? `zuletzt ${formatNumber(lastWeight.kg, 1)} kg` : 'noch kein Wert')),
    h('button', { type: 'button', className: 'card measure', onclick: () => void openStepsSheet(day) }, h('span', {}, icon('steps'), 'Schritte'),
      h('strong', { className: data.steps ? '' : 'empty' }, data.steps ? formatNumber(data.steps.count, 0) : 'Eintragen'), h('small', {}, dayTitle(day))))
  const activities = h('section', { className: 'card meal' },
    h('div', { className: 'meal-head' }, h('span', { className: 'meal-badge activity' }, icon('flame')),
      h('button', { type: 'button', className: 'link', onclick: () => openStats('activity', 'week', day) }, h('h2', {}, 'Sport', icon('next')), data.activities.length > 0 && h('p', { className: 'muted' }, `${burned(data)}${burned(data) === 'unbekannt' ? '' : ' kcal'}`)),
      h('button', { type: 'button', className: 'round add', 'aria-label': 'Sport eintragen', onclick: () => open(() => activityView(day)) }, icon('plus'))),
    data.activities.length > 0 && h('ul', { className: 'products' }, ...data.activities.map((activity) => h('li', {}, h('button', { type: 'button', onclick: () => open(() => activityView(day, activity)) },
      h('span', {}, activity.name, activityDetails(activity) && h('small', {}, activityDetails(activity))), h('span', { className: 'kcal' }, formatNutrient('kcal', activity.kcal)))))))

  // A new day starts with today, whatever was chosen before.
  const stopDayCheck = onNewDay(() => { chosen = null; refresh() })
  return {
    element: h('main', {}, top, strip, summary, training, status, friends, macros, fasting, h('h2', { className: 'group' }, 'Mahlzeiten'), ...meals, h('h2', { className: 'group' }, 'Wasser und Körper'), water, caffeine, body, activities),
    leave: () => { stopDayCheck(); clearInterval(timer) },
  }
}
