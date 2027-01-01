import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { addDays } from '../src/core/dates'
import { ALL_EQUIPMENT, addActive, bestSet, buildPlan, canDo, distribute, EXERCISES, GROUPS, moveSlot, removeSlot, newItem, nextRoutine, nextSession, suggest, weekSessions, type Equipment, type Plan, type PlanInput, type WorkoutSet } from '../src/core/training'
import { createBackup, parseBackup, restoreBackup } from '../src/data/backup'
import { db } from '../src/data/db'
import { loadDays } from '../src/data/days'
import { deleteActivity, finishWorkout, prepare, progress, records, runningWorkout, startWorkout, trainingState } from '../src/data/training'

const MONDAY = '2026-12-21'
const sport = (key: string, perWeek: number, since = '2026-01-01') => ({ key, name: key, perWeek, since })
const input = (rest: Partial<PlanInput> = {}): PlanInput => ({ sports: [sport('strength', 2), sport('run', 1)], equipment: ['dumbbells'], goal: 'muscle', days: [1, 3, 5], ...rest })
const sets = (count: number, reps: number, kg: number | null = 20): WorkoutSet[] => Array.from({ length: count }, () => ({ kg, count: reps, done: true }))

beforeAll(async () => {
  // The database as version 0.8 left it on the phones.
  const old = new Dexie('krume')
  old.version(3).stores({
    products: 'code, savedAt', log: '++id', prefs: 'key, favorite, lastUsed', entries: 'id, date, key', recipes: 'id, updatedAt', water: 'id, date',
    weights: 'date', activities: 'id, date', steps: 'date', fasts: 'id, start', settings: 'key',
  })
  await old.table('activities').add({ id: 'old', date: MONDAY, name: 'Laufen', minutes: 30, kcal: 300, sport: 'run' })
  await old.table('settings').add({ key: 'goals', value: { kcal: 2000 } })
  old.close()
})

it('upgrades version 3 of the database without changing it', async () => {
  expect(await db.activities.toArray()).toEqual([{ id: 'old', date: MONDAY, name: 'Laufen', minutes: 30, kcal: 300, sport: 'run' }])
  expect(await db.settings.count()).toBe(1)
  expect(await db.plans.count()).toBe(0)
  expect(db.verno).toBe(5)
})

describe('building a plan', () => {
  it('has unique exercises', () => {
    expect(new Set(EXERCISES.map((item) => item.id)).size).toBe(EXERCISES.length)
    expect(new Set(EXERCISES.map((item) => item.name)).size).toBe(EXERCISES.length)
  })

  it('only uses exercises for the equipment, for every combination', () => {
    for (let mask = 0; mask < 2 ** ALL_EQUIPMENT.length; mask++) {
      const equipment = ALL_EQUIPMENT.filter((_, index) => mask & (1 << index))
      for (const perWeek of [1, 4]) {
        const plan = buildPlan(input({ equipment, sports: [sport('strength', perWeek)], days: [1, 2, 4, 5] }))
        for (const routine of plan.routines) {
          expect(routine.items.length).toBeGreaterThanOrEqual(4)
          expect(new Set(routine.items.map((item) => item.id)).size).toBe(routine.items.length)
          for (const item of routine.items) expect(canDo(EXERCISES.find((entry) => entry.id === item.id)!, equipment)).toBe(true)
        }
      }
    }
  })

  it('trains every large muscle group in each whole-body routine, also without equipment', () => {
    for (const equipment of [[], ['dumbbells'], [...ALL_EQUIPMENT]] as Equipment[][]) {
      for (const routine of buildPlan(input({ equipment })).routines) {
        const groups = new Set(routine.items.map((item) => item.group))
        for (const group of Object.keys(GROUPS).filter((name) => name !== 'arms')) expect(groups).toContain(group)
      }
    }
  })

  it('splits from four strength days on', () => {
    const ids = (perWeek: number) => buildPlan(input({ sports: [sport('strength', perWeek)], days: [1, 2, 4, 5] })).routines.map((routine) => routine.id)
    expect(ids(3)).toEqual(['full-a', 'full-b'])
    expect(ids(4)).toEqual(['upper-a', 'lower-a', 'upper-b', 'lower-b'])
  })

  it('spreads the sports over the free days', () => {
    expect(distribute([sport('run', 1), sport('strength', 2)], [1, 2, 4])).toEqual([{ day: 1, key: 'strength' }, { day: 2, key: 'run' }, { day: 4, key: 'strength' }])
    expect(distribute([sport('strength', 3)], [1, 2, 3, 4, 5, 6, 7]).map((slot) => slot.day)).toEqual([1, 3, 5])
    // Never twice the same sport on one day, and nothing outside the free days.
    for (const perWeek of [1, 2, 3, 4, 5, 6, 7]) {
      const slots = distribute([sport('strength', perWeek), sport('run', 2), sport('own:x', 1)], [1, 2, 3, 4, 5, 6, 7].slice(0, Math.max(2, perWeek)))
      expect(slots).toHaveLength(perWeek + 3)
      expect(new Set(slots.map((slot) => `${slot.day}${slot.key}`)).size).toBe(slots.length)
    }
  })
})

