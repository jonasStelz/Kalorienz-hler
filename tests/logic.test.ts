import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dayHeading, addDays, daysBetween, isDay, periodRange, shiftPeriod, toDay } from '../src/core/dates'
import { emptyNutrients } from '../src/core/nutrition'
import { CAFFEINE_LIMIT, caffeineOf, COFFEES } from '../src/core/caffeine'
import { drinkUnit, waterOf } from '../src/core/drinks'
import { parseEstimates } from '../src/core/estimate'
import { checkFast, fastingState, formatDuration, HOUR, type Fast } from '../src/core/fasting'
import { daysToLose, lossAfter, lowestWeight, maxDeficit } from '../src/core/forecast'
import { computeGoals, NO_GOALS, type Profile } from '../src/core/goals'
import { findIssues, type Nutrients } from '../src/core/nutrition'
import { search, spellings } from '../src/core/search'
import { SYNONYMS } from '../src/core/synonyms'
import { axis, goalFor, series } from '../src/core/stats'
import { addUp, perPortion, scale } from '../src/core/totals'
import { emptyDay } from '../src/data/days'

const oats: Nutrients = { kcal: 370, fat: 7, saturated: 1.2, carbs: 59, sugar: 0.7, protein: 13.5, salt: 0.02 }

describe('amounts', () => {
  it('scales g, ml and portions', () => {
    expect(scale(oats, 'g', 40).kcal).toBeCloseTo(148)
    expect(scale(oats, 'ml', 250).protein).toBeCloseTo(33.75)
    expect(scale(oats, 'portion', 1.5).kcal).toBeCloseTo(555)
  })
  it('marks sums with unknown parts instead of counting them as 0', () => {
    const totals = addUp([oats, { ...oats, salt: null }])
    expect(totals.salt).toEqual({ value: 0.02, partial: true })
    expect(totals.kcal).toEqual({ value: 740, partial: false })
  })
  it('computes a recipe per portion', () => {
    const item = (unit: 'g' | 'ml', amount: number, per: Nutrients) => ({ key: 'x', name: 'x', unit, amount, per })
    const milk: Nutrients = { kcal: 64, fat: 3.5, saturated: 2.3, carbs: 4.8, sugar: 4.8, protein: 3.4, salt: null }
    const per = perPortion([item('g', 100, oats), item('ml', 500, milk)], 2)
    expect(per.kcal).toBeCloseTo((370 + 320) / 2)
    expect(per.sugar).toBeCloseTo((0.7 + 24) / 2)
    expect(per.salt).toBeNull()
    expect(perPortion([], 2).kcal).toBeNull()
  })
})

describe('dates', () => {
  it('counts days over clock changes, months and leap years', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(daysBetween('2026-10-24', '2026-10-27')).toHaveLength(4)
    expect(daysBetween('2028-01-01', '2028-12-31')).toHaveLength(366)
  })
  it('finds periods, weeks start on Monday', () => {
    expect(periodRange('week', '2026-12-27')).toEqual(['2026-12-21', '2026-12-27'])
    expect(periodRange('week', '2027-01-01')).toEqual(['2026-12-28', '2027-01-03'])
    expect(periodRange('month', '2028-02-10')).toEqual(['2028-02-01', '2028-02-29'])
    expect(periodRange('month', shiftPeriod('month', '2026-03-31', -1))).toEqual(['2026-02-01', '2026-02-28'])
  })
  it('rejects days that do not exist', () => {
    expect(isDay('2026-02-29')).toBe(false)
    expect(isDay('2028-02-29')).toBe(true)
    expect(isDay(20260101)).toBe(false)
  })
  it('uses the local day, not UTC', () => {
    expect(process.env.TZ).toBe('Europe/Vienna')
    expect(toDay(Date.UTC(2026, 6, 1, 22, 30))).toBe('2026-07-02')
  })
})

