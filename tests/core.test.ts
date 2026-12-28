import { describe, expect, it, vi, afterEach } from 'vitest'
import { expandUpcE, hasValidCheckDigit, parseCode } from '../src/core/gtin'
import { emptyNutrients, findIssues, parseDecimal } from '../src/core/nutrition'
import { scale } from '../src/core/totals'
import { mapProduct } from '../src/data/openFoodFacts'
import { joinRows } from '../src/ocr/rows'
import { parseLabel } from '../src/ocr/parseLabel'

vi.stubGlobal('__APP_VERSION__', 'test')

describe('codes', () => {
  it('checks digits', () => {
    expect(hasValidCheckDigit('3017620422003')).toBe(true)
    expect(hasValidCheckDigit('3017620422004')).toBe(false)
    expect(hasValidCheckDigit('96385074')).toBe(true)
    expect(hasValidCheckDigit('036000291452')).toBe(true)
  })
  it('expands every UPC-E form', () => {
    expect(expandUpcE('04252614')).toBe('042100005264')
    expect(expandUpcE('01234565')).toBe('012345000065')
    expect(expandUpcE('01234532')).toBeNull()
    // Build codes for all last digits and compare with a hand-written expansion.
    const cases: [string, string][] = [['123450', '1200000345'], ['123451', '1210000345'], ['123452', '1220000345'],
      ['123453', '1230000045'], ['123454', '1234000005'], ['123457', '1234500007']]
    for (const [short, long] of cases) {
      const check = [...'0123456789'].find((d) => hasValidCheckDigit('0' + long + d))!
      expect(expandUpcE('0' + short + check)).toBe('0' + long + check)
    }
  })
  it('maps UPC-A, UPC-E and EAN-13 to one key', () => {
    const key = '0042100005264'
    for (const code of ['04252614', '042100005264', key]) expect(parseCode(code)).toMatchObject({ ok: true, key })
  })
  it('rejects bad input', () => {
    expect(parseCode('123')).toEqual({ ok: false, reason: 'length' })
    expect(parseCode('abc')).toEqual({ ok: false, reason: 'format' })
    expect(parseCode('4000417025006')).toEqual({ ok: false, reason: 'checksum' })
    expect(parseCode('40 0041 7025005')).toMatchObject({ ok: true })
  })
})

const spread = { kcal: 539, fat: 30.9, saturated: 10.6, carbs: 57.5, sugar: 56.3, protein: 6.3, salt: 0.107 }

describe('nutrition', () => {
  it('keeps unknown values unknown', () => {
    const result = scale({ ...spread, salt: null }, 'g', 50)
    expect(result.salt).toBeNull()
    expect(result.kcal).toBeCloseTo(269.5)
  })
  it('accepts plausible and flags implausible values', () => {
    expect(findIssues(spread, 'g')).toEqual([])
    expect(findIssues(emptyNutrients(), 'g')).toEqual([])
    expect(findIssues({ ...spread, kcal: 2252 }, 'g')[0]!.text).toContain('kJ')
    expect(findIssues({ ...spread, sugar: 70 }, 'g').some((i) => i.fields.includes('sugar'))).toBe(true)
    expect(findIssues({ ...spread, kcal: 200 }, 'g')).toHaveLength(1)
    expect(findIssues({ kcal: 42, fat: 0, saturated: 0, carbs: 10.6, sugar: 10.6, protein: 0, salt: 0 }, 'ml')).toEqual([])
  })
  it('parses decimals', () => {
    expect(parseDecimal(' 1,5 ')).toBe(1.5)
    expect(parseDecimal('')).toBeNull()
    expect(parseDecimal('0')).toBe(0)
    expect(parseDecimal('1.2.3')).toBeNaN()
    expect(parseDecimal('0.107')).toBe(0.107)
    expect(parseDecimal('12.50')).toBe(12.5)
    // Thousands as the app prints them
    expect(parseDecimal('2.000')).toBe(2000)
    expect(parseDecimal('10.500,5')).toBe(10500.5)
  })
})

