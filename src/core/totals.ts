import { emptyNutrients, NUTRIENTS, type Nutrient, type Nutrients } from './nutrition'

export type Unit = 'g' | 'ml' | 'portion'

/** Nutrients of an amount. "per" refers to 100 g, 100 ml or one portion. */
export function scale(per: Nutrients, unit: Unit, amount: number): Nutrients {
  const factor = unit === 'portion' ? amount : amount / 100
  const out = emptyNutrients()
  for (const key of NUTRIENTS) out[key] = per[key] === null ? null : per[key] * factor
  return out
}

/** Sum of the known values. "partial" says that something unknown is missing from it. */
export interface Total { value: number; partial: boolean }
export type Totals = Record<Nutrient, Total>

export function addUp(items: Nutrients[]): Totals {
  const totals = {} as Totals
  for (const key of NUTRIENTS) {
    totals[key] = {
      value: items.reduce((sum, item) => sum + (item[key] ?? 0), 0),
      partial: items.some((item) => item[key] === null),
    }
  }
  return totals
}

export interface Ingredient { key: string; name: string; unit: Unit; amount: number; per: Nutrients }

/** Nutrients of one portion. A value is unknown as soon as one ingredient lacks it. */
export function perPortion(ingredients: Ingredient[], portions: number): Nutrients {
  const out = emptyNutrients()
  if (ingredients.length === 0 || !(portions > 0)) return out
  const totals = addUp(ingredients.map((item) => scale(item.per, item.unit, item.amount)))
  for (const key of NUTRIENTS) out[key] = totals[key].partial ? null : totals[key].value / portions
  return out
}