describe('changing a plan', () => {
  const edited = (): Plan => {
    const plan = buildPlan(input())
    const [first] = plan.routines
    first!.items[0] = { ...first!.items[0]!, sets: 5, edited: true }
    const lunge = EXERCISES.find((item) => item.id === 'push-up')!
    first!.items[1] = { ...newItem('push', lunge, 'muscle'), swapped: true }
    first!.items = first!.items.filter((item) => item.slot !== 'core')
    first!.removed = ['core']
    first!.items.push({ ...newItem('added-1', { id: 'own-1', name: 'Farmers Walk', group: 'core', kind: 'time' }, 'muscle'), swapped: true })
    return moveSlot(plan, plan.slots.find((slot) => slot.key === 'strength')!, 6)
  }

  it('keeps what was changed by hand when a sport is added', () => {
    const before = edited()
    const after = buildPlan({ ...before, sports: [...before.sports, sport('football', 1, '2026-12-26')] }, before)
    expect(after.routines).toEqual(before.routines)
    expect(after.slots.filter((slot) => slot.key !== 'football')).toEqual(before.slots)
    expect(after.slots.filter((slot) => slot.key === 'football')).toHaveLength(1)
  })

  it('uses new equipment but keeps chosen exercises, sets and additions', () => {
    const before = edited()
    const after = buildPlan({ ...before, equipment: ['dumbbells', 'barbell', 'rack', 'bench'] }, before)
    const [first] = after.routines
    expect(first!.items[0]).toMatchObject({ id: 'squat', sets: 5, edited: true })
    expect(first!.items.map((item) => item.id)).toEqual(expect.arrayContaining(['push-up', 'own-1', 'barbell-row']))
    expect(first!.items.some((item) => item.slot === 'core')).toBe(false)
  })

  it('replaces a chosen exercise when its equipment is gone', () => {
    const before = buildPlan(input({ equipment: ['dumbbells', 'barbell'] }))
    before.routines[0]!.items[2] = { ...newItem('row', EXERCISES.find((item) => item.id === 'barbell-row')!, 'muscle'), swapped: true }
    const after = buildPlan({ ...before, equipment: ['dumbbells'] }, before)
    expect(after.routines[0]!.items.find((item) => item.slot === 'row')!.id).toBe('dumbbell-row')
  })

  it('takes changes along from whole body to split and keeps routines while strength is off', () => {
    const before = edited()
    const split = buildPlan({ ...before, sports: [sport('strength', 4)], days: [1, 2, 4, 5] }, before)
    expect(split.routines.find((routine) => routine.id === 'lower-a')!.items[0]).toMatchObject({ slot: 'squat', sets: 5 })
    expect(split.routines.flatMap((routine) => routine.items).filter((item) => item.id === 'own-1')).toHaveLength(1)
    const off = buildPlan({ ...before, sports: [sport('run', 1)] }, before)
    expect(off.routines).toEqual(before.routines)
    expect(off.slots.map((slot) => slot.key)).toEqual(['run'])
  })

  it('deletes one session and keeps the rest', () => {
    const before = edited()
    const strength = before.slots.filter((slot) => slot.key === 'strength')
    const one = removeSlot(before, strength[0]!)
    expect(one.slots).toEqual(before.slots.filter((slot) => slot !== strength[0]))
    expect(one.sports.find((item) => item.key === 'strength')!.perWeek).toBe(1)
    // The deleted session does not come back when the plan is built again.
    expect(buildPlan(one, one).slots).toEqual(one.slots)
    const none = removeSlot(one, strength[1]!)
    expect(none.sports.map((item) => item.key)).toEqual(['run'])
    expect(none.routines).toEqual(before.routines)
    const empty = removeSlot(none, none.slots[0]!)
    expect([empty.slots, empty.sports, weekSessions(empty, [], MONDAY), nextSession(empty, [], MONDAY)]).toEqual([[], [], [], null])
  })

  it('changes sets with the goal unless they were set by hand', () => {
    const before = edited()
    const after = buildPlan({ ...before, goal: 'strength' }, before)
    expect(after.routines[0]!.items[0]).toMatchObject({ sets: 5, min: 8, max: 12 })
    expect(after.routines[1]!.items[0]).toMatchObject({ sets: 3, min: 5, max: 8 })
  })
})

