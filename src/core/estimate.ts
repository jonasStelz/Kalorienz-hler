import { emptyNutrients, NUTRIENTS, type Basis, type Nutrients } from './nutrition'

/** One food on a meal photo. The values are per 100 g, like everywhere else. Drinks are in ml instead. */
export interface Estimate { name: string; grams: number; unit: Basis; per: Nutrients }

export const MAX_GRAMS = 5000

const amount = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null

/** What is on a photo. The name of the whole dish is empty if there is none. */
export interface MealEstimate { dish: string; items: Estimate[] }

/**
 * Reads the answer of an image recognition: {"dish","items":[{"name","drink","grams","kcal","fat","saturated","carbs","sugar","protein","salt"}]}
 * with the values for the estimated amount, not per 100 g. Text around the JSON is ignored.
 * Unusable items are left out and unusable values are unknown. null means there is no such answer in the text.
 */
export function parseEstimates(text: string): MealEstimate | null {
  let answer: unknown
  try { answer = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) } catch { return null }
  const { items, dish } = (answer ?? {}) as { items?: unknown; dish?: unknown }
  if (!Array.isArray(items)) return null
  const estimates: Estimate[] = []
  for (const item of items.slice(0, 30) as Record<string, unknown>[]) {
    const name = typeof item?.name === 'string' ? item.name.trim().slice(0, 200) : ''
    const grams = amount(item?.grams, MAX_GRAMS)
    if (!name || !grams) continue
    const per = emptyNutrients()
    for (const key of NUTRIENTS) {
      const value = amount(item[key], 50_000)
      per[key] = value === null ? null : (value / grams) * 100
    }
    estimates.push({ name, grams, unit: item.drink === true ? 'ml' : 'g', per })
  }
  return { dish: typeof dish === 'string' ? dish.trim().slice(0, 200) : '', items: estimates }
}

/** An estimate as it came, with the energy per 100 g. */
export interface Guess { name: string; grams: number; kcal: number | null }
export interface Correction { guess: Guess; actual: Guess }

/** Rounding and tiny changes teach nothing. */
const differs = (a: number, b: number) => Math.abs(a - b) > 0.03 * Math.max(a, b)

const amountWrong = ({ guess, actual }: Correction) => differs(guess.grams, actual.grams)
const energyWrong = ({ guess, actual }: Correction) => guess.kcal !== null && actual.kcal !== null && differs(guess.kcal, actual.kcal)
export const isCorrected = (item: Correction) => item.guess.name !== item.actual.name || amountWrong(item) || energyWrong(item)

/** One line that says what was guessed and what was right. */
export function describeCorrection(item: Correction): string {
  const { guess, actual } = item
  const parts = [guess.name === actual.name ? actual.name : `${guess.name} → ${actual.name}`]
  if (amountWrong(item)) parts.push(`${Math.round(guess.grams)} → ${Math.round(actual.grams)} g`)
  if (energyWrong(item)) parts.push(`${Math.round(guess.kcal!)} → ${Math.round(actual.kcal!)} kcal je 100 g`)
  return parts.join(', ')
}
