import { caffeineOf } from '../core/caffeine'
import type { Day } from '../core/dates'
import { waterOf } from '../core/drinks'
import { NO_GOALS, type Goals } from '../core/goals'
import { addUp, scale, type Totals } from '../core/totals'
import { db, getSetting, type Activity, type Entry, type Steps, type Water, type Weight } from './db'

export interface DayData {
  entries: Entry[]
  totals: Totals
  water: Water[]
  /** Glasses and drinks from the meals together. */
  waterMl: number
  /** The part of waterMl that comes from drinks among the entries. */
  drinksMl: number
  /** Estimated mg from the drinks among the entries. */
  caffeineMg: number
  weight: Weight | undefined
  activities: Activity[]
  activityKcal: number
  steps: Steps | undefined
}

export const entryNutrients = (entry: Entry) => scale(entry.per, entry.unit, entry.amount)
export const getGoals = async (): Promise<Goals> => ({ ...NO_GOALS, ...(await getSetting<Partial<Goals>>('goals', {})) })

/** Loads everything of a range of days, keyed by day. Days without data are absent. */
export async function loadDays(first: Day, last: Day): Promise<Map<Day, DayData>> {
  const range = <T>(name: string) => db.table<T, string>(name).where('date').between(first, last, true, true).toArray()
  const [entries, water, weights, activities, steps] = await Promise.all([
    range<Entry>('entries'), range<Water>('water'), range<Weight>('weights'), range<Activity>('activities'), range<Steps>('steps'),
  ])
  const days = new Map<Day, DayData>()
  const at = (date: Day) => {
    let day = days.get(date)
    if (!day) days.set(date, (day = emptyDay()))
    return day
  }
  for (const item of entries.sort((a, b) => a.createdAt - b.createdAt)) at(item.date).entries.push(item)
  for (const item of water.sort((a, b) => a.at - b.at)) at(item.date).water.push(item)
  for (const item of weights) at(item.date).weight = item
  for (const item of activities) at(item.date).activities.push(item)
  for (const item of steps) at(item.date).steps = item
  for (const day of days.values()) {
    day.totals = addUp(day.entries.map(entryNutrients))
    // Calculated from the entries each time, so it follows every change to them.
    day.drinksMl = day.entries.reduce((sum, item) => sum + waterOf(item), 0)
    day.caffeineMg = day.entries.reduce((sum, item) => sum + caffeineOf(item), 0)
    day.waterMl = day.water.reduce((sum, item) => sum + item.ml, day.drinksMl)
    day.activityKcal = day.activities.reduce((sum, item) => sum + (item.kcal ?? 0), 0)
  }
  return days
}

export const emptyDay = (): DayData => ({ entries: [], totals: addUp([]), water: [], waterMl: 0, drinksMl: 0, caffeineMg: 0, weight: undefined, activities: [], activityKcal: 0, steps: undefined })
