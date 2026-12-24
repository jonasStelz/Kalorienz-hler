import { addDays, type Day } from './dates'

/** Share of the energy goal that counts as reached. Far too little is not a success either. */
export const IN_GOAL = { from: 0.85, to: 1.05 }

/** One day of the calorie curve. */
export interface CurvePoint { day: Day; /** null: nothing recorded, never shown as 0 */ kcal: number | null; partial: boolean; goal: number | null }

/** Days in a row with entries. Today only extends the series, so it is not broken in the morning. */
export function streak(recorded: Set<Day>, today: Day): number {
  let day = recorded.has(today) ? today : addDays(today, -1)
  let count = 0
  while (recorded.has(day)) { count++; day = addDays(day, -1) }
  return count
}

/** How many of the recorded days met the goal. Days with unknown energy cannot be judged. Today counts once it is met. */
export function daysInGoal(points: CurvePoint[], today: Day): { met: number; of: number } {
  let met = 0
  let of = 0
  for (const { day, kcal, partial, goal } of points) {
    if (kcal === null || partial || !goal) continue
    const good = kcal >= goal * IN_GOAL.from && kcal <= goal * IN_GOAL.to
    if (good) met++
    if (good || day !== today) of++
  }
  return { met, of }
}

/** Runs of neighbouring days with a value, as index pairs. The curve is not drawn across gaps. */
export function runs(values: (number | null)[]): [first: number, last: number][] {
  const found: [number, number][] = []
  values.forEach((value, index) => {
    if (value === null) return
    const open = found.at(-1)
    if (open && open[1] === index - 1) open[1] = index
    else found.push([index, index])
  })
  return found
}

/** Smooth path that never swings above or below its points (monotone cubic, Fritsch and Carlson). */
export function smoothPath(points: [x: number, y: number][]): string {
  if (points.length === 0) return ''
  const n = points.length
  const slope = (i: number) => (points[i + 1]![1] - points[i]![1]) / (points[i + 1]![0] - points[i]![0])
  const tangents = points.map((_, i) => {
    if (n === 1) return 0
    if (i === 0) return slope(0)
    if (i === n - 1) return slope(n - 2)
    const [before, after] = [slope(i - 1), slope(i)]
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
  })
  const f = (value: number) => Number(value.toFixed(1))
  let path = `M${f(points[0]![0])} ${f(points[0]![1])}`
  for (let i = 1; i < n; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!]
    const third = (x1 - x0) / 3
    path += `C${f(x0 + third)} ${f(y0 + tangents[i - 1]! * third)} ${f(x1 - third)} ${f(y1 - tangents[i]! * third)} ${f(x1)} ${f(y1)}`
  }
  return path
}