describe('goals', () => {
  const profile: Profile = { sex: 'm', birthYear: 1996, heightCm: 180, weightKg: 80, pal: 1.6, weeklyKg: 0, fatPercent: 30, carbsPercent: 50, proteinPercent: 20 }
  const compute = (change: Partial<Profile>) => computeGoals({ ...profile, ...change }, 2026, { ...NO_GOALS, water: 2000 })
  it('matches Mifflin-St Jeor by hand', () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780; * 1.6 = 2848
    const result = compute({})
    expect(result).toMatchObject({ resting: 1780, goals: { kcal: 2850, water: 2000, fat: 95, carbs: 356, protein: 143 } })
    // 10*60 + 6.25*165 - 5*30 - 161 = 1320.25
    expect(compute({ sex: 'f', heightCm: 165, weightKg: 60 })).toMatchObject({ resting: 1320.25 })
  })
  it('subtracts 550 kcal per day for 0.5 kg per week', () => {
    expect(compute({ weeklyKg: -0.5 })).toMatchObject({ goals: { kcal: 2300 } })
  })
  it('does not go below the floor and refuses unsafe cases', () => {
    expect(compute({ sex: 'f', heightCm: 155, weightKg: 50, pal: 1.2, weeklyKg: -0.5 })).toMatchObject({ goals: { kcal: 1200 } })
    expect(compute({ birthYear: 2010 })).toHaveProperty('error')
    for (const birthYear of [NaN, 85]) expect(compute({ birthYear })).toEqual({ error: expect.stringContaining('Geburtsjahr') })
    expect(compute({ weightKg: 55, weeklyKg: -0.5 })).toHaveProperty('error')
    expect(compute({ fatPercent: 40 })).toHaveProperty('error')
  })
})

describe('forecast', () => {
  const body = { sex: 'm' as const, birthYear: 1996, heightCm: 180, weightKg: 80, pal: 1.6 }
  it('starts with 1 kg per 7700 kcal and then slows down', () => {
    expect(lossAfter(550, 7)).toBeCloseTo(0.5, 1)
    expect(lossAfter(550, 365)).toBeLessThan(0.75 * (550 * 365) / 7700)
    expect(lossAfter(500, 1e5)).toBeCloseTo(500 / 24)
  })
  it('matches a day by day calculation', () => {
    let lost = 0
    for (let day = 0; day < 365; day++) lost += (500 - 24 * lost) / 7700
    expect(lossAfter(500, 365)).toBeCloseTo(lost, 1)
  })
  it('is close to the published example: 100 kg man, 1200 kcal less, 20 kg in 180 days', () => {
    expect(Math.abs(lossAfter(1200, 180) - 20)).toBeLessThan(2)
  })
  it('finds the day a loss is reached, or none', () => {
    const days = daysToLose(5, 500)!
    expect(lossAfter(500, days)).toBeGreaterThanOrEqual(5)
    expect(lossAfter(500, days - 1)).toBeLessThan(5)
    expect(daysToLose(12, 250)).toBeNull()
    expect(daysToLose(10.3, 250)).toBeNull()
  })
  it('limits the deficit by the least food, 1 kg per week and underweight', () => {
    expect(maxDeficit(body, 2026)).toBe(1100)
    // 10*60 + 6.25*165 - 5*30 - 161 = 1320.25; * 1.4 = 1848; 648 above 1200
    expect(maxDeficit({ sex: 'f', birthYear: 1996, heightCm: 165, weightKg: 60, pal: 1.4 }, 2026)).toBe(600)
    expect(maxDeficit({ ...body, weightKg: 59 }, 2026)).toBe(0)
    expect(lowestWeight(180)).toBeCloseTo(59.94)
  })
})

describe('fasting', () => {
  const now = Date.UTC(2026, 11, 23, 12)
  const plan = { fastHours: 16, eatHours: 8 }
  const fast = (id: string, from: number, to: number | null): Fast => ({ id, start: now + from * HOUR, end: to === null ? null : now + to * HOUR, goalHours: 16 })
  it('derives the state from stored times only', () => {
    expect(fastingState(fast('a', -4, null), undefined, plan, now)).toMatchObject({ phase: 'fasting', elapsed: 4 * HOUR, progress: 0.25, reached: false })
    expect(fastingState(fast('a', -17, null), undefined, plan, now)).toMatchObject({ reached: true, progress: 1 })
    expect(fastingState(undefined, fast('a', -20, -3), plan, now)).toMatchObject({ phase: 'eating', until: now + 5 * HOUR, over: false })
    expect(fastingState(undefined, fast('a', -20, -9), plan, now)).toMatchObject({ phase: 'eating', over: true })
    expect(fastingState(undefined, fast('a', -60, -40), plan, now)).toEqual({ phase: 'idle' })
  })
  it('refuses impossible and overlapping times', () => {
    expect(checkFast(fast('a', -4, null), [fast('b', -30, -10)], now)).toBeNull()
    expect(checkFast(fast('a', -4, null), [fast('b', -5, null)], now)).toContain('überschneidet')
    expect(checkFast(fast('a', -12, -6), [fast('b', -30, -10)], now)).toContain('überschneidet')
    expect(checkFast(fast('a', -12, -6), [fast('a', -30, -10)], now)).toBeNull()
    expect(checkFast(fast('a', 1, null), [], now)).toContain('Zukunft')
    expect(checkFast(fast('a', -4, -5), [], now)).toContain('Ende')
    expect(checkFast(fast('a', -9e6, -4), [], now)).toContain('Datum')
    expect(checkFast({ ...fast('a', -4, null), start: NaN }, [], now)).toContain('vollständig')
  })
  it('formats durations beyond a day', () => {
    expect(formatDuration(25 * HOUR + 61_000, true)).toBe('25:01:01')
    expect(formatDuration(16.5 * HOUR)).toBe('16 h 30 min')
  })
})

