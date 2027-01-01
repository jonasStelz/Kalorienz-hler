/**
 * Training plan: builds a week from sports, equipment and free days, and says what is next.
 * Everything here is calculated on the device and has no side effects.
 */
import { addDays, fromDay, periodRange, type Day } from './dates'
import { findSport } from './sports'

export const EQUIPMENT = {
  dumbbells: 'Kurzhanteln', barbell: 'Langhantel', rack: 'Rack', bench: 'Bank', kettlebell: 'Kettlebell', bands: 'Bänder',
  pullup: 'Klimmzugstange', cable: 'Kabelzug', machines: 'Maschinen',
} as const
export type Equipment = keyof typeof EQUIPMENT
export const ALL_EQUIPMENT = Object.keys(EQUIPMENT) as Equipment[]

export const GROUPS = { legs: 'Beine', back: 'Rücken', chest: 'Brust', shoulders: 'Schultern', arms: 'Arme', core: 'Bauch' } as const
export type Group = keyof typeof GROUPS

/** weight: kg and repetitions. reps: repetitions only. time: seconds. */
export type Kind = 'weight' | 'reps' | 'time'
type Pattern = 'squat' | 'lunge' | 'hinge' | 'push' | 'row' | 'pulldown' | 'overhead' | 'biceps' | 'triceps' | 'calves' | 'core'

export interface Exercise {
  id: string
  name: string
  group: Group
  kind: Kind
  /** Two dumbbells: the weight is that of one. */
  each?: boolean
}
interface BuiltIn extends Exercise {
  pattern: Pattern
  /** Any one of these sets is enough. Absent: body weight only. */
  needs?: Equipment[][]
}

const GROUP_OF: Record<Pattern, Group> = {
  squat: 'legs', lunge: 'legs', hinge: 'legs', calves: 'legs', push: 'chest', row: 'back', pulldown: 'back', overhead: 'shoulders', biceps: 'arms', triceps: 'arms', core: 'core',
}

