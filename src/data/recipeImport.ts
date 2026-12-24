import { understand, type Weights } from '../core/ingredients'
import { convert, toQuantity, type Quantity, type RawIngredient, type RawRecipe } from '../core/recipeImport'
import { normalise } from '../core/search'
import type { Ingredient } from '../core/totals'
import { db, getSetting, newId, setSetting } from './db'
import { findByName, getFood, searchFoods, type Food } from './foods'

/** One ingredient of the recipe and what the app made of it. Nothing is counted while food or amount is missing. */
export interface ImportLine {
  raw: RawIngredient
  quantity: Quantity
  query: string
  weights: Weights
  food: Food | null
  amount: number | null
  rough: boolean
  /** Not counted, because it is too little or the person left it out. */
  skipped: boolean
  suggestions: Food[]
  /** Set by hand, so worth remembering. */
  chosen: boolean
}
export interface ImportDraft { name: string; portions: number | null; image: string | null; lines: ImportLine[] }

/** What the person chose for an ingredient before: the food and the amount of one unit, if they corrected it. */
type Choices = Record<string, { key: string; per: number | null }>
const CHOICES = 'ingredientChoices'
const choiceKey = (line: Pick<ImportLine, 'raw' | 'quantity'>) => `${normalise(line.raw.name)}|${line.quantity.measure}`

export const isOpen = (line: ImportLine) => !line.skipped && (!line.food || !line.amount)

/** Puts a food into a line and converts the amount for it. */
export function setFood(line: ImportLine, food: Food, per: number | null = null): void {
  line.food = food
  const result = per !== null && line.quantity.amount !== null ? { amount: Math.round(line.quantity.amount * per * 100) / 100, rough: false } : convert(line.quantity, food.unit, line.weights)
  line.amount = result?.amount ?? null
  line.rough = result?.rough ?? false
}

async function toLine(raw: RawIngredient, choices: Choices): Promise<ImportLine> {
  const quantity = toQuantity(raw.amount, raw.unit)
  const meaning = understand(raw.name, quantity.measure, quantity.amount)
  const line: ImportLine = { raw, quantity, query: raw.name, weights: meaning.known?.weights ?? {}, food: null, amount: null, rough: false, skipped: false, suggestions: [], chosen: false }
  const choice = choices[choiceKey(line)]
  const chosen = choice && await getFood(choice.key).catch(() => null)
  if (chosen) { setFood(line, chosen, choice.per); return line }
  // The food is looked up all the same, in case the person wants to count it.
  line.skipped = meaning.trace
  const codes = meaning.known?.codes ?? []
  const own = await findByName(meaning.name, codes.length === 0)
  if (own) { setFood(line, own); return line }
  const foods = (await Promise.all(codes.map((code) => getFood(`bls:${code}`)))).filter((food) => food !== null)
  if (foods.length === 1) setFood(line, foods[0]!)
  else if (foods.length > 1) line.suggestions = foods
  else line.suggestions = await suggest(meaning.name)
  return line
}

/** The whole name first, then its longest word: "geräucherte Forelle" still finds trout. */
async function suggest(name: string): Promise<Food[]> {
  for (const query of [name, ...name.split(' ').sort((a, b) => b.length - a.length).slice(0, 1)]) {
    const { own, bls } = await searchFoods(query, false)
    if (own.length + bls.length > 0) return [...own.slice(0, 2), ...bls.slice(0, 3)].slice(0, 4)
  }
  return []
}

export async function draftFrom(recipe: RawRecipe): Promise<ImportDraft> {
  const choices = await getSetting<Choices>(CHOICES, {})
  return { name: recipe.title, portions: recipe.servings, image: recipe.image, lines: await Promise.all(recipe.ingredients.map((item) => toLine(item, choices))) }
}

export const toIngredients = (draft: ImportDraft): Ingredient[] => draft.lines.filter((line) => !line.skipped && line.food && line.amount)
  .map((line) => ({ key: line.food!.key, name: line.food!.name, unit: line.food!.unit, amount: line.amount!, per: line.food!.per }))

/** Saves a complete draft, as a new recipe or in place of the one with this id. */
export async function saveImport(draft: ImportDraft, replaces: string | null): Promise<string> {
  const id = replaces ?? newId()
  const skipped = draft.lines.filter((line) => line.skipped).map((line) => line.raw.name)
  await db.transaction('rw', db.recipes, db.settings, async () => {
    const image = draft.image ?? (await db.recipes.get(id))?.image
    await db.recipes.put({
      id, name: draft.name.trim(), portions: draft.portions!, ingredients: toIngredients(draft), updatedAt: Date.now(),
      ...(image && { image }), ...(skipped.length > 0 && { skipped }),
    })
    const choices = { ...(await getSetting<Choices>(CHOICES, {})) }
    for (const line of draft.lines) {
      if (!line.chosen || line.skipped || !line.food || !line.amount) continue
      const usual = convert(line.quantity, line.food.unit, line.weights)?.amount
      const per = line.quantity.amount !== null && line.quantity.measure !== 'g' && usual !== line.amount ? line.amount / line.quantity.amount : null
      choices[choiceKey(line)] = { key: line.food.key, per }
    }
    await setSetting(CHOICES, choices)
  })
  return id
}