describe('the week', () => {
  const plan: Plan = { ...buildPlan(input()), slots: [{ day: 1, key: 'strength' }, { day: 3, key: 'run' }, { day: 5, key: 'strength' }] }
  const activity = (offset: number, id: string, name = id) => ({ date: addDays(MONDAY, offset), sport: id, name })
  const state = (activities: ReturnType<typeof activity>[], day = 4) => weekSessions(plan, activities, addDays(MONDAY, day)).map((item) => item.done)

  it('ticks off a sport on its own day first, then the earliest open one', () => {
    expect(state([])).toEqual([false, false, false])
    expect(state([activity(4, 'strength')])).toEqual([false, false, true])
    expect(state([activity(1, 'strength')])).toEqual([true, false, false])
    expect(state([activity(5, 'run'), activity(6, 'run')])).toEqual([false, true, false])
    // Another sport, or another week, changes nothing.
    expect(state([activity(2, 'football'), activity(-1, 'run'), activity(7, 'run')])).toEqual([false, false, false])
  })
  it('recognises activities from before there were sport ids', () => {
    expect(weekSessions(plan, [{ date: addDays(MONDAY, 2), name: 'laufen' }], MONDAY)[1]!.done).toBe(true)
  })
  it('offers today, then what was missed, then the next one', () => {
    const next = (activities: ReturnType<typeof activity>[], day: number) => { const item = nextSession(plan, activities, addDays(MONDAY, day)); return item && [item.key, item.date] }
    expect(next([], 2)).toEqual(['run', '2026-12-23'])
    expect(next([], 3)).toEqual(['strength', MONDAY])
    expect(next([activity(0, 'strength'), activity(2, 'run')], 3)).toEqual(['strength', '2026-12-25'])
    expect(next([activity(0, 'strength'), activity(2, 'run'), activity(4, 'strength')], 5)).toEqual(['strength', '2026-12-28'])
  })
  it('does not call days before the start missed', () => {
    const late: Plan = { ...plan, sports: [sport('strength', 2, '2026-12-24'), sport('run', 1, '2026-12-24')] }
    expect(weekSessions(late, [], '2026-12-24').map((item) => item.date)).toEqual(['2026-12-25'])
  })
  it('goes on after the last finished routine', () => {
    expect([undefined, 'full-a', 'full-b', 'gone'].map((last) => nextRoutine(plan, last)!.id)).toEqual(['full-a', 'full-b', 'full-a', 'full-a'])
    const empty = { ...plan, routines: plan.routines.map((routine, index) => (index === 1 ? { ...routine, items: [] } : routine)) }
    expect(nextRoutine(empty, 'full-a')!.id).toBe('full-a')
    expect(nextRoutine({ ...plan, routines: [] }, undefined)).toBeUndefined()
  })
})

describe('progression', () => {
  const item = { ...newItem('squat', { id: 'x', name: 'X', group: 'legs', kind: 'weight' }, 'muscle') }
  const list = (last?: WorkoutSet[], other = item) => suggest(other, last).list.map((set) => [set.kg, set.count])
  it('starts empty, repeats, then raises', () => {
    expect(list()).toEqual([[null, 8], [null, 8], [null, 8]])
    expect(list([...sets(2, 12), ...sets(1, 10)])).toEqual([[20, 12], [20, 12], [20, 10]])
    expect(list(sets(3, 12))).toEqual([[22.5, 8], [22.5, 8], [22.5, 8]])
    expect(suggest(item, sets(3, 12)).raised).toBe(true)
  })
  it('does not raise after too few sets or without a weight', () => {
    expect(list(sets(2, 12))).toEqual([[20, 12], [20, 12], [20, 12]])
    expect(suggest(item, sets(3, 12, null)).raised).toBeUndefined()
  })
  it('adds repetitions or seconds without weight', () => {
    expect(list(sets(3, 15, null), { ...item, kind: 'reps', max: 15 })).toEqual([[null, 16], [null, 16], [null, 16]])
    expect(list(sets(3, 45, null), { ...item, kind: 'time', max: 45 })[0]).toEqual([null, 50])
  })
  it('finds the best set', () => {
    expect(bestSet([...sets(1, 12, 20), ...sets(1, 5, 30), ...sets(1, 8, 30), { kg: 50, count: 5, done: false }])).toEqual({ kg: 30, count: 8 })
  })
  it('does not count long gaps as training', () => {
    expect(addActive(1000, 0, 60_000)).toBe(61_000)
    expect(addActive(0, 0, 9 * 3_600_000)).toBe(600_000)
  })
})