type Row = [id: string, name: string, kind: Kind, needs?: Equipment[][], each?: boolean]
/** Per movement, the preferred exercise first. The last ones need nothing where that is possible. */
const LIST: Record<Pattern, Row[]> = {
  squat: [
    ['squat', 'Kniebeuge', 'weight', [['barbell', 'rack']]], ['legpress', 'Beinpresse', 'weight', [['machines']]],
    ['goblet', 'Goblet-Kniebeuge', 'weight', [['dumbbells'], ['kettlebell']]], ['band-squat', 'Kniebeuge mit Band', 'reps', [['bands']]],
    ['air-squat', 'Kniebeuge ohne Gewicht', 'reps'], ['wall-sit', 'Wandsitzen', 'time'],
  ],
  lunge: [
    ['split-squat', 'Ausfallschritt mit Kurzhanteln', 'weight', [['dumbbells']], true], ['leg-extension', 'Beinstrecker', 'weight', [['machines']]],
    ['kettlebell-lunge', 'Ausfallschritt mit Kettlebell', 'weight', [['kettlebell']]], ['lunge', 'Ausfallschritt', 'reps'], ['side-lunge', 'Seitlicher Ausfallschritt', 'reps'],
  ],
  hinge: [
    ['romanian', 'Rumänisches Kreuzheben', 'weight', [['barbell']]], ['leg-curl', 'Beinbeuger', 'weight', [['machines']]],
    ['dumbbell-deadlift', 'Kreuzheben mit Kurzhanteln', 'weight', [['dumbbells']], true], ['swing', 'Kettlebell-Swing', 'weight', [['kettlebell']]],
    ['band-deadlift', 'Kreuzheben mit Band', 'reps', [['bands']]], ['hip-raise', 'Beckenheben', 'reps'], ['single-hip-raise', 'Beckenheben einbeinig', 'reps'],
  ],
  push: [
    ['bench-press', 'Bankdrücken', 'weight', [['barbell', 'bench', 'rack']]], ['dumbbell-press', 'Bankdrücken mit Kurzhanteln', 'weight', [['dumbbells', 'bench']], true],
    ['chest-press', 'Brustpresse', 'weight', [['machines']]], ['floor-press', 'Bodendrücken mit Kurzhanteln', 'weight', [['dumbbells']], true],
    ['band-press', 'Brustdrücken mit Band', 'reps', [['bands']]], ['push-up', 'Liegestütz', 'reps'], ['knee-push-up', 'Liegestütz auf Knien', 'reps'],
  ],
  row: [
    ['barbell-row', 'Rudern mit Langhantel', 'weight', [['barbell']]], ['cable-row', 'Rudern am Kabelzug', 'weight', [['cable']]], ['machine-row', 'Rudermaschine sitzend', 'weight', [['machines']]],
    ['dumbbell-row', 'Einarmiges Rudern', 'weight', [['dumbbells'], ['kettlebell']]], ['band-row', 'Rudern mit Band', 'reps', [['bands']]],
    ['superman', 'Superman', 'reps'], ['prone-raise', 'Armheben in Bauchlage', 'reps'],
  ],
  pulldown: [
    ['pulldown', 'Latzug', 'weight', [['cable'], ['machines']]], ['pull-up', 'Klimmzug', 'reps', [['pullup']]], ['negative-pull-up', 'Klimmzug, nur ablassen', 'reps', [['pullup']]],
    ['pullover', 'Überzüge mit Kurzhantel', 'weight', [['dumbbells', 'bench']]], ['band-pulldown', 'Latzug mit Band', 'reps', [['bands']]],
    ['snow-angel', 'Schneeengel in Bauchlage', 'reps'], ['prone-pull', 'Armzug in Bauchlage', 'reps'],
  ],
  overhead: [
    ['dumbbell-shoulder', 'Schulterdrücken mit Kurzhanteln', 'weight', [['dumbbells']], true], ['barbell-shoulder', 'Schulterdrücken mit Langhantel', 'weight', [['barbell', 'rack']]],
    ['machine-shoulder', 'Schulterpresse', 'weight', [['machines']]], ['lateral-raise', 'Seitheben', 'weight', [['dumbbells']], true],
    ['kettlebell-shoulder', 'Schulterdrücken mit Kettlebell', 'weight', [['kettlebell']]], ['band-shoulder', 'Schulterdrücken mit Band', 'reps', [['bands']]],
    ['pike-push-up', 'Pike-Liegestütz', 'reps'], ['shoulder-tap', 'Schultertippen im Stütz', 'reps'],
  ],
  biceps: [
    ['curl', 'Bizepscurls', 'weight', [['dumbbells']], true], ['cable-curl', 'Bizepscurls am Kabelzug', 'weight', [['cable']]], ['barbell-curl', 'Bizepscurls mit Langhantel', 'weight', [['barbell']]],
    ['kettlebell-curl', 'Bizepscurls mit Kettlebell', 'weight', [['kettlebell']]], ['band-curl', 'Bizepscurls mit Band', 'reps', [['bands']]], ['chin-up', 'Klimmzug im Untergriff', 'reps', [['pullup']]],
  ],
  triceps: [
    ['pushdown', 'Trizepsdrücken am Kabelzug', 'weight', [['cable']]], ['triceps-extension', 'Trizepsdrücken über Kopf', 'weight', [['dumbbells'], ['kettlebell']]],
    ['band-triceps', 'Trizepsdrücken mit Band', 'reps', [['bands']]], ['close-push-up', 'Enger Liegestütz', 'reps'],
  ],
  calves: [
    ['dumbbell-calf', 'Wadenheben mit Kurzhanteln', 'weight', [['dumbbells']], true], ['machine-calf', 'Wadenheben an der Maschine', 'weight', [['machines']]],
    ['calf-raise', 'Wadenheben', 'reps'],
  ],
  core: [
    ['plank', 'Unterarmstütz', 'time'], ['hanging-raise', 'Beinheben im Hängen', 'reps', [['pullup']]], ['dead-bug', 'Käfer', 'reps'], ['crunch', 'Crunch', 'reps'], ['side-plank', 'Seitstütz', 'time'],
  ],
}

export const EXERCISES: BuiltIn[] = (Object.entries(LIST) as [Pattern, Row[]][]).flatMap(([pattern, rows]) =>
  rows.map(([id, name, kind, needs, each]) => ({ id, name, group: GROUP_OF[pattern], kind, pattern, ...(needs && { needs }), ...(each && { each }) })))

export const canDo = (exercise: { needs?: Equipment[][] }, equipment: readonly Equipment[]) =>
  !exercise.needs || exercise.needs.some((set) => set.every((item) => equipment.includes(item)))

export const GOALS = { muscle: 'Muskeln', strength: 'Kraft', fit: 'Fit' } as const
export type TrainingGoal = keyof typeof GOALS
/** Seconds between two sets. */
export const REST: Record<TrainingGoal, number> = { muscle: 90, strength: 150, fit: 60 }

