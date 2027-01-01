import Dexie, { type EntityTable } from 'dexie'
import type { Day } from '../core/dates'
import { findDishes, type Dish } from '../core/dish'
import type { Guess } from '../core/estimate'
import type { Fast } from '../core/fasting'
import { impliedSaturated, type Basis, type Extras, type Nutrients } from '../core/nutrition'
import type { Ingredient, Unit } from '../core/totals'
import type { Exercise, Plan, WorkoutItem } from '../core/training'
import type { Friend } from './friends'

export type Source = 'off' | 'label' | 'manual'

export interface Portion { label: string; /** in the unit of the food */ amount: number }

/** A packaged product or an own food. Own foods have the code "own:<uuid>". */
export interface Product extends Extras {
  /** 8 or 13 digits, see parseCode, or "own:…". */
  code: string
  name: string
  brand: string
  basis: Basis
  nutrients: Nutrients
  /** Where the values came from first. */
  source: Source
  /** True once the person has changed values, so a refresh must not silently replace them. */
  edited: boolean
  notes: string[]
  /** Serving and pack size from the online source. */
  portions?: Portion[]
  /** Written by version 1 only; now part of FoodPrefs. */
  lastAmount?: number | null
  savedAt: number
}

/** What the person set for any food, including built-in foods and recipes. */
export interface FoodPrefs { key: string; favorite: 0 | 1; portions: Portion[]; lastAmount: number | null; lastUsed: number }

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const
export type Meal = (typeof MEALS)[number]

/** Diary entry with a copy of the values, so later changes to a food do not rewrite the past. */
export interface Entry { id: string; date: Day; meal: Meal; key: string; name: string; unit: Unit; amount: number; per: Nutrients; createdAt: number; /** Guessed from a meal photo. */ estimated?: boolean; /** What was guessed before any correction. null: do not learn from it. */ guess?: Guess | null; /** How much of the estimated food was eaten, 0.5 for half. Already part of the amount. Absent: all of it. */ share?: number; /** Set when the entry is one part of a photographed dish. */ dish?: Dish }

export interface Recipe { id: string; name: string; portions: number; ingredients: Ingredient[]; updatedAt: number; /** Small JPEG as a data URL. */ image?: string; /** Imported ingredients that are not counted. */ skipped?: string[] }
export interface Water { id: string; date: Day; ml: number; at: number }
export interface Weight { date: Day; kg: number }
export interface Activity {
  id: string; date: Day; name: string; minutes: number | null
  /** Energy on top of resting if calculated, as typed if manual. */
  kcal: number | null
  /** Id in src/core/sports.ts. Absent: own sport, or entered before version 0.8. */
  sport?: string
  km?: number | null
  /** Metres climbed. */
  climb?: number | null
  /** Index of the effort. */
  level?: number
  /** Body weight the energy was calculated with. */
  kg?: number | null
  /** False: kcal is calculated. Otherwise typed by the person. */
  manual?: boolean
  /** Workout of the training plan this came from. Same id as the workout. */
  workout?: string
}
/** One strength training. Only one can be running (end is null). */
export interface Workout {
  id: string; date: Day; routine: string; name: string; start: number; end: number | null
  items: WorkoutItem[]
  /** Position on screen, to go on after the app was closed. */
  at: number
  /** Training time so far in ms, without long gaps. */
  active: number
  /** Last ticked set, or the start. */
  last: number
  /** The pause ends then. */
  restUntil: number | null
}
export interface Steps { date: Day; count: number }
export interface Setting { key: string; value: unknown }
/** Technical log for bug reports. Never exported. */
export interface LogEntry { id: number; at: number; text: string }

// The database keeps the app's first working title: renaming it would lose stored entries.
export const db = new Dexie('krume') as Dexie & {
  products: EntityTable<Product, 'code'>
  prefs: EntityTable<FoodPrefs, 'key'>
  entries: EntityTable<Entry, 'id'>
  recipes: EntityTable<Recipe, 'id'>
  water: EntityTable<Water, 'id'>
  weights: EntityTable<Weight, 'date'>
  activities: EntityTable<Activity, 'id'>
  steps: EntityTable<Steps, 'date'>
  fasts: EntityTable<Fast, 'id'>
  settings: EntityTable<Setting, 'key'>
  plans: EntityTable<Plan, 'id'>
  /** Own exercises. The built-in ones are in src/core/training.ts. */
  exercises: EntityTable<Exercise, 'id'>
  workouts: EntityTable<Workout, 'id'>
  /** Connections to friends. Never exported. */
  friends: EntityTable<Friend, 'id'>
  log: EntityTable<LogEntry, 'id'>
}

// Never change a published version. Add the next one with an upgrade instead.
db.version(1).stores({ products: 'code, savedAt', log: '++id' })
db.version(2).stores({
  prefs: 'key, favorite, lastUsed',
  entries: 'id, date, key',
  recipes: 'id, updatedAt',
  water: 'id, date',
  weights: 'date',
  activities: 'id, date',
  steps: 'date',
  fasts: 'id, start',
  settings: 'key',
}).upgrade(async (transaction) => {
  const products = (await transaction.table('products').toArray()) as Product[]
  await transaction.table('prefs').bulkPut(products.map((product): FoodPrefs => (
    { key: product.code, favorite: 0, portions: [], lastAmount: product.lastAmount ?? null, lastUsed: product.savedAt })))
})
// Entries of one photo become one dish.
db.version(3).upgrade((transaction) => addDishes(transaction.table('entries') as unknown as typeof db.entries))
// Training plan. Nothing that was there before changes.
db.version(4).stores({ plans: 'id', exercises: 'id', workouts: 'id, date' })

// Saturated fat. It is unknown in what was stored so far, unless there is no fat at all.
db.version(5).upgrade(async (transaction) => {
  await transaction.table('products').toCollection().modify((row) => addSaturated('products', row))
  await transaction.table('entries').toCollection().modify((row) => addSaturated('entries', row))
  await transaction.table('recipes').toCollection().modify((row) => addSaturated('recipes', row))
})

// Friends. Nothing that was there before changes.
db.version(6).stores({ friends: 'id' })

/** Adds saturated fat to a row from before it was stored: unknown, or 0 without any fat. Also for backups, so the row may be damaged. */
export function addSaturated(table: string, row: any): void {
  const values = table === 'products' ? [row?.nutrients] : table === 'entries' ? [row?.per] : table === 'recipes' && Array.isArray(row?.ingredients) ? row.ingredients.map((item: any) => item?.per) : []
  for (const per of values) if (typeof per === 'object' && per !== null && per.saturated === undefined) per.saturated = impliedSaturated(per.fat)
}

/** Also for backups from before dishes were stored. */
export async function addDishes(table: EntityTable<Entry, 'id'>): Promise<void> {
  const dishes = findDishes(await table.where('key').startsWith('photo:').toArray())
  await table.where('id').anyOf([...dishes.keys()]).modify((entry) => { entry.dish = dishes.get(entry.id)! })
}

export const newId = () => crypto.randomUUID()

export async function log(text: string): Promise<void> {
  const id = await db.log.add({ at: Date.now(), text } as LogEntry)
  if (id % 50 === 0) await db.log.where('id').below(id - 500).delete()
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  return ((await db.settings.get(key))?.value as T | undefined) ?? fallback
}
export const setSetting = (key: string, value: unknown) => db.settings.put({ key, value })
