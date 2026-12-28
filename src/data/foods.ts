import { drinkUnit } from '../core/drinks'
import { impliedSaturated, type Nutrients } from '../core/nutrition'
import { normalise, search, spellings } from '../core/search'
import { perPortion, type Unit } from '../core/totals'
import { db, type FoodPrefs, type Portion, type Product, type Recipe } from './db'

/** Common view on products, own foods, built-in foods and recipes. */
export interface Food {
  key: string
  name: string
  brand: string
  unit: Unit
  per: Nutrients
  portions: Portion[]
  kind: 'product' | 'own' | 'bls' | 'recipe'
  image?: string
}

type BlsRow = [code: string, name: string, kcal: number | null, fat: number | null, carbs: number | null, sugar: number | null, protein: number | null, salt: number | null, saturated: number | null]

const fromBls = ([code, name, kcal, fat, carbs, sugar, protein, salt, saturated]: BlsRow): Food => {
  const per = { kcal, fat, saturated: saturated ?? impliedSaturated(fat), carbs, sugar, protein, salt }
  return { key: `bls:${code}`, name, brand: '', unit: drinkUnit({ name, unit: 'g', per }), per, portions: [], kind: 'bls' }
}

export const fromProduct = (product: Product): Food => ({
  key: product.code, name: product.name || product.code, brand: product.brand, unit: product.basis, per: product.nutrients,
  portions: product.portions ?? [], kind: product.code.startsWith('own:') ? 'own' : 'product',
})
export const fromRecipe = (recipe: Recipe): Food => ({
  key: `recipe:${recipe.id}`, name: recipe.name, brand: '', unit: 'portion', per: perPortion(recipe.ingredients, recipe.portions), portions: [], kind: 'recipe', image: recipe.image,
})

interface Indexed { food: Food; names: string[] }
let bls: Promise<Indexed[]> | null = null

/** The built-in food table (BLS 4.0) is loaded once, on first use. */
function loadBls(): Promise<Indexed[]> {
  bls ??= (async () => {
    const response = await fetch(new URL('./bls.json', document.baseURI))
    if (!response.ok) throw new Error(`bls.json: ${response.status}`)
    return ((await response.json()) as BlsRow[]).map((row) => ({ food: fromBls(row), names: spellings(row[1]) }))
  })()
  bls.catch(() => { bls = null })
  return bls
}

export async function getFood(key: string): Promise<Food | null> {
  if (key.startsWith('bls:')) return (await loadBls()).find((item) => item.food.key === key)?.food ?? null
  if (key.startsWith('recipe:')) {
    const recipe = await db.recipes.get(key.slice(7))
    return recipe ? fromRecipe(recipe) : null
  }
  const product = await db.products.get(key)
  return product ? fromProduct(product) : null
}

export async function ownFoods(): Promise<Food[]> {
  const [recipes, products] = await Promise.all([db.recipes.toArray(), db.products.toArray()])
  return [...recipes.map(fromRecipe), ...products.map(fromProduct)]
}

export interface SearchResult { own: Food[]; bls: Food[]; /** The built-in table could not be loaded. */ failed: boolean }

export async function searchFoods(query: string, withRecipes: boolean): Promise<SearchResult> {
  const own = (await ownFoods()).filter((food) => withRecipes || food.kind !== 'recipe')
    .map((food) => ({ food, names: spellings(`${food.name} ${food.brand}`) }))
  let table: Indexed[] = []
  let failed = false
  try { table = await loadBls() } catch { failed = true }
  const find = (items: Indexed[], limit: number) => search(items, (item) => item.names, query, limit).map((item) => item.food)
  return { own: find(own, 20), bls: find(table, 60), failed }
}

/** A food with exactly this name: own foods first, then the built-in table, where "Lachs roh" is meant by "Lachs". */
export async function findByName(name: string, inTable: boolean): Promise<Food | null> {
  const wanted = normalise(name)
  const own = (await db.products.toArray()).find((product) => normalise(product.name) === wanted)
  if (own) return fromProduct(own)
  if (!inTable) return null
  const table = await loadBls()
  return table.find(({ food }) => food.name.replace(/,? roh$/, '').split('/').some((part) => normalise(part) === wanted))?.food ?? null
}

/**
 * Entries and recipes from before version 0.10 lack saturated fat. Those copied from the built-in table get it from there.
 * All other values stay as they are. Returns whether anything changed.
 */
export async function fillSaturated(): Promise<boolean> {
  const lacks = (item: { key: string; per: Nutrients }) => item.key.startsWith('bls:') && item.per.saturated === null
  let entries = await db.entries.where('key').startsWith('bls:').filter(lacks).toArray()
  let recipes = (await db.recipes.toArray()).filter((recipe) => recipe.ingredients.some(lacks))
  if (entries.length + recipes.length === 0) return false
  const known = new Map((await loadBls()).map(({ food }) => [food.key, food.per.saturated]))
  // The table itself has a few gaps.
  const fillable = (item: { key: string; per: Nutrients }) => lacks(item) && known.get(item.key) != null
  entries = entries.filter(fillable)
  recipes = recipes.filter((recipe) => recipe.ingredients.some(fillable))
  if (entries.length + recipes.length === 0) return false
  const fill = (item: { key: string; per: Nutrients }) => { if (fillable(item)) item.per.saturated = known.get(item.key)! }
  await db.transaction('rw', db.entries, db.recipes, async () => {
    await db.entries.where('id').anyOf(entries.map((entry) => entry.id)).modify(fill)
    await db.recipes.where('id').anyOf(recipes.map((recipe) => recipe.id)).modify((recipe) => recipe.ingredients.forEach(fill))
  })
  return true
}

const noPrefs = (key: string): FoodPrefs => ({ key, favorite: 0, portions: [], lastAmount: null, lastUsed: 0 })
export const getPrefs = async (key: string): Promise<FoodPrefs> => (await db.prefs.get(key)) ?? noPrefs(key)

export async function changePrefs(key: string, change: Partial<FoodPrefs>): Promise<void> {
  await db.transaction('rw', db.prefs, async () => { await db.prefs.put({ ...(await getPrefs(key)), ...change }) })
}

/** Favourites by name and recently used foods. Foods that no longer exist are left out. */
export async function quickFoods(withRecipes: boolean): Promise<{ favorites: Food[]; recent: Food[] }> {
  const load = async (prefs: FoodPrefs[]) =>
    (await Promise.all(prefs.map((item) => getFood(item.key).catch(() => null)))).filter((food): food is Food => food !== null && (withRecipes || food.kind !== 'recipe'))
  const favorites = await load(await db.prefs.where('favorite').equals(1).toArray())
  const recent = await load(await db.prefs.orderBy('lastUsed').reverse().filter((item) => item.lastUsed > 0 && !item.favorite).limit(25).toArray())
  return { favorites: favorites.sort((a, b) => a.name.localeCompare(b.name, 'de')), recent }
}

export async function deleteFood(key: string): Promise<void> {
  await db.transaction('rw', db.products, db.recipes, db.prefs, async () => {
    if (key.startsWith('recipe:')) await db.recipes.delete(key.slice(7))
    else await db.products.delete(key)
    await db.prefs.delete(key)
  })
}
