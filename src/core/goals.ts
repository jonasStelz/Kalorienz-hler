export interface Goals {
  kcal: number | null
  fat: number | null
  carbs: number | null
  protein: number | null
  /** ml per day */
  water: number | null
  /** Adds the energy of recorded activities to the daily goal. */
  addActivity: boolean
}

export const NO_GOALS: Goals = { kcal: null, fat: null, carbs: null, protein: null, water: null, addActivity: false }

/** WHO guideline (2023) for adults: at most 10 % of the energy from saturated fat, which has 9 kcal/g. */
export const SATURATED_PERCENT = 10
export const saturatedLimit = (goals: Goals): number | null => (goals.kcal === null ? null : Math.round((goals.kcal * SATURATED_PERCENT) / 100 / 9))

export interface Profile {
  sex: 'f' | 'm'
  birthYear: number
  heightCm: number
  weightKg: number
  /** Physical activity level, total divided by resting energy. */
  pal: number
  /** Wanted weight change in kg per week, negative for losing. */
  weeklyKg: number
  /** Share of energy in percent; they add up to 100. */
  fatPercent: number
  carbsPercent: number
  proteinPercent: number
}

export const PAL_LEVELS: [number, string][] = [
  [1.2, 'Fast nur sitzend oder liegend'],
  [1.4, 'Sitzend, wenig Bewegung in der Freizeit'],
  [1.6, 'Sitzend, dazwischen gehend oder stehend'],
  [1.8, 'Überwiegend gehend oder stehend'],
  [2.0, 'Körperlich schwere Arbeit oder viel Sport'],
]
/** Common approximation for the energy in 1 kg of body weight. */
export const KCAL_PER_KG = 7700
export const MIN_KCAL = { f: 1200, m: 1500 }

export interface GoalResult {
  resting: number
  total: number
  goals: Goals
  notes: string[]
}

export type Body = Pick<Profile, 'sex' | 'birthYear' | 'heightCm' | 'weightKg' | 'pal'>

/** Lowest body mass index the app supports as a target. Below it is underweight (WHO). */
export const MIN_BMI = 18.5
export const bmiOf = (weightKg: number, heightCm: number) => weightKg / (heightCm / 100) ** 2

/** Why the formula must not be used for this body, or null. */
export function bodyError({ birthYear, heightCm, weightKg, pal }: Body, year: number): string | null {
  const age = year - birthYear
  if (!(age >= 0 && age <= 110)) return 'Bitte das Geburtsjahr mit vier Ziffern eingeben, zum Beispiel 1990.'
  if (age < 18) return 'Die Formel gilt nur für Erwachsene. Bitte setze die Ziele selbst, unter 18 Jahren am besten mit ärztlichem Rat.'
  if (!(heightCm >= 120 && heightCm <= 230)) return 'Bitte eine Größe zwischen 120 und 230 cm eingeben.'
  if (!(weightKg >= 30 && weightKg <= 350)) return 'Bitte ein Gewicht zwischen 30 und 350 kg eingeben.'
  if (!(pal >= 1 && pal <= 2.6)) return 'Bitte eine Aktivität wählen.'
  return null
}

/** Mifflin-St Jeor (1990), valid for adults: kcal per day at rest and in total. */
export function energyNeed({ sex, birthYear, heightCm, weightKg, pal }: Body, year: number): { resting: number; total: number } {
  const resting = 10 * weightKg + 6.25 * heightCm - 5 * (year - birthYear) + (sex === 'm' ? 5 : -161)
  return { resting, total: resting * pal }
}

/** Daily goals from the body. Returns a reason instead if the formula must not be used. */
export function computeGoals(profile: Profile, year: number, previous: Goals): GoalResult | { error: string } {
  const { sex, heightCm, weightKg, weeklyKg, fatPercent, carbsPercent, proteinPercent } = profile
  const error = bodyError(profile, year)
  if (error) return { error }
  if (!(weeklyKg >= -1 && weeklyKg <= 1)) return { error: 'Bitte höchstens 1 kg pro Woche eingeben.' }
  if (Math.abs(fatPercent + carbsPercent + proteinPercent - 100) > 0.01 || Math.min(fatPercent, carbsPercent, proteinPercent) < 0)
    return { error: 'Die Anteile von Fett, Kohlenhydraten und Eiweiß müssen zusammen 100 % ergeben.' }
  if (bmiOf(weightKg, heightCm) < MIN_BMI && weeklyKg < 0) return { error: 'Dein Gewicht liegt schon im Untergewicht (BMI unter 18,5). Ein Ziel zum Abnehmen wird deshalb nicht berechnet.' }

  const { resting, total } = energyNeed(profile, year)
  const wanted = total + (weeklyKg * KCAL_PER_KG) / 7
  const notes: string[] = []
  let kcal = wanted
  if (kcal < MIN_KCAL[sex]) {
    kcal = MIN_KCAL[sex]
    notes.push(`Rechnerisch wären es ${Math.round(wanted)} kcal. Weniger als ${kcal} kcal am Tag schlägt die App nicht vor.${weeklyKg < 0 ? ' Du nimmst also langsamer ab als gewählt.' : ''}`)
  } else if (kcal < resting) {
    notes.push('Das Ziel liegt unter deinem Ruheumsatz. Ein kleineres Wochenziel ist auf Dauer leichter durchzuhalten.')
  }
  kcal = Math.round(kcal / 10) * 10
  return {
    resting, total, notes,
    goals: {
      ...previous, kcal,
      fat: Math.round((kcal * fatPercent) / 100 / 9),
      carbs: Math.round((kcal * carbsPercent) / 100 / 4),
      protein: Math.round((kcal * proteinPercent) / 100 / 4),
    },
  }
}