export interface Scheme { sets: number; min: number; max: number }
/** The ACSM (2026) names about 80 % of the maximum for strength, roughly a weight for up to 8 repetitions. */
export function schemeFor(goal: TrainingGoal, kind: Kind): Scheme {
  const sets = goal === 'fit' ? 2 : 3
  if (kind === 'time') return { sets, min: 20, max: 45 }
  if (kind === 'reps') return { sets, min: 8, max: goal === 'strength' ? 12 : 15 }
  return { sets, ...{ muscle: { min: 8, max: 12 }, strength: { min: 5, max: 8 }, fit: { min: 10, max: 15 } }[goal] }
}

/** Keeps a copy of the exercise, so a deleted own exercise stays usable here. */
export interface RoutineItem extends Exercise, Scheme {
  /** Movement for built items, random for added ones. */
  slot: string
  /** kg added after all sets reached the upper number. */
  step: number
  /** The person chose this exercise. */
  swapped?: boolean
  /** The person changed sets, repetitions or step. */
  edited?: boolean
}
export interface Routine { id: string; name: string; items: RoutineItem[]; /** Built items the person took out. */ removed: string[] }

export interface PlanSport { key: string; name: string; perWeek: number; /** First day it counts. */ since: Day }
/** day: 1 is Monday, 7 is Sunday. */
export interface Slot { day: number; key: string }
export interface PlanInput { sports: PlanSport[]; equipment: Equipment[]; goal: TrainingGoal; days: number[] }
export interface Plan extends PlanInput { id: 'current'; slots: Slot[]; routines: Routine[] }

export const STEP = 2.5
export const STRENGTH = 'strength'
/** One key per sport. Own sports go by name. */
export const sportKey = (activity: { sport?: string | null; name: string }) => findSport(activity)?.id ?? `own:${activity.name.trim().toLowerCase()}`

function combinations(days: number[], count: number): number[][] {
  if (count === 0) return [[]]
  return days.flatMap((day, index) => combinations(days.slice(index + 1), count - 1).map((rest) => [day, ...rest]))
}

/** Spreads the sports over the free days: few per day, and the same sport far apart. Fixed slots stay. */
export function distribute(sports: Pick<PlanSport, 'key' | 'perWeek'>[], days: number[], fixed: Slot[] = []): Slot[] {
  const free = [...new Set(days)].sort((a, b) => a - b)
  const slots = [...fixed]
  const open = sports.filter((sport) => !fixed.some((slot) => slot.key === sport.key))
    .sort((a, b) => Number(b.key === STRENGTH) - Number(a.key === STRENGTH) || b.perWeek - a.perWeek)
  for (const { key, perWeek } of open) {
    const cost = (chosen: number[]) => {
      const load = chosen.reduce((sum, day) => sum + slots.filter((slot) => slot.day === day).length, 0)
      // Sunday and Monday are neighbours too.
      const near = chosen.reduce((sum, day, index) => sum + chosen.slice(index + 1).reduce((part, other) => part + 1 / Math.min(other - day, 7 - other + day) ** 2, 0), 0)
      return load * 10 + near
    }
    const best = combinations(free, Math.min(perWeek, free.length)).reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a))
    slots.push(...best.map((day) => ({ day, key })))
  }
  return slots.sort((a, b) => a.day - b.day)
}

const FULL: [string, string, Pattern[]][] = [
  ['full-a', 'Ganzkörper A', ['squat', 'push', 'row', 'hinge', 'overhead', 'core']],
  ['full-b', 'Ganzkörper B', ['hinge', 'overhead', 'pulldown', 'lunge', 'push', 'core']],
]
const SPLIT: [string, string, Pattern[]][] = [
  ['upper-a', 'Oberkörper A', ['push', 'row', 'overhead', 'pulldown', 'biceps', 'triceps']],
  ['lower-a', 'Unterkörper A', ['squat', 'hinge', 'lunge', 'calves', 'core']],
  ['upper-b', 'Oberkörper B', ['pulldown', 'overhead', 'row', 'push', 'triceps', 'biceps']],
  ['lower-b', 'Unterkörper B', ['hinge', 'squat', 'lunge', 'calves', 'core']],
]

