import type { Nutrients } from './nutrition'
import type { Unit } from './totals'

interface Drink { name: string; unit: Unit; per: Nutrients }

/** Tea, coffee and water as they are named in German and on some imported bottles. */
const NAMES = /wasser|sprudel|\bsoda\b|tee\b|kaffee|espresso|americano|mokka|\b(water|acqua|tea)\b/
/** Water without printed values is still water. */
const PLAIN = /(mineral|leitungs|quell|heil|tafel|trink)wasser/
const NOT = /\bgesüßt|mit zucker|mit honig|süßungsmittel|süßstoff|zero|light|\bdiät|eistee|limo|cola|schorle|sirup|alkohol|brühe|suppe|soße|sauce/
/** Tea with sugar has 7 kcal per 100 ml, a plain infusion up to 2. */
const MAX_KCAL = 4
const MAX_SUGAR = 0.6

/** Plain water and unsweetened tea or coffee. They count as water, and 1 g of them is 1 ml. */
export function isWater({ name, unit, per }: Drink): boolean {
  const text = name.toLowerCase()
  if (unit === 'portion' || !NAMES.test(text) || NOT.test(text)) return false
  if (per.kcal === null) return PLAIN.test(text) && (per.sugar ?? 0) <= MAX_SUGAR
  return per.kcal <= MAX_KCAL && (per.sugar ?? 0) <= MAX_SUGAR
}

export const waterOf = (item: Drink & { amount: number }): number => (isWater(item) ? item.amount : 0)
/** Drinks are measured in ml, also where the source says g. */
export const drinkUnit = (item: Drink): Unit => (isWater(item) ? 'ml' : item.unit)
