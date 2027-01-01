import { bmiOf, energyNeed, KCAL_PER_KG, MIN_BMI, MIN_KCAL, type Body } from './goals'

/**
 * A lighter body needs less energy, so the same food leaves a smaller deficit every week.
 * Hall et al. (Lancet 2011, doi 10.1016/S0140-6736(11)60812-X): about 100 kJ (24 kcal) per day less for each kg lost.
 */
export const KCAL_PER_DAY_AND_KG = 24
/** Days after which about two thirds of the final change are reached. */
const TAU = KCAL_PER_KG / KCAL_PER_DAY_AND_KG
/** 1 kg per week at the start, as for the goals. */
const MAX_DEFICIT = 1100
export const DEFICIT_STEP = 50
/** The forecast gets too vague after that. */
export const MAX_DAYS = 3 * 365

/** Lightest weight the forecast goes to. */
export const lowestWeight = (heightCm: number) => MIN_BMI * (heightCm / 100) ** 2

/** Largest supported daily deficit in kcal. 0: none, because it would leave too little food or the person is too light. */
export function maxDeficit(body: Body, year: number): number {
  if (bmiOf(body.weightKg, body.heightCm) <= MIN_BMI) return 0
  const room = energyNeed(body, year).total - MIN_KCAL[body.sex]
  return Math.max(0, Math.floor(Math.min(MAX_DEFICIT, room) / DEFICIT_STEP) * DEFICIT_STEP)
}

/** kg lost after some days when eating the same every day, starting with this deficit. */
export const lossAfter = (deficit: number, days: number) => (deficit / KCAL_PER_DAY_AND_KG) * (1 - Math.exp(-days / TAU))

/** Days until so many kg are lost. null: never, or later than can be said. */
export function daysToLose(kg: number, deficit: number): number | null {
  const left = 1 - (kg * KCAL_PER_DAY_AND_KG) / deficit
  if (left <= 0) return null
  const days = Math.ceil(-TAU * Math.log(left))
  return days > MAX_DAYS ? null : days
}