describe('workouts', () => {
  const activity = (date: string) => ({ id: 'ignored', date, name: 'Krafttraining', minutes: 50, kcal: 260, level: 1, kg: 80, manual: false })
  async function train(reps: number, kg: number) {
    const { routine } = (await trainingState())!
    const workout = await startWorkout(routine!)
    for (const set of workout.items[0]!.list) Object.assign(set, { kg, count: reps, done: true })
    return workout
  }
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    await db.plans.put(buildPlan(input()))
  })

  it('runs one at a time and goes on with it', async () => {
    const plan = (await trainingState())!.plan
    const first = await startWorkout(plan.routines[0]!)
    expect((await startWorkout(plan.routines[1]!)).id).toBe(first.id)
    expect((await runningWorkout())!.id).toBe(first.id)
  })

  it('writes exactly one activity, also when saved twice, and deletes both together', async () => {
    const workout = await train(10, 20)
    await finishWorkout(workout, activity(workout.date))
    await finishWorkout(workout, activity(workout.date))
    expect((await loadDays(workout.date, workout.date)).get(workout.date)).toMatchObject({ activityKcal: 260 })
    expect(await db.activities.count()).toBe(1)
    const saved = (await db.workouts.get(workout.id))!
    expect(saved.items).toHaveLength(1)
    expect((await trainingState())!.routine!.id).toBe('full-b')
    await deleteActivity((await db.activities.toArray())[0]!)
    expect([await db.activities.count(), await db.workouts.count()]).toEqual([0, 0])
    expect((await trainingState())!.routine!.id).toBe('full-a')
  })

  it('suggests from the last time, shows records and progress', async () => {
    const first = await train(12, 20)
    expect(await records(first)).toEqual([])
    await finishWorkout(first, activity(first.date))
    const squat = first.items[0]!
    expect((await prepare([squat]))[0]!.list[0]).toEqual({ kg: 22.5, count: 8, done: false })
    const second = await startWorkout({ id: 'full-a', name: 'A', items: [squat], removed: [] })
    second.start = first.start + 1000
    second.items[0]!.list[0]!.done = true
    expect(await records(second)).toEqual([{ name: squat.name, kind: 'weight', best: { kg: 22.5, count: 8 } }])
    await finishWorkout(second, activity(second.date))
    expect((await progress())[0]!.points.map((point) => point.best.kg)).toEqual([20, 22.5])
  })

  it('goes through a backup and reads old files', async () => {
    const workout = await train(10, 20)
    await finishWorkout(workout, activity(workout.date))
    await startWorkout((await trainingState())!.routine!)
    await db.exercises.add({ id: 'own-1', name: 'Farmers Walk', group: 'core', kind: 'time' })
    const before = await createBackup()
    const file = JSON.stringify(before)
    await Promise.all(db.tables.map((table) => table.clear()))
    await restoreBackup(parseBackup(file), 'replace')
    expect((await createBackup()).data).toEqual(before.data)

    // Merging does not bring back a workout that has ended here since.
    const running = (await runningWorkout())!
    await db.workouts.update(running.id, { end: 5 })
    await restoreBackup(parseBackup(file), 'merge')
    expect(await runningWorkout()).toBeUndefined()

    const old = JSON.parse(file)
    old.format = 1
    for (const name of ['plans', 'exercises', 'workouts']) delete old.data[name]
    expect(parseBackup(JSON.stringify(old)).data.plans).toEqual([])
    const broken = JSON.parse(file)
    broken.data.plans[0].slots[0].key = 'gone'
    expect(() => parseBackup(JSON.stringify(broken))).toThrow('plans')
  })
})
