import { isCorrected, type Correction, type Guess } from '../core/estimate'
import { db, type Entry } from './db'

/** Enough to show a pattern, few enough to keep the request small. */
const MAX_CORRECTIONS = 20

/** The amount that stood on the table. Eating half of it or a second helping does not make the estimate wrong. */
export const fullAmount = (entry: Entry): number => entry.amount / (entry.share ?? 1)

/** The entry with another share of the food eaten. The first guess is kept to learn from. */
export const withShare = (entry: Entry, share: number): Entry =>
  ({ ...entry, amount: fullAmount(entry) * share, share, ...(entry.estimated && { guess: guessOf(entry) }) })

/** Changes how much was eaten of all parts of a dish. */
export const setShare = (ids: string[], share: number) =>
  db.entries.where('id').anyOf(ids).modify((entry) => { Object.assign(entry, withShare(entry, share)) })

/** What the estimate of an entry was. Entries from before guesses were stored count as guessed as they are. */
export const guessOf = (entry: Entry): Guess | null =>
  entry.guess !== undefined ? entry.guess : entry.estimated ? { name: entry.name, grams: fullAmount(entry), kcal: entry.per.kcal } : null

export const correctionOf = (entry: Entry): Correction | null => {
  const guess = guessOf(entry)
  const correction = guess && { guess, actual: { name: entry.name, grams: fullAmount(entry), kcal: entry.per.kcal } }
  return correction && isCorrected(correction) ? correction : null
}

/** The latest corrected estimates in the diary, newest first. */
export async function latestCorrections(): Promise<{ id: string; correction: Correction }[]> {
  const entries = await db.entries.where('key').startsWith('photo:').toArray()
  return entries.sort((a, b) => b.createdAt - a.createdAt)
    .flatMap((entry) => { const correction = correctionOf(entry); return correction ? [{ id: entry.id, correction }] : [] })
    .slice(0, MAX_CORRECTIONS)
}

/** Keeps the entries but no longer learns from them. */
export const forgetCorrections = (ids: string[]) => db.entries.where('id').anyOf(ids).modify({ guess: null })