/** Every second routine takes the second choice where there is one of the same kind. */
function pick(pattern: Pattern, second: boolean, equipment: Equipment[], used: Set<string>): BuiltIn | undefined {
  const possible = EXERCISES.filter((item) => item.pattern === pattern && !used.has(item.id) && canDo(item, equipment))
  const [first, next] = possible
  return second && next && next.kind === first!.kind ? next : first
}
const exerciseOf = ({ id, name, group, kind, each }: Exercise): Exercise => ({ id, name, group, kind, ...(each && { each }) })
export const newItem = (slot: string, exercise: Exercise, goal: TrainingGoal): RoutineItem => ({ ...exerciseOf(exercise), slot, ...schemeFor(goal, exercise.kind), step: STEP })

function buildRoutines({ sports, equipment, goal }: PlanInput, old?: Plan): Routine[] {
  const strength = sports.find((sport) => sport.key === STRENGTH)
  // Without strength training the routines sleep, so they are back when it is chosen again.
  if (!strength) return old?.routines ?? []
  const templates = strength.perWeek > 3 ? SPLIT : FULL
  const before = old?.routines ?? []
  const sameKind = before.some((routine) => routine.id === templates[0]![0])
  const usable = (item: RoutineItem) => { const known = EXERCISES.find((exercise) => exercise.id === item.id); return !known || canDo(known, equipment) }
  const own = (item: RoutineItem) => !item.swapped || usable(item)

  return templates.map(([id, name, patterns], index) => {
    const source = sameKind ? before.filter((routine) => routine.id === id) : before
    const removed = patterns.filter((pattern) => source.some((routine) => routine.removed.includes(pattern)) && !source.some((routine) => routine.items.some((item) => item.slot === pattern)))
    // Added by hand. After a change between whole body and split they go to the first routine that has the muscle group.
    const added = source.flatMap((routine) => routine.items).filter((item) => !(item.slot in LIST) && usable(item))
      .filter((item) => sameKind || index === Math.max(0, templates.findIndex(([, , list]) => list.some((pattern) => GROUP_OF[pattern] === item.group))))
    const kept = new Map(patterns.flatMap((pattern) => {
      const item = source.flatMap((routine) => routine.items).find((entry) => entry.slot === pattern && (entry.swapped || entry.edited) && own(entry))
      return item ? [[pattern, item] as const] : []
    }))
    const used = new Set([...added, ...[...kept.values()].filter((item) => item.swapped)].map((item) => item.id))
    const items = patterns.filter((pattern) => !removed.includes(pattern)).flatMap((pattern): RoutineItem[] => {
      const last = kept.get(pattern)
      if (last?.swapped) return [last.edited ? last : { ...last, ...schemeFor(goal, last.kind) }]
      const exercise = pick(pattern, index % 2 === 1 || index > 1, equipment, used)
      if (!exercise) return []
      used.add(exercise.id)
      const item = newItem(pattern, exercise, goal)
      return [last && last.kind === exercise.kind ? { ...item, sets: last.sets, min: last.min, max: last.max, step: last.step, edited: true } : item]
    })
    return { id, name, items: [...items, ...added], removed }
  })
}

/** Builds a plan, or changes one: what the person changed by hand stays as far as it still fits. */
export function buildPlan(input: PlanInput, old?: Plan): Plan {
  const days = [...new Set(input.days)].sort((a, b) => a - b)
  const keep = (old?.slots ?? []).filter((slot, _, all) => {
    const sport = input.sports.find((item) => item.key === slot.key)
    const own = all.filter((item) => item.key === slot.key)
    return sport && own.length === sport.perWeek && own.every((item) => days.includes(item.day))
  })
  return { ...input, id: 'current', days, slots: distribute(input.sports, days, keep), routines: buildRoutines({ ...input, days }, old) }
}

export function moveSlot(plan: Plan, slot: Slot, day: number): Plan {
  const slots = plan.slots.map((item) => (item.day === slot.day && item.key === slot.key ? { ...item, day } : item)).sort((a, b) => a.day - b.day)
  return { ...plan, slots, days: [...new Set([...plan.days, day])].sort((a, b) => a - b) }
}

/** Takes one session out. The last one of a sport takes the sport with it; the routines stay for a later return. */
export function removeSlot(plan: Plan, slot: Slot): Plan {
  return {
    ...plan, slots: plan.slots.filter((item) => item.day !== slot.day || item.key !== slot.key),
    sports: plan.sports.flatMap((sport) => (sport.key !== slot.key ? [sport] : sport.perWeek > 1 ? [{ ...sport, perWeek: sport.perWeek - 1 }] : [])),
  }
}

