import type { Portion } from './db'
import { emptyNutrients, impliedSaturated, KJ_PER_KCAL, type Basis, type Nutrients } from '../core/nutrition'

const ENDPOINT = 'https://world.openfoodfacts.org/api/v2/product/'
const FIELDS = 'code,product_name,product_name_de,generic_name_de,brands,quantity,product_quantity,product_quantity_unit,serving_quantity,serving_quantity_unit,categories_tags,nutriments'
const TIMEOUT_MS = 10_000
/** Documented limit: 15 product reads per minute and IP. One is kept in reserve. */
const MAX_PER_MINUTE = 14

/** Browsers forbid setting User-Agent. The server accepts X-User-Agent for web apps instead. */
export const CLIENT_ID = `Kalorientracker/${__APP_VERSION__}`

export interface OnlineProduct {
  name: string
  brand: string
  basis: Basis
  nutrients: Nutrients
  alcohol: number | null
  fiber: number | null
  portions: Portion[]
  /** Things the person should know about how the values were derived. */
  notes: string[]
}

export type LookupResult =
  | { status: 'found'; product: OnlineProduct }
  | { status: 'unknown' }
  | { status: 'offline' }
  | { status: 'timeout' }
  | { status: 'rate-limit'; retryInSeconds: number }
  | { status: 'unreachable' }
  | { status: 'server-error'; code: number }

const num = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(n) ? n : null
}
const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const round = (value: number, digits: number) => Number(value.toFixed(digits))

/** Powders and leaves are listed under beverages too, but are weighed. */
const DRY_DRINK = /dehydrated|powder|instant|coffee|teas|tea-bags|cocoa|capsule|dilut/

/** Decides between g and ml. A guess from the category is reported as such. */
function findBasis(raw: Record<string, unknown>): { basis: Basis; note?: string } {
  const unit = str(raw.product_quantity_unit).toLowerCase()
  if (unit) return { basis: unit === 'ml' || unit === 'l' ? 'ml' : 'g' }
  const quantity = str(raw.quantity)
  if (/\d\s*(ml|cl|dl|l|liter)\b/i.test(quantity)) return { basis: 'ml' }
  if (/\d\s*(g|kg)\b/i.test(quantity)) return { basis: 'g' }
  const categories = (Array.isArray(raw.categories_tags) ? raw.categories_tags : []).map(String)
  if (categories.includes('en:beverages') && !categories.some((tag) => DRY_DRINK.test(tag)))
    return { basis: 'ml', note: 'Als Getränk eingestuft, daher in ml. Die Quelle nennt keine Packungsgröße.' }
  return { basis: 'g', note: 'Die Quelle nennt keine Packungsgröße. Bitte prüfen, ob g oder ml gemeint ist.' }
}

/** Serving and pack size, as far as they are given in the unit of the nutrition values. */
function findPortions(raw: Record<string, unknown>, basis: Basis): Portion[] {
  const portions: Portion[] = []
  for (const [label, id] of [['Portion', 'serving_quantity'], ['Packung', 'product_quantity']] as const) {
    const amount = num(raw[id])
    const unit = str(raw[`${id}_unit`]).toLowerCase()
    if (amount !== null && amount > 0 && amount <= 5000 && unit === basis) portions.push({ label, amount })
  }
  return portions
}

/** Maps a v2 product to our model. Only this function knows Open Food Facts field names. */
export function mapProduct(raw: Record<string, unknown>): OnlineProduct {
  const source = (raw.nutriments ?? {}) as Record<string, unknown>
  const notes: string[] = []
  // "_100g" holds the value per 100 g or, for liquids, per 100 ml. Values for the
  // prepared product ("_prepared_100g") are a different thing and are not used.
  // Impossible numbers are typing errors in the source and count as unknown.
  const per100 = (id: string) => {
    const value = num(source[`${id}_100g`])
    return value !== null && value >= 0 && value <= 100_000 ? value : null
  }

  const nutrients = emptyNutrients()
  nutrients.kcal = per100('energy-kcal')
  if (nutrients.kcal === null) {
    // "energy_100g" is always in kJ, whatever unit was typed in.
    const kj = per100('energy-kj') ?? per100('energy')
    if (kj !== null) {
      nutrients.kcal = round(kj / KJ_PER_KCAL, 0)
      notes.push(`kcal aus ${kj.toLocaleString('de-DE')} kJ umgerechnet.`)
    }
  } else {
    const kj = per100('energy-kj')
    if (kj !== null && kj > 0 && Math.abs(kj / nutrients.kcal / KJ_PER_KCAL - 1) > 0.1 && Math.abs(kj / KJ_PER_KCAL - nutrients.kcal) > 5)
      notes.push(`kJ und kcal passen in der Quelle nicht zusammen (${kj.toLocaleString('de-DE')} kJ).`)
  }
  nutrients.fat = per100('fat')
  nutrients.saturated = per100('saturated-fat') ?? impliedSaturated(nutrients.fat)
  nutrients.carbs = per100('carbohydrates')
  nutrients.sugar = per100('sugars')
  nutrients.protein = per100('proteins')
  nutrients.salt = per100('salt')
  if (nutrients.salt === null) {
    const sodium = per100('sodium')
    if (sodium !== null) nutrients.salt = round(sodium * 2.5, 3)
  }

  const { basis, note } = findBasis(raw)
  if (note) notes.push(note)
  const alcohol = per100('alcohol')

  return {
    name: str(raw.product_name_de) || str(raw.product_name) || str(raw.generic_name_de),
    brand: str(raw.brands).split(',')[0]!.trim(),
    basis,
    nutrients,
    // Always in % vol, whatever the field name suggests.
    alcohol: alcohol !== null && alcohol <= 100 ? alcohol : null,
    fiber: per100('fiber'),
    portions: findPortions(raw, basis),
    notes,
  }
}

let recentRequests: number[] = []

/** Seconds until another request is allowed, 0 if one is allowed now. */
function secondsToWait(now: number): number {
  recentRequests = recentRequests.filter((time) => now - time < 60_000)
  return recentRequests.length < MAX_PER_MINUTE ? 0 : Math.ceil((60_000 - (now - recentRequests[0]!)) / 1000)
}

export async function lookUpProduct(key: string): Promise<LookupResult> {
  if (!navigator.onLine) return { status: 'offline' }
  const wait = secondsToWait(Date.now())
  if (wait > 0) return { status: 'rate-limit', retryInSeconds: wait }
  recentRequests.push(Date.now())

  try {
    const response = await fetch(`${ENDPOINT}${key}.json?fields=${FIELDS}`, {
      headers: { 'X-User-Agent': CLIENT_ID },
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 404) return { status: 'unknown' }
    // The documentation says 503 for exceeded limits, the live server was seen sending 429.
    if (response.status === 429 || response.status === 503) return { status: 'rate-limit', retryInSeconds: 60 }
    if (!response.ok) return { status: 'server-error', code: response.status }
    const body = (await response.json()) as { status?: unknown; product?: Record<string, unknown> }
    return body.status === 0 || !body.product
      ? { status: 'unknown' }
      : { status: 'found', product: mapProduct(body.product) }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') return { status: 'timeout' }
    if (error instanceof SyntaxError) return { status: 'server-error', code: 200 }
    // The rate-limit reply lacks CORS headers, so the browser hides it and it looks like
    // a network failure. The message shown for "unreachable" therefore names both causes.
    return navigator.onLine ? { status: 'unreachable' } : { status: 'offline' }
  }
}
