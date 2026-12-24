import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ROWS, understand } from '../src/core/ingredients'
import { emptyNutrients } from '../src/core/nutrition'
import { convert, isRecipeImage, parseRecipe, toQuantity } from '../src/core/recipeImport'
import { createBackup, parseBackup } from '../src/data/backup'
import { db } from '../src/data/db'
import { getFood } from '../src/data/foods'
import { draftFrom, isOpen, saveImport, setFood, toIngredients } from '../src/data/recipeImport'

const table = readFileSync('public/bls.json', 'utf8')
const rows = JSON.parse(table) as [string, string, number | null][]
vi.stubGlobal('document', { baseURI: 'http://localhost/' })
vi.stubGlobal('fetch', async () => new Response(table))

const item = (name: string, amount: number | null = null, unit: string | null = null) => ({ name, amount, unit, optional: false })
const recipe = (...ingredients: ReturnType<typeof item>[]) => ({ type: 'kalorientracker-recipe', version: 1, title: 'Linsensuppe', servings: 4, ingredients })
const draft = (...ingredients: ReturnType<typeof item>[]) => draftFrom(parseRecipe(JSON.stringify(recipe(...ingredients))))

describe('reading a copied recipe', () => {
  it('takes the agreed format and ignores the rest', () => {
    const image = 'data:image/jpeg;base64,/9j/4AAQ'
    expect(parseRecipe(` ${JSON.stringify({ ...recipe(item(' Rote  Linsen', 250, 'g'), item('Salz')), steps: ['x'], image })}\n`))
      .toEqual({ title: 'Linsensuppe', servings: 4, ingredients: [item('Rote Linsen', 250, 'g'), item('Salz')], image })
  })
  it('refuses other text', () => {
    for (const text of ['', 'Hallo', '[]', '{}', '{"type":"x","ingredients":[]}', JSON.stringify(recipe())]) expect(() => parseRecipe(text)).toThrow()
    expect(() => parseRecipe(JSON.stringify({ ...recipe(item('Salz')), version: 2 }))).toThrow(/neuere/)
  })
  it('treats unusable values as missing', () => {
    const read = parseRecipe(JSON.stringify({ ...recipe({ ...item('Mehl'), amount: '1/2' as never }, item('Ei', -1)), servings: 0, image: 'https://example.org/a.jpg' }))
    expect(read).toMatchObject({ servings: null, image: null })
    expect(read.ingredients.map((entry) => entry.amount)).toEqual([null, null])
  })
  it('accepts only embedded JPEG pictures', () => {
    expect(isRecipeImage('data:image/svg+xml;base64,AAAA')).toBe(false)
    expect(isRecipeImage(`data:image/jpeg;base64,${'A'.repeat(300_000)}`)).toBe(false)
  })
})

describe('amounts', () => {
  const grams = (amount: number | null, unit: string | null, weights = {}) => convert(toQuantity(amount, unit), 'g', weights)
  it('converts units', () => {
    expect(grams(25, 'dag')).toEqual({ amount: 250, rough: false })
    expect(grams(1.5, 'kg')).toEqual({ amount: 1500, rough: false })
    expect(grams(2, 'EL', { ml: 0.92 })).toEqual({ amount: 27.6, rough: true })
    expect(grams(2, null, { stk: 80 })).toEqual({ amount: 160, rough: true })
    expect(convert(toQuantity(2, 'dl'), 'ml', {})).toEqual({ amount: 200, rough: false })
  })
  it('never guesses', () => {
    for (const [amount, unit] of [[null, 'g'], [2, 'Stk'], [1, 'Pkg'], [200, 'ml'], [1, 'Handvoll']] as const) expect(grams(amount, unit)).toBeNull()
    expect(convert(toQuantity(100, 'g'), 'ml', {})).toBeNull()
  })
})