export interface Session extends Slot { date: Day; name: string; done: boolean }

/** The sessions of the week of a day. An activity ticks off its sport: on its own day first, then the earliest open one. */
export function weekSessions(plan: Plan, activities: { date: Day; sport?: string | null; name: string }[], day: Day): Session[] {
  const [monday, sunday] = periodRange('week', day)
  const sessions = plan.slots.map((slot): Session => ({ ...slot, date: addDays(monday, slot.day - 1), name: plan.sports.find((sport) => sport.key === slot.key)!.name, done: false }))
  const week = activities.filter((item) => item.date >= monday && item.date <= sunday)
  const rest = week.filter((item) => {
    const session = sessions.find((entry) => !entry.done && entry.key === sportKey(item) && entry.date === item.date)
    if (session) session.done = true
    return !session
  })
  for (const item of rest.sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const session = sessions.find((entry) => !entry.done && entry.key === sportKey(item))
    if (session) session.done = true
  }
  // Days before the sport was in the plan were not missed.
  return sessions.filter((session) => session.done || session.date >= plan.sports.find((sport) => sport.key === session.key)!.since)
}

/** What to do next: today's session, else one left over from this week, else the next one. */
export function nextSession(plan: Plan, activities: Parameters<typeof weekSessions>[1], today: Day): Session | null {
  const open = weekSessions(plan, activities, today).filter((session) => !session.done)
  return open.find((session) => session.date === today) ?? open.find((session) => session.date < today) ?? open[0]
    ?? weekSessions(plan, activities, addDays(today, 7)).find((session) => !session.done) ?? null
}

/** The routine after the last finished one, so a missed one is not skipped. Empty ones are. */
export function nextRoutine(plan: Plan, last: string | undefined): Routine | undefined {
  const index = plan.routines.findIndex((routine) => routine.id === last)
  return [...plan.routines.slice(index + 1), ...plan.routines.slice(0, index + 1)].find((routine) => routine.items.length > 0)
}

export const weekdayOf = (day: Day) => fromDay(day).getDay() || 7
export const weekdayName = (day: number, style: 'short' | 'long' = 'short') => fromDay(addDays('2024-01-01', day - 1)).toLocaleDateString('de-DE', { weekday: style })

export interface WorkoutSet { kg: number | null; /** Repetitions or seconds. */ count: number | null; done: boolean }
export interface WorkoutItem extends RoutineItem { list: WorkoutSet[]; /** More than last time is suggested. */ raised?: boolean }

/** Sets for an exercise from the last time: the same again, or a bit more once every set reached the upper number. */
export function suggest(item: RoutineItem, last?: WorkoutSet[]): WorkoutItem {
  const done = (last ?? []).filter((set) => set.done && set.count !== null)
  const reached = done.length >= item.sets && done.every((set) => set.count! >= item.max)
  // More weight needs a known one.
  const raised = reached && (item.kind !== 'weight' || done.every((set) => set.kg !== null))
  const list = Array.from({ length: item.sets }, (_, index): WorkoutSet => {
    const before = done[Math.min(index, done.length - 1)]
    if (!before) return { kg: null, count: item.min, done: false }
    if (!raised) return { kg: before.kg, count: before.count, done: false }
    return item.kind === 'weight' ? { kg: before.kg! + item.step, count: item.min, done: false } : { kg: null, count: before.count! + (item.kind === 'time' ? 5 : 1), done: false }
  })
  return { ...item, list, ...(raised && { raised }) }
}

export interface Best { kg: number | null; count: number }
/** The best set: the heaviest, then the one with most repetitions. */
export function bestSet(sets: WorkoutSet[]): Best | null {
  return sets.reduce<Best | null>((best, set) => {
    if (!set.done || set.count === null) return best
    return !best || isBetter(set as Best, best) ? { kg: set.kg, count: set.count } : best
  }, null)
}
export const isBetter = (a: Best, b: Best) => (a.kg ?? 0) > (b.kg ?? 0) || ((a.kg ?? 0) === (b.kg ?? 0) && a.count > b.count)

/** Longer gaps mean the phone was put away, and do not count as training. */
const LONGEST_GAP = 10 * 60_000
export const addActive = (active: number, last: number, now: number) => active + Math.min(LONGEST_GAP, Math.max(0, now - last))
