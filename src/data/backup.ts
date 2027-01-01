import { isDay, toDay } from '../core/dates'
import { NUTRIENTS } from '../core/nutrition'
import { isRecipeImage } from '../core/recipeImport'
import { ALL_EQUIPMENT, GOALS, GROUPS } from '../core/training'
import { addDishes, addSaturated, db, MEALS, setSetting } from './db'
import { fillSaturated } from './foods'

/** 2: training plan, own exercises and workouts. Older versions of the app would lose them silently, so they must refuse the file. */
export const BACKUP_FORMAT = 2
const APP = 'kalorientracker'

/** Everything the person entered or saved. The technical log stays out. */
const TABLES = ['products', 'prefs', 'entries', 'recipes', 'water', 'weights', 'activities', 'steps', 'fasts', 'settings', 'plans', 'exercises', 'workouts'] as const
type TableName = (typeof TABLES)[number]
type Row = Record<string, unknown>
export type BackupData = Record<TableName, Row[]>
export interface Backup { app: string; format: number; exportedAt: string; data: BackupData }

export async function createBackup(): Promise<Backup> {
  const data = {} as BackupData
  await db.transaction('r', TABLES.map((name) => db.table(name)), async () => {
    for (const name of TABLES) data[name] = await db.table(name).toArray()
  })
  return { app: APP, format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), data }
}

export const backupFileName = () => `kalorientracker-${toDay()}.json`

export class BackupError extends Error {}

type Check = (value: unknown) => boolean
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value)
const text: Check = (value) => typeof value === 'string'
const id: Check = (value) => typeof value === 'string' && value.length > 0 && value.length <= 200
const amount: Check = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const time: Check = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1e14
const day: Check = isDay
const orNull = (check: Check): Check => (value) => value === null || check(value)
const optional = (check: Check): Check => (value) => value === undefined || value === null || check(value)
const oneOf = (...allowed: unknown[]): Check => (value) => allowed.includes(value)
const listOf = (check: Check): Check => (value) => Array.isArray(value) && value.every(check)
const shape = (fields: Record<string, Check>): Check => (value) => isRow(value) && Object.entries(fields).every(([key, check]) => check(value[key]))
const nutrients = shape(Object.fromEntries(NUTRIENTS.map((key) => [key, orNull(amount)])))
const portion = shape({ label: text, amount })
const unit = oneOf('g', 'ml', 'portion')

const goals = shape({ kcal: orNull(amount), fat: orNull(amount), carbs: orNull(amount), protein: orNull(amount), water: orNull(amount), addActivity: oneOf(true, false) })
const signed: Check = (value) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e6
const profile = shape({
  sex: oneOf('f', 'm'), birthYear: amount, heightCm: amount, weightKg: amount, pal: amount, weeklyKg: signed,
  fatPercent: amount, carbsPercent: amount, proteinPercent: amount,
})
const hours: Check = (value) => typeof value === 'number' && value > 0 && value <= 1000
const SETTINGS: Record<string, Check> = { goals, profile, forecast: shape({ deficit: orNull(amount), targetKg: orNull(amount) }), fasting: shape({ fastHours: hours, eatHours: hours }), lastBackup: time, ingredientChoices: (value) => isRow(value) && Object.values(value).every(shape({ key: id, per: orNull(amount) })) }

