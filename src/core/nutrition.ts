export const NUTRIENTS = ['kcal', 'fat', 'carbs', 'sugar', 'protein', 'salt'] as const
export type Nutrient = (typeof NUTRIENTS)[number]

/** Values per 100 g or 100 ml. null means unknown and must never be treated as 0. */
export type Nutrients = Record<Nutrient, number | null>
export type Basis = 'g' | 'ml'

export const NUTRIENT_LABELS: Record<Nutrient, string> = {
  kcal: 'Energie', fat: 'Fett', carbs: 'Kohlenhydrate', sugar: 'davon Zucker', protein: 'Eiweiß', salt: 'Salz',
}

export const KJ_PER_KCAL = 4.184

export const emptyNutrients = (): Nutrients =>
  ({ kcal: null, fat: null, carbs: null, sugar: null, protein: null, salt: null })

export const missingNutrients = (n: Nutrients): Nutrient[] => NUTRIENTS.filter((key) => n[key] === null)

/** Energy sources outside the six main values. They are optional and only refine the energy check. */
export interface Extras { /** Percent by volume. */ alcohol?: number | null; /** g per 100 g or ml. */ fiber?: number | null }

/** 1 % vol in 100 ml is 0.789 g of ethanol with 7 kcal/g. */
const KCAL_PER_PERCENT_ALCOHOL = 0.789 * 7

/** Energy from macros with the EU labelling factors. null unless all three are known. */
export function kcalFromMacros(n: Nutrients, extras: Extras = {}): number | null {
  if (n.fat === null || n.carbs === null || n.protein === null) return null
  return n.fat * 9 + n.carbs * 4 + n.protein * 4 + (extras.fiber ?? 0) * 2 + (extras.alcohol ?? 0) * KCAL_PER_PERCENT_ALCOHOL
}

export interface Issue { fields: Nutrient[]; text: string }

const fmt = (value: number) => Math.round(value).toLocaleString('de-DE')

/** Marks implausible values. It never changes them. */
export function findIssues(n: Nutrients, basis: Basis, extras: Extras = {}): Issue[] {
  const issues: Issue[] = []
  // 100 ml of syrup can weigh about 140 g, so ml values get more headroom.
  const maxMass = basis === 'ml' ? 140 : 100

  for (const key of NUTRIENTS) {
    const value = n[key]
    if (value === null) continue
    if (value < 0) issues.push({ fields: [key], text: `${NUTRIENT_LABELS[key]}: negativer Wert.` })
    else if (key !== 'kcal' && value > maxMass)
      issues.push({ fields: [key], text: `${NUTRIENT_LABELS[key]}: mehr als ${maxMass} g je 100 ${basis} ist nicht möglich.` })
  }

  const expected = kcalFromMacros(n, extras)
  if (n.kcal !== null) {
    // Beer without its alcohol content looks just like a kJ value: 42 kcal, but 10 kcal from macros.
    const drinkHint = basis === 'ml' && extras.alcohol == null ? ' Enthält das Getränk Alkohol, kann der Wert stimmen. Trage dann den Alkoholgehalt ein.' : ''
    const swapped = expected !== null && expected > 5 && Math.abs(n.kcal / expected / KJ_PER_KCAL - 1) < 0.12
    if (swapped) {
      issues.push({ fields: ['kcal'], text: `Energie sieht nach kJ statt kcal aus. Aus den Makros ergeben sich etwa ${fmt(expected)} kcal.${drinkHint}` })
    } else if (n.kcal > 905) {
      issues.push({ fields: ['kcal'], text: 'Energie: mehr als 900 kcal je 100 g ist nicht möglich. Vielleicht ist es der kJ-Wert.' })
    } else if (expected !== null) {
      const difference = n.kcal - expected
      if (Math.abs(difference) > Math.max(15, 0.2 * Math.max(n.kcal, expected))) {
        const reason = difference > 0
          ? basis === 'ml'
            ? 'Enthält das Getränk Alkohol, trage bei den Werten auch den Alkoholgehalt ein.'
            : 'Bei vielen Ballaststoffen oder Alkohol kann das stimmen.'
          : 'Bei Süßungsmitteln wie Erythrit kann das stimmen.'
        issues.push({ fields: ['kcal'], text: `Energie passt nicht zu den Makros: angegeben ${fmt(n.kcal)} kcal, berechnet etwa ${fmt(expected)} kcal. ${reason}` })
      }
    } else if (n.fat !== null && n.fat * 9 > n.kcal + Math.max(15, 0.1 * n.kcal)) {
      issues.push({ fields: ['kcal', 'fat'], text: 'Allein das Fett hat mehr Energie als angegeben.' })
    }
  }
  if (n.sugar !== null && n.carbs !== null && n.sugar > n.carbs + 0.1)
    issues.push({ fields: ['sugar', 'carbs'], text: 'Zucker ist höher als die Kohlenhydrate, zu denen er gehört.' })

  const mass = (n.fat ?? 0) + (n.carbs ?? 0) + (n.protein ?? 0) + (n.salt ?? 0)
  if (mass > maxMass + 2)
    issues.push({ fields: ['fat', 'carbs', 'protein', 'salt'], text: `Fett, Kohlenhydrate, Eiweiß und Salz ergeben zusammen mehr als ${maxMass} g.` })
  return issues
}

/**
 * Parses a German or English decimal. Empty means unknown (null), garbage means NaN.
 * "2.000" is two thousand, as the app itself prints it, but "0.107" is a decimal.
 */
export function parseDecimal(input: string): number | null {
  const trimmed = input.trim()
  const grouped = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(trimmed)
  const text = (grouped ? trimmed.replaceAll('.', '') : trimmed).replace(',', '.')
  if (text === '') return null
  return /^\d+(\.\d+)?$|^\.\d+$/.test(text) ? Number(text) : NaN
}
