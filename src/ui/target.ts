import { toDay, type Day } from '../core/dates'
import type { Ingredient } from '../core/totals'
import type { Meal } from '../data/db'
import type { Food } from '../data/foods'

/** Where a chosen food goes: into the diary or into a recipe. */
export interface FoodForm { key: string; amount: string; meal: Meal; date: Day }
export type Target = { /** Unsaved input of the food view, so rebuilding it loses nothing. */ form?: FoodForm } & (
 
  | { kind: 'diary'; date: Day; meal: Meal; /** Open views to return to. */ depth: number }
  | { kind: 'recipe'; add(ingredient: Ingredient): void; depth: number; /** What to search for first. */ query?: string; /** The amount to suggest, in the unit of the food. */ amountOf?(food: Food): number | null })

export function mealByTime(hour = new Date().getHours()): Meal {
  if (hour >= 4 && hour < 11) return 'breakfast'
  if (hour >= 11 && hour < 15) return 'lunch'
  if (hour >= 17 && hour < 22) return 'dinner'
  return 'snack'
}

export const diaryNow = (): Target => ({ kind: 'diary', date: toDay(), meal: mealByTime(), depth: 1 })
