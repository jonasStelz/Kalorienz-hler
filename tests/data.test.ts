import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import Dexie from 'dexie'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { groupDishes } from '../src/core/dish'
import { emptyNutrients } from '../src/core/nutrition'
import { BackupError, createBackup, parseBackup, restoreBackup } from '../src/data/backup'
import { forgetCorrections, latestCorrections, setShare } from '../src/data/corrections'
import { addDishes, db, getSetting, setSetting, type Product } from '../src/data/db'
import { loadDays } from '../src/data/days'
import { changePrefs, deleteFood, fillSaturated, getPrefs, ownFoods } from '../src/data/foods'

const product: Product = {
  code: '4000417025005', name: 'Riegel', brand: 'X', basis: 'g', nutrients: { ...emptyNutrients(), kcal: 500 },
  source: 'off', edited: false, notes: [], savedAt: 1000,
}

// As stored before saturated fat was known to the app.
const before10 = (kcal: number, fat: number | null) => ({ kcal, fat, carbs: 1, sugar: 1, protein: 1, salt: 0 })

beforeAll(async () => {
  // The database exactly as version 0.1 of the app created it on the phones.
  const old = new Dexie('krume')
  old.version(1).stores({ products: 'code, savedAt', log: '++id' })
  await old.table('products').bulkAdd([{ ...product, lastAmount: 45 }, { ...product, code: '96385074', savedAt: 2000, lastAmount: null, nutrients: before10(40, 0) }, { ...product, code: '96385081', nutrients: before10(90, 5) }])
  await old.table('log').add({ at: 1, text: 'alt' })
  old.close()
})

it('upgrades the first version without losing products', async () => {
  expect(await db.products.count()).toBe(3)
  expect((await db.products.get('96385074'))!.nutrients).toEqual({ ...before10(40, 0), saturated: 0 })
  expect((await db.products.get('96385081'))!.nutrients).toEqual({ ...before10(90, 5), saturated: null })
  expect((await db.products.get(product.code))!.nutrients.kcal).toBe(500)
  expect(await getPrefs(product.code)).toEqual({ key: product.code, favorite: 0, portions: [], lastAmount: 45, lastUsed: 1000 })
  expect(await db.log.count()).toBe(1)
})

const entry = (id: string, date: string, createdAt = 1) => ({ id, date, meal: 'lunch' as const, key: product.code, name: 'Riegel', unit: 'g' as const, amount: 50, per: product.nutrients, createdAt })

