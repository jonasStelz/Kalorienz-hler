import { normalise } from './search'

/** What the recipe app copies as text. Amounts are for all servings together. */
export interface RawIngredient { name: string; amount: number | null; unit: string | null; optional: boolean }
export interface RawRecipe { title: string; servings: number | null; ingredients: RawIngredient[]; image: string | null }

export class ImportError extends Error {}

const TYPE = 'kalorientracker-recipe'
const VERSION = 1
/** About 180 KB as a file. The recipe app sends up to 40 KB, stored pictures are made small again anyway. */
const MAX_IMAGE = 250_000

/** Only an embedded JPEG, never an address that would load something. */
export const isRecipeImage = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_IMAGE && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)

const isRow = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const clean = (value: unknown, length: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, length) : '')

export function parseRecipe(content: string): RawRecipe {
  let data: unknown
  try { data = JSON.parse(content.trim()) } catch { throw new ImportError('Das ist kein kopiertes Rezept.') }
  if (!isRow(data) || !Array.isArray(data.ingredients) || (data.type !== undefined && data.type !== TYPE)) throw new ImportError('Das ist kein kopiertes Rezept.')
  if (typeof data.version === 'number' && data.version > VERSION) throw new ImportError('Das Rezept braucht eine neuere Version dieser App.')
  const ingredients = data.ingredients.slice(0, 200).filter(isRow).map((item): RawIngredient => ({
    name: clean(item.name, 120),
    amount: typeof item.amount === 'number' && item.amount > 0 && item.amount <= 1e6 ? item.amount : null,
    unit: clean(item.unit, 30) || null,
    optional: item.optional === true,
  })).filter((item) => item.name)
  if (ingredients.length === 0) throw new ImportError('Das Rezept hat keine Zutaten.')
  const servings = typeof data.servings === 'number' && data.servings >= 0.1 && data.servings <= 1000 ? data.servings : null
  return { title: clean(data.title, 120), servings, ingredients, image: isRecipeImage(data.image) ? data.image : null }
}

export type Measure = 'g' | 'ml' | 'el' | 'tl' | 'stk' | 'zehe' | 'scheibe' | 'bund' | 'pkg' | 'dose' | 'glas' | 'becher' | 'prise' | 'msp' | 'schuss' | 'other'
export interface Quantity { amount: number | null; measure: Measure }

const FACTORS: Record<string, [Measure, number]> = { mg: ['g', 0.001], g: ['g', 1], dag: ['g', 10], dkg: ['g', 10], kg: ['g', 1000], ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000] }
const MEASURES: [Measure, string][] = [
  ['g', 'gramm'], ['ml', 'milliliter'], ['el', 'el essloffel'], ['tl', 'tl teeloffel'], ['stk', 'stk st stuck stucke'], ['zehe', 'zehe zehen'],
  ['scheibe', 'scheibe scheiben'], ['bund', 'bund'], ['pkg', 'pkg packung packungen pck packchen pkt'], ['dose', 'dose dosen'],
  ['glas', 'glas glaser'], ['becher', 'becher'], ['prise', 'prise prisen'], ['msp', 'msp messerspitze'], ['schuss', 'schuss'],
]
const NAMES = new Map(MEASURES.flatMap(([measure, names]) => names.split(' ').map((name) => [name, measure] as const)))

export function toQuantity(amount: number | null, unit: string | null): Quantity {
  if (unit === null) return { amount, measure: 'stk' }
  const name = normalise(unit)
  const [measure, factor] = FACTORS[name] ?? [NAMES.get(name) ?? 'other', 1]
  return { amount: amount === null ? null : amount * factor, measure }
}

type Weights = Partial<Record<string, number>>

/** One unit in g. null when it is not known, never a guess. */
function gramsOf(measure: Measure, weights: Weights): number | null {
  if (measure === 'g') return 1
  if (measure === 'ml') return weights.ml ?? null
  if (measure === 'el') return weights.ml ? weights.ml * 15 : null
  if (measure === 'tl') return weights.ml ? weights.ml * 5 : null
  if (measure === 'schuss') return weights.ml ? weights.ml * 10 : null
  if (measure === 'prise') return 0.3
  if (measure === 'msp') return 0.5
  return weights[measure] ?? null
}
const MILLILITRES: Partial<Record<Measure, number>> = { ml: 1, el: 15, tl: 5, schuss: 10 }

export interface Converted { amount: number; /** Calculated with a usual weight instead of a given one. */ rough: boolean }

/** The amount in the unit of the chosen food, or null when only the person can know it. */
export function convert({ amount, measure }: Quantity, unit: 'g' | 'ml' | 'portion', weights: Weights): Converted | null {
  if (amount === null || unit === 'portion') return null
  const millilitres = MILLILITRES[measure]
  if (unit === 'ml' && millilitres) return { amount: round(amount * millilitres), rough: false }
  const grams = gramsOf(measure, weights)
  if (grams === null) return null
  if (unit === 'g') return { amount: round(amount * grams), rough: measure !== 'g' }
  return weights.ml ? { amount: round(amount * grams / weights.ml), rough: true } : null
}
const round = (value: number) => (value < 10 ? Math.round(value * 100) / 100 : Math.round(value * 10) / 10)