describe('ingredient names', () => {
  it('has only existing foods with energy', () => {
    for (const [names, codes, , can] of ROWS) for (const code of [...codes.split(' '), can ?? []].flat())
      expect(rows.find((row) => row[0] === code)?.[2], `${names}: ${code}`).toEqual(expect.any(Number))
  })
  it('sees through words that do not matter, but not through others', () => {
    expect(understand('Zwiebel, fein gehackt', 'stk', 1).known?.codes).toEqual(['G480100'])
    expect(understand('frische große Eier', 'stk', 2).known?.codes).toEqual(['E111100'])
    expect(understand('getrocknete Tomaten', 'g', 50).known).toBeNull()
    expect(understand('Kichererbsen (Dose)', 'g', 400).known?.codes).toEqual(['H720902'])
    expect(understand('Linsen', 'dose', 1).known?.codes).toEqual(['H730902'])
  })
  it('leaves out traces only', () => {
    expect(understand('Salz und Pfeffer', 'stk', null).trace).toBe(true)
    expect(understand('Paprika edelsüß', 'tl', 1).trace).toBe(true)
    expect(understand('Paprika', 'stk', 1).trace).toBe(false)
    expect(understand('Salz', 'tl', 1)).toMatchObject({ trace: false, known: { codes: ['R111000'] } })
    expect(understand('Olivenöl', 'stk', null).trace).toBe(false)
  })
})

describe('import', () => {
  beforeEach(async () => { await Promise.all(db.tables.map((entry) => entry.clear())) })

  it('calculates a plain recipe without questions', async () => {
    const result = await draft(item('Rote Linsen', 250, 'g'), item('Karotten', 2, 'Stk'), item('Salz'), item('Wasser', 1, 'l'))
    expect(result.lines.map((line) => [line.food?.name, line.amount, line.rough, line.skipped])).toEqual([
      ['Linse rot reif', 250, false, false], ['Karotte/Möhre, roh', 160, true, false], ['Speisesalz/Siedesalz/Tafelsalz', null, false, true], ['Trinkwasser', 1000, false, true]])
    const id = await saveImport(result, null)
    const saved = (await db.recipes.get(id))!
    expect(saved).toMatchObject({ name: 'Linsensuppe', portions: 4, skipped: ['Salz', 'Wasser'] })
    expect((await getFood(`recipe:${id}`))!.per.kcal).toBeCloseTo((250 * 3.34 + 160 * 0.4) / 4, 0)
  })
  it('keeps unclear ingredients open', async () => {
    const result = await draft(item('Kichererbsen', 250, 'g'), item('Olivenöl'), item('Zauberpulver', 3, 'g'), item('Quittenkäse', 1, 'Pkg'))
    expect(result.lines.every(isOpen)).toBe(true)
    expect(result.lines[0]!.suggestions).toHaveLength(2)
    expect(toIngredients(result)).toEqual([])
  })
  it('remembers choices and corrected weights', async () => {
    const first = await draft(item('Topfen', 250, 'g'), item('Karotten', 2, 'Stk'))
    setFood(first.lines[0]!, first.lines[0]!.suggestions[1]!)
    first.lines[0]!.chosen = true
    Object.assign(first.lines[1]!, { amount: 100, chosen: true })
    await saveImport(first, null)
    const second = await draft(item('Topfen', 500, 'g'), item('Karotten', 3, 'Stk'))
    expect(second.lines.map((line) => [line.food?.key, line.amount])).toEqual([['bls:M713300', 500], ['bls:G620100', 150]])
    const backup = await createBackup()
    expect(parseBackup(JSON.stringify(backup)).data).toEqual(JSON.parse(JSON.stringify(backup.data)))
  })
  it('prefers an own product with the same name', async () => {
    await db.products.add({ code: 'own:1', name: 'Hafermilch', brand: '', basis: 'ml', nutrients: { ...emptyNutrients(), kcal: 45 }, source: 'manual', edited: true, notes: [], savedAt: 1 })
    expect((await draft(item('Hafermilch', 2, 'dl'))).lines[0]).toMatchObject({ food: { key: 'own:1' }, amount: 200, rough: false })
  })
  it('keeps the picture when a recipe is replaced without one', async () => {
    const first = await draft(item('Honig', 100, 'g'))
    const id = await saveImport({ ...first, image: 'data:image/jpeg;base64,/9j/4AAQ' }, null)
    await saveImport(first, id)
    expect(await db.recipes.count()).toBe(1)
    expect((await db.recipes.get(id))!.image).toBe('data:image/jpeg;base64,/9j/4AAQ')
  })
})