describe('evaluation', () => {
  const eaten = (kcal: number | null) => {
    const day = emptyDay()
    day.entries = [{ id: '1', date: '', meal: 'lunch', key: 'x', name: 'x', unit: 'g', amount: 100, per: { ...oats, kcal }, createdAt: 0 }]
    day.totals = addUp([{ ...oats, kcal }])
    return day
  }
  it('leaves out days without entries and marks lower bounds', () => {
    const days = new Map([['2026-12-21', eaten(2000)], ['2026-12-23', eaten(null)]])
    const { points } = series('kcal', 'week', '2026-12-23', days, [], toDay)
    expect(points).toHaveLength(7)
    expect(points.map((point) => point.value)).toEqual([2000, null, 0, null, null, null, null])
    expect(points[2]!.partial).toBe(true)
  })
  it('averages months of a year over recorded days', () => {
    const days = new Map([['2026-02-01', eaten(1000)], ['2026-02-20', eaten(3000)]])
    const { points, daily } = series('kcal', 'year', '2026-05-05', days, [], toDay)
    expect(points).toHaveLength(12)
    expect(points[1]!.value).toBe(2000)
    expect(points[2]!.value).toBeNull()
    expect(daily).toHaveLength(365)
  })
  it('has no single energy goal if activities are added', () => {
    expect(goalFor('kcal', { ...NO_GOALS, kcal: 2000 })).toBe(2000)
    expect(goalFor('kcal', { ...NO_GOALS, kcal: 2000, addActivity: true })).toBeNull()
  })
  it('limits saturated fat to a tenth of the energy goal', () => {
    expect(goalFor('saturated', { ...NO_GOALS, kcal: 2000 })).toBe(22)
    expect(goalFor('saturated', NO_GOALS)).toBeNull()
  })
  it('makes clean axis steps that cover the range', () => {
    expect(axis(0, 2150)).toEqual([0, 1000, 2000, 3000])
    for (const [low, high] of [[78.2, 80.1], [0, 0.4], [80, 80], [0, 14321]] as const) {
      const ticks = axis(low, high)
      expect(ticks[0]).toBeLessThanOrEqual(low)
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(high)
      expect(ticks.length).toBeLessThan(7)
    }
  })
})

