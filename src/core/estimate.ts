import { emptyNutrients, NUTRIENTS, type Nutrients } from './nutrition'

/** One food on a meal photo. The values are per 100 g, like everywhere else. */
export interface Estimate { name: string; grams: number; per: Nutrients }

export const MAX_GRAMS = 5000

const amount = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null

/**
 * Reads the answer of an image recognition: {"items":[{"name","grams","kcal","fat","carbs","sugar","protein","salt"}]}
 * with the values for the estimated amount, not per 100 g. Text around the JSON is ignored.
 * Unusable items are left out and unusable values are unknown. null means there is no such answer in the text.
 */
export function parseEstimates(text: string): Estimate[] | null {
  let answer: unknown
  try { answer = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) } catch { return null }
  const items = (answer as { items?: unknown } | null)?.items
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
    estimates.push({ name, grams, per })
  }
  return estimates
}