describe('data', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    await db.products.add(product)
    await db.entries.bulkAdd([entry('b', '2026-12-23', 2), entry('a', '2026-12-23', 1), entry('c', '2026-12-24')])
    await db.weights.add({ date: '2026-12-23', kg: 80.5 })
    await db.water.add({ id: 'w', date: '2026-12-23', ml: 300, at: 5 })
    await db.activities.add({ id: 's', date: '2026-12-23', name: 'Laufen', minutes: 30, kcal: null })
    await db.steps.add({ date: '2026-12-23', count: 8000 })
    await db.fasts.bulkAdd([{ id: 'f1', start: 1e12, end: 1e12 + 1e7, goalHours: 16 }, { id: 'f2', start: 2e12, end: null, goalHours: 16 }])
    await db.recipes.add({ id: 'r', name: 'Brei', portions: 2, ingredients: [{ key: product.code, name: 'Riegel', unit: 'g', amount: 100, per: product.nutrients }], updatedAt: 1 })
    await changePrefs(product.code, { favorite: 1, lastAmount: 50 })
    await setSetting('goals', { kcal: 2000, fat: null, carbs: null, protein: null, water: 2000, addActivity: false })
  })

  it('collects a day', async () => {
    const days = await loadDays('2026-12-01', '2026-12-23')
    expect([...days.keys()]).toEqual(['2026-12-23'])
    const day = days.get('2026-12-23')!
    expect(day.entries.map((item) => item.id)).toEqual(['a', 'b'])
    expect(day.totals.kcal).toEqual({ value: 500, partial: false })
    expect(day.totals.fat.partial).toBe(true)
    expect(day).toMatchObject({ waterMl: 300, activityKcal: 0, steps: { count: 8000 } })
  })

  it('keeps diary entries when a food is deleted', async () => {
    await deleteFood(product.code)
    expect((await ownFoods()).map((food) => food.key)).toEqual(['recipe:r'])
    expect(await db.entries.count()).toBe(3)
  })

  it('restores an export exactly on an empty device', async () => {
    const before = await createBackup()
    const file = JSON.stringify(before)
    await Promise.all(db.tables.map((table) => table.clear()))
    await restoreBackup(parseBackup(file), 'replace')
    expect((await createBackup()).data).toEqual(before.data)
    // Unknown stays unknown on the way through the file.
    expect((await db.entries.get('a'))!.per.salt).toBeNull()
  })

  it('merges without losing local entries and keeps one running fast', async () => {
    const backup = parseBackup(JSON.stringify(await createBackup()))
    await db.entries.delete('a')
    await db.entries.add(entry('new', '2026-12-25'))
    await db.fasts.clear()
    await db.fasts.add({ id: 'f3', start: 2.1e12, end: null, goalHours: 12 })
    await restoreBackup(backup, 'merge')
    expect((await db.entries.toCollection().primaryKeys()).sort()).toEqual(['a', 'b', 'c', 'new'])
    expect((await db.fasts.toArray()).filter((fast) => fast.end === null).map((fast) => fast.id)).toEqual(['f3'])
  })

  it('does not reopen a fast that has ended since the backup', async () => {
    const backup = parseBackup(JSON.stringify(await createBackup()))
    await db.fasts.update('f2', { end: 2e12 + 1e7 })
    await restoreBackup(backup, 'merge')
    expect((await db.fasts.get('f2'))!.end).toBe(2e12 + 1e7)
  })

  it('accepts everything the views can store', async () => {
    const big = { kcal: 10_000, fat: 1000, saturated: 1000, carbs: 1000, sugar: 1000, protein: 1000, salt: 1000 }
    await db.products.put({ ...product, code: 'own:x', name: 'n'.repeat(9000), nutrients: big, portions: [{ label: '', amount: 5000 }], alcohol: null })
    // 100 kg of an ingredient in 0.1 portions, 100 portions eaten
    await db.recipes.put({ id: 'huge', name: 'x', portions: 0.1, ingredients: Array.from({ length: 1001 }, () => ({ key: 'own:x', name: 'x', unit: 'g' as const, amount: 100_000, per: big })), updatedAt: 1 })
    await db.entries.put({ ...entry('huge', '2026-12-23'), unit: 'portion' as never, amount: 100, per: { ...big, kcal: 1e11 } })
    await db.entries.put({ ...entry('photo', '2026-12-23'), key: 'photo:1', estimated: true, guess: { name: 'x', grams: 5, kcal: null } })
    await db.entries.put({ ...entry('photo2', '2026-12-23'), key: 'photo:2', estimated: true, guess: null, share: 0.5, dish: { id: 'd', name: 'Teller' } })
    await db.steps.put({ date: '2026-12-22', count: 0 })
    await db.activities.put({ id: 'z', date: '2026-12-22', name: 'x', minutes: 0, kcal: 0 })
    await changePrefs('own:x', { portions: [{ label: 'Stück', amount: 0.5 }] })
    await setSetting('profile', { sex: 'f', birthYear: 1990, heightCm: 170, weightKg: 60, pal: 1.4, weeklyKg: -0.5, fatPercent: 30, carbsPercent: 50, proteinPercent: 20 })
    await setSetting('fasting', { fastHours: 72, eatHours: 0.5 })
    await setSetting('forecast', { deficit: 450, targetKg: null })
    await setSetting('lastBackup', Date.now())
    const before = await createBackup()
    expect(parseBackup(JSON.stringify(before)).data).toEqual(before.data)
  })

  it('replaces everything', async () => {
    const backup = parseBackup(JSON.stringify(await createBackup()))
    await db.entries.add(entry('new', '2026-12-25'))
    await restoreBackup(backup, 'replace')
    expect(await db.entries.count()).toBe(3)
  })

  it('refuses damaged or foreign files with a reason', async () => {
    const good = JSON.parse(JSON.stringify(await createBackup()))
    const damaged = (change: (file: any) => void) => { const file = structuredClone(good); change(file); return () => parseBackup(JSON.stringify(file)) }
    expect(() => parseBackup('{')).toThrow(BackupError)
    expect(() => parseBackup('[]')).toThrow('keine Sicherung')
    expect(damaged((file) => { file.app = 'other' })).toThrow('keine Sicherung')
    expect(damaged((file) => { file.format = 99 })).toThrow('neueren Version')
    expect(damaged((file) => { file.data.entries[1].amount = '50' })).toThrow('entries, Eintrag 2')
    expect(damaged((file) => { file.data.entries[0].date = '2026-02-30' })).toThrow(BackupError)
    expect(damaged((file) => { delete file.data.products[0].nutrients.salt })).toThrow(BackupError)
    expect(damaged((file) => { file.data.fasts[0].end = null })).toThrow('laufende')
    expect(damaged((file) => { file.data.settings[0].value.kcal = 'viel' })).toThrow(BackupError)
  })

  it('leaves the device unchanged if an import fails half way', async () => {
    const backup = await createBackup()
    backup.data.settings = [{ value: 1 }]
    await expect(restoreBackup(backup, 'replace')).rejects.toThrow()
    expect(await db.entries.count()).toBe(3)
    expect((await getSetting<{ kcal: number }>('goals', { kcal: 0 })).kcal).toBe(2000)
  })
})