const weekday: Check = (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 7
const count: Check = (value) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100_000
const flag = optional(oneOf(true, false))
const exercise = { id, name: text, group: oneOf(...Object.keys(GROUPS)), kind: oneOf('weight', 'reps', 'time'), each: flag }
const routineItem = { ...exercise, slot: id, sets: count, min: count, max: count, step: amount, swapped: flag, edited: flag }

const CHECKS: Record<TableName, Check> = {
  products: shape({
    code: id, name: text, brand: text, basis: oneOf('g', 'ml'), nutrients, source: oneOf('off', 'label', 'manual'), edited: oneOf(true, false),
    notes: listOf(text), portions: optional(listOf(portion)), alcohol: optional(amount), fiber: optional(amount), lastAmount: optional(amount), savedAt: time,
  }),
  prefs: shape({ key: id, favorite: oneOf(0, 1), portions: listOf(portion), lastAmount: orNull(amount), lastUsed: time }),
  entries: shape({ id, date: day, meal: oneOf(...MEALS), key: id, name: text, unit, amount, per: nutrients, createdAt: time, estimated: optional(oneOf(true, false)), guess: optional(shape({ name: text, grams: amount, kcal: orNull(amount) })), share: optional((value) => amount(value) && (value as number) > 0), dish: optional(shape({ id, name: text })) }),
  recipes: shape({
    id, name: text, portions: (value) => amount(value) && (value as number) > 0,
    ingredients: listOf(shape({ key: id, name: text, unit, amount, per: nutrients })), updatedAt: time,
    image: optional(isRecipeImage), skipped: optional(listOf(text)),
  }),
  water: shape({ id, date: day, ml: amount, at: time }),
  weights: shape({ date: day, kg: amount }),
  activities: shape({ id, date: day, name: text, minutes: orNull(amount), kcal: orNull(amount), sport: optional(id), km: optional(amount), climb: optional(amount), level: optional(amount), kg: optional(amount), manual: optional(oneOf(true, false)), workout: optional(id) }),
  steps: shape({ date: day, count: amount }),
  fasts: shape({ id, start: time, end: orNull(time), goalHours: hours }),
  plans: (value) => shape({
    id: oneOf('current'), sports: listOf(shape({ key: id, name: text, perWeek: weekday, since: day })), equipment: listOf(oneOf(...ALL_EQUIPMENT)), goal: oneOf(...Object.keys(GOALS)),
    days: listOf(weekday), slots: listOf(shape({ day: weekday, key: id })), routines: listOf(shape({ id, name: text, items: listOf(shape(routineItem)), removed: listOf(text) })),
  })(value) && (value as { slots: Row[] }).slots.every((slot) => (value as { sports: Row[] }).sports.some((sport) => sport.key === slot.key)),
  exercises: shape(exercise),
  workouts: shape({
    id, date: day, routine: id, name: text, start: time, end: orNull(time), at: count, active: amount, last: time, restUntil: orNull(time),
    items: listOf(shape({ ...routineItem, raised: flag, list: listOf(shape({ kg: orNull(amount), count: orNull(amount), done: oneOf(true, false) })) })),
  }),
  // Unknown settings come from other versions and are dropped, not refused.
  settings: (value) => isRow(value) && typeof value.key === 'string' && (!(value.key in SETTINGS) || SETTINGS[value.key]!(value.value)),
}

/** Reads and checks a backup file completely before anything is written. */
export function parseBackup(content: string): Backup {
  let file: unknown
  try { file = JSON.parse(content) } catch { throw new BackupError('Die Datei ist beschädigt oder keine Sicherung.') }
  if (!isRow(file) || file.app !== APP || !isRow(file.data)) throw new BackupError('Das ist keine Sicherung dieser App.')
  if (typeof file.format !== 'number' || !Number.isInteger(file.format) || file.format < 1) throw new BackupError('Das Format der Sicherung ist unbekannt.')
  if (file.format > BACKUP_FORMAT) throw new BackupError('Die Sicherung stammt aus einer neueren Version der App. Bitte aktualisiere zuerst die App.')
  const data = {} as BackupData
  for (const name of TABLES) {
    const rows = file.data[name] ?? []
    if (!Array.isArray(rows)) throw new BackupError(`Die Sicherung ist beschädigt (${name}).`)
    rows.forEach((row, index) => {
      addSaturated(name, row)
      if (!CHECKS[name](row)) throw new BackupError(`Die Sicherung ist beschädigt (${name}, Eintrag ${index + 1}). Es wurde nichts geändert.`)
    })
    data[name] = name === 'settings' ? rows.filter((row: Row) => String(row.key) in SETTINGS) : rows
  }
  if (data.fasts.filter((fast) => fast.end === null).length > 1) throw new BackupError('Die Sicherung ist beschädigt (mehrere laufende Fastenzeiten).')
  if (data.workouts.filter((workout) => workout.end === null).length > 1) throw new BackupError('Die Sicherung ist beschädigt (mehrere laufende Trainings).')
  return { app: APP, format: file.format, exportedAt: text(file.exportedAt) ? String(file.exportedAt) : '', data }
}

/**
 * "replace" makes the device equal to the file. "merge" adds the file; entries with the
 * same id are taken from the file. All or nothing: an error leaves the device unchanged.
 */
export async function restoreBackup(backup: Backup, mode: 'replace' | 'merge'): Promise<void> {
  await db.transaction('rw', TABLES.map((name) => db.table(name)), async () => {
    const localWorkouts = mode === 'merge' ? await db.workouts.toArray() : []
    const localFasts = mode === 'merge' ? await db.fasts.toArray() : []
    for (const name of TABLES) {
      if (mode === 'replace') await db.table(name).clear()
      let rows = backup.data[name]
      // A running fast from the file must not reopen or overlap what happened here since.
      if (name === 'fasts') rows = rows.filter((fast) => fast.end !== null || !localFasts.some((local) => local.id === fast.id || local.end === null || local.end > (fast.start as number)))
      // The same for a running training.
      if (name === 'workouts') rows = rows.filter((workout) => workout.end !== null || !localWorkouts.some((local) => local.id === workout.id || local.end === null))
      await db.table(name).bulkPut(rows)
    }
    await addDishes(db.entries)
  })
  // Only an addition: without the food table the values stay unknown.
  await fillSaturated().catch(() => false)
}

export const markBackup = () => setSetting('lastBackup', Date.now())
