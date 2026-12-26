import { periodRange, toDay, type Day } from '../core/dates'
import { addActive, bestSet, isBetter, nextRoutine, nextSession, STRENGTH, suggest, weekSessions, type Best, type Plan, type Routine, type RoutineItem, type Session, type WorkoutItem, type WorkoutSet } from '../core/training'
import { db, newId, type Activity, type Workout } from './db'

export const getPlan = () => db.plans.get('current')
export const runningWorkout = () => db.workouts.filter((workout) => workout.end === null).first()

/** Finished workouts, oldest first. */
const finished = async () => (await db.workouts.filter((workout) => workout.end !== null).toArray()).sort((a, b) => a.start - b.start)

export interface TrainingState {
  plan: Plan
  week: Session[]
  next: Session | null
  /** Routine for the next strength session. */
  routine: Routine | undefined
  running: Workout | undefined
}
export async function trainingState(today: Day = toDay()): Promise<TrainingState | null> {
  const plan = await getPlan()
  if (!plan) return null
  const [monday, sunday] = periodRange('week', today)
  const [activities, done, running] = await Promise.all([db.activities.where('date').between(monday, sunday, true, true).toArray(), finished(), runningWorkout()])
  return { plan, week: weekSessions(plan, activities, today), next: nextSession(plan, activities, today), routine: nextRoutine(plan, done.at(-1)?.routine), running }
}

/** Sets of the last finished workout with this exercise. */
async function lastSets(ids: string[]): Promise<Map<string, WorkoutSet[]>> {
  const found = new Map<string, WorkoutSet[]>()
  for (const workout of await finished()) {
    for (const item of workout.items) if (ids.includes(item.id)) found.set(item.id, item.list)
  }
  return found
}
export async function prepare(items: RoutineItem[]): Promise<WorkoutItem[]> {
  const last = await lastSets(items.map((item) => item.id))
  return items.map((item) => suggest(item, last.get(item.id)))
}

/** Starts a routine. A running workout goes on instead. */
export async function startWorkout(routine: Routine): Promise<Workout> {
  const items = await prepare(routine.items)
  return db.transaction('rw', db.workouts, async () => {
    const running = await runningWorkout()
    if (running) return running
    const now = Date.now()
    const workout: Workout = { id: newId(), date: toDay(now), routine: routine.id, name: routine.name, start: now, end: null, items, at: 0, active: 0, last: now, restUntil: null }
    await db.workouts.add(workout)
    return workout
  })
}

/** Counts the time since the last ticked set. */
export function tickTime(workout: Workout, now = Date.now()): void {
  workout.active = addActive(workout.active, workout.last, now)
  workout.last = now
}

/** Exercises and sets that were really done. */
export const doneItems = (workout: Workout): WorkoutItem[] =>
  workout.items.map((item) => ({ ...item, list: item.list.filter((set) => set.done) })).filter((item) => item.list.length > 0)

/** Ends the workout and writes its one activity, together or not at all. */
export async function finishWorkout(workout: Workout, activity: Activity): Promise<void> {
  await db.transaction('rw', db.workouts, db.activities, async () => {
    await db.workouts.put({ ...workout, items: doneItems(workout), end: workout.end ?? Date.now(), restUntil: null })
    await db.activities.put({ ...activity, id: workout.id, workout: workout.id, sport: STRENGTH })
  })
}

/** Deletes an activity and the workout it came from. */
export async function deleteActivity(activity: Activity): Promise<void> {
  await db.transaction('rw', db.workouts, db.activities, async () => {
    await db.activities.delete(activity.id)
    if (activity.workout) await db.workouts.delete(activity.workout)
  })
}

export interface Progress { id: string; name: string; kind: RoutineItem['kind']; points: { date: Day; best: Best }[] }
/** Best set per workout for every exercise, latest exercise first. */
export async function progress(): Promise<Progress[]> {
  const found = new Map<string, Progress>()
  for (const workout of await finished()) {
    for (const item of workout.items) {
      const best = bestSet(item.list)
      if (!best) continue
      const entry = found.get(item.id) ?? { id: item.id, name: item.name, kind: item.kind, points: [] }
      entry.points.push({ date: workout.date, best })
      // Back to the end, so the latest is last.
      found.delete(item.id)
      found.set(item.id, entry)
    }
  }
  return [...found.values()].reverse()
}

/** Exercises that went better than ever before. The first time is no record. */
export async function records(workout: Workout): Promise<{ name: string; kind: RoutineItem['kind']; best: Best }[]> {
  const before = (await finished()).filter((item) => item.id !== workout.id && item.start < workout.start)
  return doneItems(workout).flatMap((item) => {
    const best = bestSet(item.list)
    const old = bestSet(before.flatMap((other) => other.items.filter((entry) => entry.id === item.id).flatMap((entry) => entry.list)))
    return best && old && isBetter(best, old) ? [{ name: item.name, kind: item.kind, best }] : []
  })
}