describe('Open Food Facts mapping', () => {
  it('never turns missing values into 0', () => {
    const p = mapProduct({ product_name: 'X', quantity: '1,5 l', nutriments: { 'energy-kcal_100g': 0, sugars_100g: '' } })
    expect(p.nutrients).toEqual({ ...emptyNutrients(), kcal: 0 })
    expect(p.basis).toBe('ml')
  })
  it('recognises drinks without a package size', () => {
    const drink = (...tags: string[]) => mapProduct({ categories_tags: ['en:beverages', ...tags] })
    expect(drink()).toMatchObject({ basis: 'ml', nutrients: emptyNutrients() })
    expect(drink('en:instant-beverages').basis).toBe('g')
    expect(mapProduct({ quantity: '500 g', categories_tags: ['en:beverages'] }).basis).toBe('g')
    expect(mapProduct({}).basis).toBe('g')
  })
  it('does not flag beer once the alcohol is known', () => {
    const beer = mapProduct({ quantity: '0,5 l', nutriments: { 'energy-kcal_100g': 53, fat_100g: 0, carbohydrates_100g: 4.4, proteins_100g: 0.5, alcohol_100g: 5.5 } })
    expect(findIssues(beer.nutrients, 'ml', beer)).toEqual([])
    expect(findIssues(beer.nutrients, 'ml')[0]!.text).toContain('Alkohol')
    // Here the energy happens to look like kJ.
    expect(findIssues({ ...beer.nutrients, kcal: 42, carbs: 2, protein: 0.5 }, 'ml')[0]!.text).toContain('Alkohol')
  })
  it('treats impossible source values as unknown', () => {
    const p = mapProduct({ nutriments: { fat_100g: -1, fiber_100g: -0.5, proteins_100g: 1e9 } })
    expect(p).toMatchObject({ nutrients: emptyNutrients(), fiber: null })
  })
  it('converts kJ if kcal is missing', () => {
    const p = mapProduct({ nutriments: { energy_100g: 2252, sodium_100g: 0.04 } })
    expect(p.nutrients.kcal).toBe(538)
    expect(p.nutrients.salt).toBe(0.1)
    expect(p.notes[0]).toContain('kJ')
  })
})

