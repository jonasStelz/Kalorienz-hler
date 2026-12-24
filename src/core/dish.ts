import { drinkUnit } from './drinks'
import type { Nutrients } from './nutrition'
import type { Unit } from './totals'

/** Foods from one photo that are shown as one dish. Each part stays an entry of its own. */
export interface Dish { id: string; name: string }

interface Part { name: string; unit: Unit; amount: number; per: Nutrients }
interface PhotoEntry extends Part { id: string; date: string; meal: string; key: string; createdAt: number; dish?: Dish }

/** Drinks stand beside the dish. Early versions stored every drink in g, so the name counts too. */
const DRINK = /schorle|saft\b|limo|cola|eistee|\bbier\b|\bwein\b|smoothie|kaffee|cappuccino|latte|kakao|tee\b|wasser\b/i
const isDrink = (item: Part) => drinkUnit(item) === 'ml'

export const dishParts = <T extends Part>(items: T[]): T[] => items.filter((item) => !isDrink(item))

/** Names a dish after its two parts with the most energy: "Spaghetti mit Sauce Bolognese". */
export function nameDish(parts: Part[]): string {
  const energy = (item: Part) => (item.per.kcal ?? 0) * item.amount
  const names = [...parts].sort((a, b) => energy(b) - energy(a)).map((item) => item.name.split(/[,(]/)[0]!.trim() || item.name)
  return [...new Set(names)].slice(0, 2).join(' mit ').slice(0, 200)
}

/** Rows of a list in their order: single entries, and dishes with all their parts at the place of the first one. */
export function groupDishes<T extends { dish?: Dish }>(entries: T[]): { dish: Dish | null; entries: T[] }[] {
  const rows: { dish: Dish | null; entries: T[] }[] = []
  for (const entry of entries) {
    const row = entry.dish && rows.find((item) => item.dish?.id === entry.dish!.id)
    if (row) row.entries.push(entry)
    else rows.push({ dish: entry.dish ?? null, entries: [entry] })
  }
  return rows
}

/**
 * Finds the dishes among photo entries from before dishes were stored. Foods of one photo were saved with times one
 * millisecond apart, which nobody can do by hand. Entries that were moved apart since stay single.
 */
export function findDishes(entries: PhotoEntry[]): Map<string, Dish> {
  const photos = entries.filter((entry) => entry.key.startsWith('photo:') && !entry.dish).sort((a, b) => a.createdAt - b.createdAt)
  const batches: PhotoEntry[][] = []
  for (const entry of photos) {
    const last = batches.at(-1)?.at(-1)
    if (last && entry.createdAt - last.createdAt < 30) batches.at(-1)!.push(entry)
    else batches.push([entry])
  }
  const dishes = new Map<string, Dish>()
  for (const batch of batches) {
    const parts = dishParts(batch).filter((item) => !DRINK.test(item.name))
    const [first] = parts
    if (!first || parts.length < 2 || parts.some((item) => item.date !== first.date || item.meal !== first.meal)) continue
    const dish = { id: first.id, name: nameDish(parts) }
    for (const item of parts) dishes.set(item.id, dish)
  }
  return dishes
}
