import type { Day } from '../core/dates'
import { findSport } from '../core/sports'
import type { Profile } from '../core/goals'
import { db, getSetting, type Activity } from './db'

/** Body weight on a day: the last one before it, else the first after it, else the one from the goals. */
export async function weightOn(day: Day): Promise<number | null> {
  const known = (await db.weights.where('date').belowOrEqual(day).last()) ?? (await db.weights.where('date').above(day).first())
  return known?.kg ?? (await getSetting<Partial<Profile>>('profile', {})).weightKg ?? null
}

/** kcal per minute of an own sport, from the last time the person typed both. */
export async function ownRate(name: string): Promise<number | null> {
  const wanted = name.trim().toLowerCase()
  if (!wanted) return null
  const last = (await db.activities.orderBy('date').reverse().filter((item) => item.manual !== false && !!item.kcal && !!item.minutes && item.name.trim().toLowerCase() === wanted).first())
  return last ? last.kcal! / last.minutes! : null
}

/** One activity per sport, latest first. */
export async function recentSports(count: number): Promise<Activity[]> {
  const found = new Map<string, Activity>()
  await db.activities.orderBy('date').reverse().until(() => found.size >= count).each((item) => {
    const key = findSport(item)?.id ?? item.name.trim().toLowerCase()
    if (!found.has(key)) found.set(key, item)
  })
  return [...found.values()]
}