describe('built-in foods', () => {
  const rows = JSON.parse(readFileSync('public/bls.json', 'utf8')) as [string, string, ...(number | null)[]][]
  const items = rows.map((row) => ({ row, names: spellings(row[1]) }))
  const first = (query: string, count = 5) => search(items, (item) => item.names, query, count).map((item) => item.row[1])
  it('has complete rows and unique codes', () => {
    expect(rows).toHaveLength(7140)
    expect(new Set(rows.map((row) => row[0])).size).toBe(7140)
    for (const row of rows) for (const value of row.slice(2)) expect(value === null || (typeof value === 'number' && value >= 0)).toBe(true)
  })
  it('has saturated fat as a part of the fat', () => {
    expect(rows.every((row) => row.length === 9)).toBe(true)
    expect(rows.filter(([, , , fat, , , , , saturated]) => fat != null && saturated != null && (saturated as number) > (fat as number) + 0.1).map((row) => row[1])).toEqual([])
  })
  it('contains plausible energy values', () => {
    // Group P and rum pot contain alcohol, whose energy is not in the macros.
    const bad = rows.filter(([code, name, kcal, fat, carbs, sugar, protein, salt, saturated]) => !code.startsWith('P') && name !== 'Rumtopf' && findIssues({ kcal, fat, saturated, carbs, sugar, protein, salt } as Nutrients, 'g').some((issue) => issue.text.includes('kJ')))
    expect(bad.map((row) => row[1])).toEqual([])
  })
  it('finds everyday foods, also without umlauts', () => {
    for (const [query, wanted] of [['apfel', 'Apfel'], ['banane', 'Banane'], ['möhre', 'Möhre'], ['moehre', 'Möhre'], ['kartoffel gekocht', 'Kartoffel'], ['hühnerei', 'Hühnerei'], ['reis', 'Reis'], ['käse', 'äse'],
      ['haferflocken', 'Hafer Flocken'], ['weizenmehl', 'Weizen Mehl'], ['rinderhackfleisch', 'Rind Hackfleisch, roh'], ['putenbrust', 'Pute Brust, ohne Haut, roh'],
      ['hühnerbrust', 'Hähnchen Brust'], ['nudeln', 'Teigwaren eifrei, roh'], ['ei', 'Hühnerei roh'], ['walnüsse', 'Walnuss'], ['topfen', 'Speisequark'], ['erdäpfel', 'Kartoffel']] as const)
      expect(first(query).join(' | '), query).toContain(wanted)
    expect(first('x')).toEqual([])
    expect(first('qqqq')).toEqual([])
  })
})

describe('Austrian food names', () => {
  const rows = JSON.parse(readFileSync('public/bls.json', 'utf8')) as [string, string][]
  const items = rows.map(([, name]) => ({ name, names: spellings(name) }))
  const best = (query: string) => search(items, (item) => item.names, query, 1)[0]?.name
  it('puts the plain food first', () => {
    for (const [query, wanted] of [['Semmel', 'Weizenbrötchen'], ['halbe Semmel', 'Weizenbrötchen'], ['Marmelade', 'Konfitüre extra'], ['Marillenmarmelade', 'Konfitüre extra'], ['Faschiertes', 'Rind Hackfleisch, roh'],
      ['Faschierte Laibchen', 'Frikadellen gebraten'], ['Karfiol', 'Blumenkohl roh'], ['Fisolen', 'Bohne grün, roh'], ['Rotkraut', 'Rotkohl roh'], ['Topfenstrudel', 'Quarkstrudel (Strudelteig)'], ['Zwetschkenknödel', 'Zwetschgenknödel mit Zucker und Zimt'],
      ['Eierspeis', 'Rührei gebraten'], ['Staubzucker', 'Puderzucker'], ['Semmelknödel', 'Semmelknödel roh']] as const)
      expect(best(query), query).toBe(wanted)
    expect(best('Erdäpfelpüree')).toContain('Kartoffelpüree')
    expect(best('Schweinsschnitzel')).toContain('Schweineschnitzel')
  })
  it('only names foods that are in the table', () => {
    const missing = SYNONYMS.flatMap(([, table]) => table.split('; ')).filter((target) => best(target) === undefined)
    expect(missing).toEqual([])
  })
  it('helps while a word is still being typed', () => { expect(best('Paradei')).toBe('Tomate roh') })
})

