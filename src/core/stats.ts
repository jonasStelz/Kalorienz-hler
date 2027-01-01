import type { DayData } from '../data/days'
import { CAFFEINE_LIMIT } from './caffeine'
import { daysBetween, fromDay, periodRange, type Day, type Period } from './dates'
import { HOUR, type Fast } from './fasting'
import { saturatedLimit, type Goals } from './goals'
import { FULL_LABELS, NUTRIENT_LABELS, type Nutrient } from './nutrition'

export type Measure = Nutrient | 'water' | 'caffeine' | 'weight' | 'steps' | 'activity' | 'fasting'

export const MEASURES: Record<Measure, { label: string; unit: string; digits: number }> = {
  kcal: { label: 'Energie', unit: 'kcal', digits: 0 },
  carbs: { label: NUTRIENT_LABELS.carbs, unit: 'g', digits: 0 },
  sugar: { label: 'Zucker', unit: 'g', digits: 0 },
  protein: { label: NUTRIENT_LABELS.protein, unit: 'g', digits: 0 },
  fat: { label: NUTRIENT_LABELS.fat, unit: 'g', digits: 0 },
  saturated: { label: FULL_LABELS.saturated, unit: 'g', digits: 0 },
  salt: { label: NUTRIENT_LABELS.salt, unit: 'g', digits: 1 },
  water: { label: 'Wasser', unit: 'ml', digits: 0 },
  caffeine: { label: 'Koffein', unit: 'mg', digits: 0 },
  weight: { label: 'Gewicht', unit: 'kg', digits: 1 },
  steps: { label: 'Schritte', unit: '', digits: 0 },
  activity: { label: 'Sport', unit: 'kcal', digits: 0 },
  fasting: { label: 'Fasten', unit: 'Std.', digits: 1 },
}

export interface Point { day: Day; label: string; title: string; /** null: nothing recorded */ value: number | null; /** Lower bound, because something unknown is missing. */ partial: boolean }

/** Value of one day. Days without records are null, so they never count as zero. */
export function dayValue(measure: Measure, data: DayData | undefined, day: Day, fasts: Fast[], dayOf: (time: number) => Day): Omit<Point, 'day' | 'label' | 'title'> {
  const none = { value: null, partial: false }
  if (measure === 'fasting') {
    const ended = fasts.filter((fast) => fast.end !== null && dayOf(fast.end) === day)
    return ended.length === 0 ? none : { value: Math.max(...ended.map((fast) => (fast.end! - fast.start) / HOUR)), partial: false }
  }
  if (!data) return none
  switch (measure) {
    case 'water': return data.waterMl > 0 ? { value: data.waterMl, partial: false } : none
    case 'caffeine': return data.entries.length > 0 ? { value: data.caffeineMg, partial: false } : none
    case 'weight': return data.weight ? { value: data.weight.kg, partial: false } : none
    case 'steps': return data.steps ? { value: data.steps.count, partial: false } : none
    case 'activity': return data.activities.length > 0 ? { value: data.activityKcal, partial: data.activities.some((item) => item.kcal === null) } : none
    default: return data.entries.length > 0 ? data.totals[measure] : none
  }
}

export const mean = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length)

/** One point per day, or per month (average of the recorded days) for a year. */
export function series(measure: Measure, period: Exclude<Period, 'day'>, day: Day, days: Map<Day, DayData>, fasts: Fast[], dayOf: (time: number) => Day): { points: Point[]; daily: Point[] } {
  const [first, last] = periodRange(period, day)
  const text = (date: Day, options: Intl.DateTimeFormatOptions) => fromDay(date).toLocaleDateString('de-DE', options)
  const daily = daysBetween(first, last).map((date): Point => ({
    day: date, label: period === 'week' ? text(date, { weekday: 'short' }) : String(Number(date.slice(8))),
    title: text(date, { weekday: 'short', day: 'numeric', month: 'short' }), ...dayValue(measure, days.get(date), date, fasts, dayOf),
  }))
  if (period !== 'year') return { points: daily, daily }
  const points = Array.from({ length: 12 }, (_, month): Point => {
    const start = `${first.slice(0, 4)}-${String(month + 1).padStart(2, '0')}-01`
    const inMonth = daily.filter((point) => point.day.slice(0, 7) === start.slice(0, 7) && point.value !== null)
    return { day: start, label: text(start, { month: 'narrow' }), title: `${text(start, { month: 'long' })}, Schnitt`, value: mean(inMonth.map((point) => point.value!)), partial: inMonth.some((point) => point.partial) }
  })
  return { points, daily }
}

export function goalFor(measure: Measure, goals: Goals): number | null {
  // With activities added the energy goal differs from day to day, so there is no single line.
  if (measure === 'kcal') return goals.addActivity ? null : goals.kcal
  if (measure === 'saturated') return saturatedLimit(goals)
  if (measure === 'caffeine') return CAFFEINE_LIMIT
  return measure === 'carbs' || measure === 'fat' || measure === 'protein' || measure === 'water' ? goals[measure] : null
}

/** What goalFor returns is a limit, not something to reach. */
export const isLimit = (measure: Measure) => measure === 'saturated' || measure === 'caffeine'

/** Clean axis steps that cover the range. */
export function axis(low: number, high: number): number[] {
  const span = high - low || Math.abs(high) || 1
  const raw = span / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((value) => value >= raw)!
  const ticks: number[] = []
  for (let tick = Math.floor(low / step + 1e-9); (tick - 1) * step < high - 1e-9; tick++) ticks.push(Number((tick * step).toPrecision(12)))
  return ticks
}
