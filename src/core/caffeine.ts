import type { Nutrients } from './nutrition'
import type { Unit } from './totals'

interface Drink { name: string; unit: Unit; per: Nutrients }

/** mg per day that raise no safety concern for healthy adults who are not pregnant, from all sources (EFSA 2015). */
export const CAFFEINE_LIMIT = 400

// mg per 100 ml from the servings EFSA used: filter coffee 90 mg in 200 ml, espresso 80 mg in 60 ml, black tea 50 mg in 220 ml.
const COFFEE = 45
const ESPRESSO = (80 / 60) * 100
/** Our assumption: one espresso of 30 ml in a cup of 150 ml, or in a larger drink of 200 ml. */
const CAPPUCCINO = (ESPRESSO * 30) / 150
const MILK_COFFEE = (ESPRESSO * 30) / 200

/** The first match counts. */
const DRINKS: [RegExp, number][] = [
  [/cappuccino|flat white|melange/, CAPPUCCINO],
  [/latte macchiato|caff?[eèé] latte|\blatte\b|milchkaffee|eiskaffee|halb und halb|milchmischgetränk.*kaffee/, MILK_COFFEE],
  [/espresso|ristretto|mokka/, ESPRESSO],
  [/kaffee|americano|\bcoffee\b/, COFFEE],
  [/schwarztee|schwarzer tee|earl grey|darjeeling|assam/, (50 / 220) * 100],
  [/grüntee|grüner tee/, (22 / 220) * 100],
  [/eistee/, (14 / 250) * 100],
  [/\bcola|\bpepsi\b/, (40 / 355) * 100],
  [/energy[ -]?drink|\bred bull\b/, (80 / 250) * 100],
]
/** Without caffeine, with an unknown amount, or no drink at all. */
const NOT = /entkoffeiniert|koffeinfrei|koffeinreduziert|ohne koffein|decaf|ersatz|zichorie|getreidekaffee|malzkaffee|dinkelkaffee|lupinenkaffee|matcha|chai|kaffeesahne|kaffeemilch|kaffeeobers|kaffeeweißer|pulver|bohnen|bier/
/** Chocolate, ice cream, cakes and powders with coffee have more energy than any of these drinks. */
const MAX_KCAL = 80

/** Estimated mg per 100 ml, recognised by name. 0 for everything that is not known to contain caffeine. */
export function caffeinePer100({ name, unit, per }: Drink): number {
  const text = name.toLowerCase()
  if (unit === 'portion' || NOT.test(text) || (per.kcal ?? 0) > MAX_KCAL) return 0
  return DRINKS.find(([names]) => names.test(text))?.[1] ?? 0
}

/** Estimated mg in an amount. 1 g of a drink is taken as 1 ml. */
export const caffeineOf = (item: Drink & { amount: number }): number => (caffeinePer100(item) * item.amount) / 100

/** The coffees that are one tap away, with their key in the food table. */
export const COFFEES = [
  { icon: 'coffee', name: 'Kaffee', key: 'bls:N410100', ml: 200 },
  { icon: 'espresso', name: 'Espresso', key: 'bls:N411100', ml: 30 },
  { icon: 'cappuccino', name: 'Cappuccino', key: 'bls:N414000', ml: 150 },
] as const