it('learns from corrected photo estimates only', async () => {
  await db.entries.clear()
  const photo = (id: string, amount: number, guess?: object | null) => ({ id, date: '2026-12-24', meal: 'lunch', key: `photo:${id}`, name: 'Spaghetti', unit: 'g', amount,
    per: { ...emptyNutrients(), kcal: 150 }, createdAt: Number(id), estimated: true, ...(guess !== undefined && { guess }) })
  const guess = { name: 'Spaghetti', grams: 280, kcal: 150 }
  await db.entries.bulkAdd([photo('1', 350, guess), photo('2', 281, guess), photo('3', 100, null), photo('4', 90), photo('5', 200, guess)] as never[])
  expect((await latestCorrections()).map((item) => item.id)).toEqual(['5', '1'])
  await forgetCorrections(['5'])
  expect((await latestCorrections()).map((item) => item.id)).toEqual(['1'])
  expect(await db.entries.count()).toBe(5)
})

it('scales a whole dish afterwards without taking that for a wrong estimate', async () => {
  await db.entries.clear()
  const part = (id: string, amount: number, rest = {}) => ({ id, date: '2027-01-01', meal: 'lunch', key: `photo:${id}`, name: id, unit: 'g', amount,
    per: { ...emptyNutrients(), kcal: 150 }, createdAt: 1, estimated: true, dish: { id: 'd', name: 'Teller' }, ...rest })
  const guess = (name: string, grams: number) => ({ name, grams, kcal: 150 })
  await db.entries.bulkAdd([part('a', 280, { guess: guess('a', 280) }), part('b', 200, { guess: guess('b', 100) }), part('c', 90), part('d', 50, { guess: null }), part('other', 70)] as never[])
  const ids = ['a', 'b', 'c', 'd']
  const amounts = async () => (await db.entries.bulkGet([...ids, 'other'])).map((entry) => Math.round(entry!.amount * 1000) / 1000)
  await setShare(ids, 0.5)
  expect(await amounts()).toEqual([140, 100, 45, 25, 70])
  // Always from the full plate, not from what was set before.
  await setShare(ids, 0.33)
  await setShare(ids, 1.5)
  expect(await amounts()).toEqual([420, 300, 135, 75, 70])
  const learned = await latestCorrections()
  expect(learned.map((item) => item.id)).toEqual(['b'])
  expect(learned[0]!.correction.actual.grams).toBeCloseTo(200)
  expect((await db.entries.get('d'))!.guess).toBeNull()
  await setShare(ids, 1)
  expect(await amounts()).toEqual([280, 200, 90, 50, 70])
})