describe('label text', () => {
  it('reads a two-column German table', () => {
    const r = parseLabel(`Nährwerte pro 100 g pro Portion (15 g) %
Energie 2252 kJ / 539 kcal 338 kJ / 81 kcal 4%
Fett 30,9 g 4,6 g 7%
davon gesättigte Fettsäuren 10,6 g 1,6 g 8%
Kohlenhydrate 57,5 g 8,6 g 3%
davon Zucker 56,3 g 8,4 g 9%
Eiweiß 6,3 g 0,9 g 2%
Salz 0,107 g 0,016 g 0%`)
    expect(r.nutrients).toEqual(spread)
    expect(r.basisFound).toBe(true)
    expect(r.uncertain).toEqual([])
  })
  it('reads decimal points and milligrams', () => {
    const r = parseLabel('pro 100 g\nEnergie 380.5 kcal\nSalz 500 mg')
    expect(r.nutrients).toMatchObject({ kcal: 380.5, salt: 0.5 })
    expect(parseLabel('pro 100 g\nEnergie 2.252 kJ / 539 kcal').nutrients.kcal).toBe(539)
  })
  it('uses the second column if the portion comes first', () => {
    const r = parseLabel(`Portion (30 g) 100 g
Brennwert 471 kJ/112 kcal 1570 kJ/372 kcal
Fett 2,1 g 7,0 g
Kohlenhydrate 17,6 g 58,7 g
davon Zucker 0,2 g 0,7 g
Eiweiß 4,1 g 13,5 g
Salz 0,01 g 0,02 g`)
    expect(r.nutrients).toEqual({ kcal: 372, fat: 7, saturated: null, carbs: 58.7, sugar: 0.7, protein: 13.5, salt: 0.02 })
  })
  it('recovers from g read as 9 and swapped energy order', () => {
    const r = parseLabel(`je 100 ml
Energie kcal/kJ 47 / 199
Fett <0,5 g
davon gesättigte Fettsäuren O,1 g
Kohlenhydrate 11,29
davon Zucker 11,2 9
Eiweiß 0,2 g
Salz <0,01 g`)
    expect(r.basis).toBe('ml')
    expect(r.nutrients).toMatchObject({ kcal: 47, fat: 0.5, saturated: 0.1, carbs: 11.2, sugar: 11.2, protein: 0.2 })
    expect(r.uncertain).toContain('carbs')
  })
  it('converts when only kJ is legible and leaves gaps unknown', () => {
    const r = parseLabel('pro 100 g\nEnergie 1570 kJ\nFett 7,0 g')
    expect(r.nutrients).toEqual({ ...emptyNutrients(), kcal: 375, fat: 7 })
    expect(r.notes).toHaveLength(1)
  })
  it('survives real OCR output with misread units', () => {
    const r = parseLabel(`Nährwerte  100g  159
‘Energie 77 2252K/539 kcal". 338Kj/81 kcal
Fett  30,99  4,6 g
davon gesättigte Fettsäuren 10,69g  1,69
Kohlenhydrate  57,59g  8,6 g
davon Zucker  563g  8,49
Eiweiß  6,39  0,99g
Salz  0,1079  0,016 g`)
    expect(r.nutrients).toEqual(spread)
    expect(r.uncertain).toEqual(['fat', 'saturated', 'carbs', 'sugar', 'protein', 'salt'])
  })
  it('keeps saturated apart from unsaturated fat', () => {
    const r = parseLabel(`pro 100 g
Fett 92 g
davon gesättigte
Fettsäuren 14 g
einfach ungesättigte Fettsäuren 69 g
mehrfach ungesättigte Fettsäuren 9 g`)
    expect(r.nutrients).toMatchObject({ fat: 92, saturated: 14 })
    expect(parseLabel('per 100 g\nFat 50 g\nmonounsaturated 30 g\nof which saturates 8 g').nutrients).toMatchObject({ fat: 50, saturated: 8 })
    expect(parseLabel('pro 100 g\nFett 92 g\ndavon gesättigte Fettsäuren\nmehrfach ungesättigte Fettsäuren 9 g').nutrients.saturated).toBeNull()
  })
  it('joins cells of a tilted table to rows', () => {
    const cell = (text: string, x0: number, y0: number) => ({ text, x0, y0, x1: x0 + 100, y1: y0 + 30 })
    expect(joinRows([cell('Fett', 0, 0), cell('Salz', 0, 50), cell('1 g', 300, 12), cell('2 g', 300, 62), cell('0 g', 600, 24), cell('9 g', 600, 74)]))
      .toBe('Fett  1 g  0 g\nSalz  2 g  9 g')
  })
  it('returns nothing for unrelated text', () => {
    expect(parseLabel('Zutaten: Wasser').nutrients).toEqual(emptyNutrients())
  })
})

describe('lookup', () => {
  afterEach(() => { vi.resetModules() })
  const run = async (fetchImpl: () => Promise<unknown>, onLine = true) => {
    vi.resetModules()
    vi.stubGlobal('navigator', { onLine })
    vi.stubGlobal('fetch', vi.fn(fetchImpl))
    return (await import('../src/data/openFoodFacts')).lookUpProduct
  }
  it('separates the failure cases', async () => {
    expect(await (await run(async () => ({ status: 404 })))('1')).toEqual({ status: 'unknown' })
    expect(await (await run(async () => ({ status: 429 })))('1')).toMatchObject({ status: 'rate-limit' })
    expect(await (await run(async () => ({ status: 500 })))('1')).toEqual({ status: 'server-error', code: 500 })
    expect(await (await run(async () => { throw new TypeError('x') }))('1')).toEqual({ status: 'unreachable' })
    expect(await (await run(async () => { throw new DOMException('x', 'TimeoutError') }))('1')).toEqual({ status: 'timeout' })
    expect(await (await run(async () => ({}), false))('1')).toEqual({ status: 'offline' })
  })
  it('stops itself before the server limit', async () => {
    const look = await run(async () => ({ status: 404 }))
    for (let i = 0; i < 14; i++) expect((await look('1')).status).toBe('unknown')
    expect((await look('1')).status).toBe('rate-limit')
  })
})