describe('caffeine', () => {
  const mg = (name: string, amount: number, kcal: number | null = 1, unit: 'g' | 'ml' | 'portion' = 'ml') => Math.round(caffeineOf({ name, unit, amount, per: { ...emptyNutrients(), kcal } }))
  it('uses the servings of EFSA', () => {
    expect(mg('Kaffee (Getränk)', 200)).toBe(90)
    expect(mg('Espresso', 60, 2)).toBe(80)
    expect(mg('Schwarztee (Getränk)', 220, 0)).toBe(50)
    expect(mg('Grüner Tee', 220, 0)).toBe(22)
    expect(mg('Coca-Cola Zero', 355, 0)).toBe(40)
    expect(mg('Colagetränk koffeinhaltig', 355, 41)).toBe(40)
    expect(mg('Red Bull Energy Drink', 250, 46, 'g')).toBe(80)
    expect(CAFFEINE_LIMIT).toBe(400)
  })
  it('counts one espresso in coffee with much milk', () => {
    expect(COFFEES.map((item) => mg(item.name, item.ml, 50))).toEqual([56, 40, 40])
    expect(mg('Latte macchiato (Getränk) mit Milch 3,5 % Fett', 200, 50)).toBe(40)
  })
  it('leaves out what has none and what is no drink', () => {
    for (const [name, kcal] of [['Kaffee (Getränk) entkoffeiniert', 0], ['Colagetränk koffeinfrei', 41], ['Kaffeeersatz (Getränk)', 5], ['Kräutertee (Getränk)', 0], ['Rucola roh', 21], ['Kaffeeeis', 171], ['Bitterschokolade mit Kaffee', 563], ['Instantkaffeepulver', 150], ['Kaffeesahne mind. 10 % Fett', 124], ['Matcha Latte', 50], ['Colabier (Pilsner Bier mit Cola)', 40], ['Apfel', 52]] as const)
      expect(mg(name, 100, kcal), name).toBe(0)
    expect(mg('Kaffee', 1, 1, 'portion')).toBe(0)
  })
})
describe('drinks that count as water', () => {
  const drink = (name: string, kcal: number | null, sugar: number | null = null) => ({ name, unit: 'g' as const, per: { ...emptyNutrients(), kcal, sugar }, amount: 200 })
  it('counts water and unsweetened tea or coffee', () => {
    for (const item of [drink('Früchtetee, aufgegossen', 2), drink('Kräutertee, ungesüßt', 1), drink('Leitungswasser', 0), drink('Mineralwasser prickelnd', null), drink('Kaffee, schwarz', 2)]) {
      expect(waterOf(item), item.name).toBe(200)
      expect(drinkUnit(item)).toBe('ml')
    }
  })
  it('leaves out everything else', () => {
    for (const item of [drink('Früchtetee mit Zucker', 7, 1.9), drink('Tee, gesüßt', 3), drink('Eistee Zero', 1), drink('Apfelschorle', 28), drink('Cola Zero', 0), drink('Wassermelone', 35), drink('Tee', null), drink('Obstwasser', 274), drink('Gurke', 3)]) {
      expect(waterOf(item), item.name).toBe(0)
      expect(drinkUnit(item)).toBe('g')
    }
    expect(waterOf({ ...drink('Tee', 0), unit: 'portion' })).toBe(0)
  })
})

describe('day heading', () => {
  it('is short and says nothing twice', () => {
    expect(dayHeading('2026-12-24', '2026-12-24')).toEqual(['Heute', '24. Dezember'])
    expect(dayHeading('2026-12-23', '2026-12-24')).toEqual(['Gestern', '23. Dezember'])
    expect(dayHeading('2026-12-19', '2026-12-24')).toEqual(['19. Dez.', 'Samstag'])
    expect(dayHeading('2027-01-14', '2026-12-24')).toEqual(['14. Jan.', 'Donnerstag 2027'])
  })
})

describe('meal photo estimates', () => {
  it('gives drinks in ml', () => {
    expect(parseEstimates('{"items":[{"name":"Apfelschorle","drink":true,"grams":300,"kcal":84},{"name":"Reis","drink":false,"grams":100}]}')!.items.map((item) => item.unit)).toEqual(['ml', 'g'])
  })
  it('converts values of the amount to 100 g and back', () => {
    const { items: [rice] } = parseEstimates('Hier:\n```json\n{"items":[{"name":" Reis ","grams":180,"kcal":234,"fat":0.5,"carbs":50,"protein":4.9,"salt":null}]}\n```')!
    expect(rice).toMatchObject({ name: 'Reis', grams: 180 })
    expect(rice!.per.kcal).toBeCloseTo(130)
    expect(scale(rice!.per, 'g', 180).kcal).toBeCloseTo(234)
    expect(rice!.per).toMatchObject({ salt: null, sugar: null })
  })
  it('drops unusable items and values', () => {
    const items = [null, { name: 'x' }, { name: '', grams: 10 }, { name: 'a', grams: 0 }, { name: 'b', grams: 100, kcal: -5, fat: '3' }]
    expect(parseEstimates(JSON.stringify({ items }))!.items).toEqual([{ name: 'b', grams: 100, unit: 'g', per: { kcal: null, fat: null, saturated: null, carbs: null, sugar: null, protein: null, salt: null } }])
    expect(parseEstimates('{"dish":" Suppe ","items":[]}')).toEqual({ dish: 'Suppe', items: [] })
    for (const text of ['', 'kein Essen', '{"a":1}', '{"items":']) expect(parseEstimates(text)).toBeNull()
  })
})