it('counts tea from the meals as water and follows changes', async () => {
  const day = '2026-11-02'
  await db.entries.add({ id: 'tea', date: day, meal: 'snack', key: 'photo:tea', name: 'Früchtetee, aufgegossen', unit: 'g', amount: 200, per: { ...emptyNutrients(), kcal: 2 }, createdAt: 1, estimated: true })
  await db.water.add({ id: 'glass', date: day, ml: 250, at: 1 })
  const water = async () => { const data = (await loadDays(day, day)).get(day)!; return [data.waterMl, data.drinksMl] }
  expect(await water()).toEqual([450, 200])
  await db.entries.update('tea', { amount: 300 })
  expect(await water()).toEqual([550, 300])
  await db.entries.delete('tea')
  expect(await water()).toEqual([250, 0])
})

it('turns the foods of an old photo into one dish', async () => {
  await db.entries.clear()
  const photo = (id: string, name: string, kcal: number, amount: number, createdAt: number, rest = {}) => ({ id, date: '2026-12-24', meal: 'lunch', key: `photo:${id}`, name, unit: 'g', amount,
    per: { ...emptyNutrients(), kcal }, createdAt, estimated: true, ...rest })
  const old = [photo('c', 'Geriebener Hartkäse', 400, 15, 1002), photo('a', 'Spaghetti, gekocht', 150, 280, 1000), photo('b', 'Sauce Bolognese', 110, 200, 1001), photo('d', 'Apfelschorle', 28, 300, 1003),
    photo('e', 'Apfel', 50, 100, 5000), photo('f', 'Reis', 130, 100, 9000), photo('g', 'Curry', 130, 100, 9001, { meal: 'dinner' }), { ...photo('h', 'Brot', 200, 50, 1001), key: '4000417025005' }]
  await db.entries.bulkAdd(old as never[])
  await addDishes(db.entries)
  const dish = { id: 'a', name: 'Spaghetti mit Sauce Bolognese' }
  const after = await db.entries.toArray()
  expect(after.map((item) => [item.id, item.dish])).toEqual([['a', dish], ['b', dish], ['c', dish], ...['d', 'e', 'f', 'g', 'h'].map((id) => [id, undefined])])
  expect(after.map(({ dish: _dish, ...rest }) => rest)).toEqual([...old].sort((a, b) => (a.id < b.id ? -1 : 1)))
  // A backup from before gets the same treatment.
  const backup = parseBackup(JSON.stringify(await createBackup()))
  for (const item of backup.data.entries) delete item.dish
  await restoreBackup(backup, 'replace')
  expect((await db.entries.get('b'))!.dish).toEqual(dish)
  expect(groupDishes(after).map((row) => row.entries.length)).toEqual([3, 1, 1, 1, 1, 1])
})

it('adds saturated fat to a backup from before, from the food table where it can', async () => {
  vi.stubGlobal('document', { baseURI: 'http://localhost/' })
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/bls.json', 'utf8')))
  await Promise.all(db.tables.map((table) => table.clear()))
  const old = (id: string, key: string) => ({ ...entry(id, '2026-12-23'), key, per: before10(348, 6.65) })
  const data = { entries: [old('oats', 'bls:C133000'), old('bar', '4000417025005')], recipes: [{ id: 'r', name: 'Brei', portions: 1, updatedAt: 1, ingredients: [{ key: 'bls:C133000', name: 'Hafer', unit: 'g', amount: 50, per: before10(348, 6.65) }] }] }
  await restoreBackup(parseBackup(JSON.stringify({ app: 'kalorientracker', format: 2, exportedAt: '', data })), 'replace')
  expect((await db.entries.get('oats'))!.per).toEqual({ ...before10(348, 6.65), saturated: 1.34 })
  expect((await db.recipes.get('r'))!.ingredients[0]!.per.saturated).toBe(1.34)
  // A scanned product stays unknown, and there is nothing left to do.
  expect((await db.entries.get('bar'))!.per.saturated).toBeNull()
  expect(await fillSaturated()).toBe(false)
  vi.unstubAllGlobals()
})
