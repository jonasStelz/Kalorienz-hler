import type { Best, Kind, WorkoutSet } from '../core/training'
import type { Workout } from '../data/db'
import { records } from '../data/training'
import { formatNumber, h } from './dom'
import { icon } from './icons'

/** "40 kg × 10", "12 Wdh." or "45 s". */
export function setText(kind: Kind, { kg, count }: Best | WorkoutSet): string {
  if (kind === 'time') return `${formatNumber(count ?? 0, 0)} s`
  if (kind === 'reps') return `${formatNumber(count ?? 0, 0)} Wdh.`
  return `${kg === null ? '–' : formatNumber(kg, 2)} kg × ${formatNumber(count ?? 0, 0)}`
}

/** New bests of a workout, or nothing. */
export async function recordList(workout: Workout): Promise<HTMLElement | null> {
  const list = await records(workout)
  if (list.length === 0) return null
  return h('section', { className: 'hero records' }, h('h2', {}, icon('trophy'), list.length === 1 ? 'Neuer Bestwert' : `${list.length} neue Bestwerte`),
    h('ul', {}, ...list.map((item) => h('li', {}, h('span', {}, item.name), h('strong', {}, setText(item.kind, item.best))))))
}

/** What was done, closed until it is wanted. */
export const setList = (workout: Workout): HTMLElement => {
  const items = workout.items.map((item) => ({ ...item, list: item.list.filter((set) => set.done) })).filter((item) => item.list.length > 0)
  return h('details', { className: 'card' }, h('summary', {}, `${items.length} ${items.length === 1 ? 'Übung' : 'Übungen'}`),
    h('dl', { className: 'set-list' }, ...items.flatMap((item) => [h('dt', {}, item.name), h('dd', {}, item.list.map((set) => setText(item.kind, set)).join(' · '))])))
}
