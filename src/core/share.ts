import type { DayData } from '../data/days'
import { addDays, isDay, type Day } from './dates'
import type { Fast } from './fasting'
import type { Goals } from './goals'
import { dayValue, MEASURES, type Measure, type Point } from './stats'
import { daysInGoal, streak } from './status'

/** What can be shared with a friend. Names of foods, notes and photos are never part of it. */
export const SHAREABLE = ['kcal', 'protein', 'water', 'activity', 'steps', 'fasting', 'weight'] as const satisfies Measure[]
export type Shared = (typeof SHAREABLE)[number]
/** Weight is left for the person to switch on. */
export const USUALLY_SHARED: Shared[] = SHAREABLE.filter((key) => key !== 'weight')

export const SHARED_DAYS = 30
export const MAX_NAME = 30

export interface SharedDay { day: Day; values: Partial<Record<Shared, number>>; /** Lower bounds among the values. */ partial?: Shared[]; /** Energy goal. */ goal?: number }
export interface Snapshot {
  v: 1
  name: string
  /** When it was made. An older one never replaces a newer one. */
  at: number
  /** The day it was made on, in the time zone of the sender. */
  today: Day
  shared: Shared[]
  /** Days in a row with entries. Only with kcal. */
  streak?: number
  /** Only days with a shared value, oldest first. */
  days: SharedDay[]
}
/** Sent once after disconnecting, so the friend's app deletes what it has. */
export interface Farewell { v: 1; at: number; ended: true }

export interface Source { days: Map<Day, DayData>; goals: Goals; fasts: Fast[]; recorded: Set<Day>; today: Day; dayOf: (time: number) => Day }

export function buildSnapshot(name: string, shared: readonly Shared[], { days, goals, fasts, recorded, today, dayOf }: Source, at: number): Snapshot {
  const allowed = SHAREABLE.filter((key) => shared.includes(key))
  const out: SharedDay[] = []
  for (let index = SHARED_DAYS - 1; index >= 0; index--) {
    const day = addDays(today, -index)
    const data = days.get(day)
    const item: SharedDay = { day, values: {} }
    const partial: Shared[] = []
    for (const key of allowed) {
      const { value, partial: bound } = dayValue(key, data, day, fasts, dayOf)
      if (value === null) continue
      item.values[key] = Number(value.toFixed(MEASURES[key].digits))
      if (bound) partial.push(key)
    }
    if (Object.keys(item.values).length === 0) continue
    if (partial.length > 0) item.partial = partial
    // The raised goal would give away the energy of sports that are not shared.
    if (item.values.kcal !== undefined && goals.kcal !== null) item.goal = Math.round(goals.kcal + (goals.addActivity && allowed.includes('activity') ? (data?.activityKcal ?? 0) : 0))
    out.push(item)
  }
  return { v: 1, name, at, today, shared: allowed, ...(allowed.includes('kcal') ? { streak: streak(recorded, today) } : {}), days: out }
}

const isCount = (value: unknown, max = 1e6): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
const isRow = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isShared = (value: unknown): value is Shared => (SHAREABLE as readonly unknown[]).includes(value)

export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)

/** Comes from another device, so nothing in it is trusted. Unknown values of newer versions are left out. null: not usable. */
export function parseShared(input: unknown): Snapshot | Farewell | null {
  if (!isRow(input) || input.v !== 1 || !isCount(input.at, 1e14)) return null
  if (input.ended === true) return { v: 1, at: input.at, ended: true }
  if (typeof input.name !== 'string' || !isDay(input.today) || !Array.isArray(input.shared) || !Array.isArray(input.days) || input.days.length > SHARED_DAYS) return null
  const shared = SHAREABLE.filter((key) => (input.shared as unknown[]).includes(key))
  const days: SharedDay[] = []
  const first = addDays(input.today, 1 - SHARED_DAYS)
  for (const row of input.days as unknown[]) {
    if (!isRow(row) || !isDay(row.day) || !isRow(row.values) || row.day < first || row.day > input.today || row.day <= (days.at(-1)?.day ?? '')) return null
    const values: SharedDay['values'] = {}
    for (const key of shared) {
      const value = row.values[key]
      if (value === undefined) continue
      if (!isCount(value)) return null
      values[key] = value
    }
    days.push({ day: row.day, values, ...(Array.isArray(row.partial) ? { partial: row.partial.filter(isShared) } : {}), ...(isCount(row.goal) ? { goal: row.goal } : {}) })
  }
  return { v: 1, name: cleanName(input.name) || 'Freund', at: input.at, today: input.today, shared, ...(isCount(input.streak, 1e5) ? { streak: input.streak } : {}), days }
}

export type Mark = 'met' | 'missed' | 'none'

/** The seven days up to the day the snapshot was made: how many met the energy goal, and each day for the dots. */
export function weekOf({ days, today }: Snapshot): { met: number; of: number; marks: Mark[] } {
  const byDay = new Map(days.map((item) => [item.day, item]))
  const points = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(today, index - 6)
    const item = byDay.get(day)
    return { day, kcal: item?.values.kcal ?? null, partial: item?.partial?.includes('kcal') ?? false, goal: item?.goal ?? null }
  })
  const marks = points.map((point): Mark => { const { met, of } = daysInGoal([point], today); return met ? 'met' : of ? 'missed' : 'none' })
  return { ...daysInGoal(points, today), marks }
}

/** Points for the chart of one value over the last days up to "end". */
export function sharedPoints({ days }: Snapshot, measure: Shared, end: Day, count: number, text: (day: Day) => { label: string; title: string }): Point[] {
  const byDay = new Map(days.map((item) => [item.day, item]))
  return Array.from({ length: count }, (_, index) => {
    const day = addDays(end, index - count + 1)
    const item = byDay.get(day)
    return { day, ...text(day), value: item?.values[measure] ?? null, partial: item?.partial?.includes(measure) ?? false }
  })
}

/** Most days in the goal first, then the longer series. Never by eating less. */
export function rank<T extends { snapshot: Snapshot }>(people: T[]): T[] {
  return [...people].sort((a, b) => weekOf(b.snapshot).met - weekOf(a.snapshot).met || (b.snapshot.streak ?? 0) - (a.snapshot.streak ?? 0) || a.snapshot.name.localeCompare(b.snapshot.name, 'de'))
}
