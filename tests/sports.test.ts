import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { findSport, isMoving, LEVEL_NAMES, namedEffort, sportEnergy, SPORTS, type SportInput } from '../src/core/sports'
import { ownRate, recentSports, weightOn } from '../src/data/activities'
import { createBackup, parseBackup } from '../src/data/backup'
import { db } from '../src/data/db'
import { SPORT_LINES } from '../src/ui/sportIcons'

const energy = (id: string, input: Partial<SportInput>) =>
  sportEnergy(SPORTS.find((sport) => sport.id === id)!, { kg: 80, minutes: null, km: null, climb: null, level: 0, ...input })

describe('sportEnergy', () => {
  it('uses the MET value of the speed without resting energy', () => {
    // 9.9 km/h is 9.3 MET.
    expect(energy('run', { km: 9.9, minutes: 60 }).kcal).toBeCloseTo(8.3 * 80)
    // Halfway between 9.9 km/h (9.3) and 10.8 km/h (10.5).
    expect(energy('run', { km: 10.35, minutes: 60 }).kcal).toBeCloseTo(8.9 * 80)
  })
  it('works with distance or duration alone at the usual speed', () => {
    const both = energy('run', { km: 9, minutes: 60 })
    expect(energy('run', { km: 9 })).toEqual({ ...both, assumed: true })
    expect(energy('run', { minutes: 60 })).toEqual({ ...both, assumed: true })
  })
  it('adds climbing where it is asked for', () => {
    const extra = (id: string) => energy(id, { km: 10, minutes: 120, climb: 500 }).kcal! - energy(id, { km: 10, minutes: 120 }).kcal!
    expect([extra('run'), extra('hike'), extra('bike'), extra('crosscountry')].map(Math.round)).toEqual([180, 360, 360, 0])
  })
  it('asks back instead of believing a typing error', () => {
    expect(energy('run', { km: 100, minutes: 60 })).toMatchObject({ kcal: null, tooFast: true })
  })
  it('knows nothing without weight or without an amount', () => {
    expect(energy('run', { km: 5, kg: null }).kcal).toBeNull()
    expect(energy('run', {}).kcal).toBeNull()
    expect(energy('yoga', {}).kcal).toBeNull()
  })
  it('counts rests while swimming, but not while walking', () => {
    expect(energy('swim', { km: 0.5, minutes: 60 }).kcal).toBeCloseTo(4.8 * 80)
    expect(energy('walk', { km: 1.75, minutes: 60 }).kcal).toBeCloseTo(0.9 * 80)
  })
  it('uses the effort for sports without distance', () => {
    expect([0, 1, 2].map((level) => energy('strength', { minutes: 60, level }).kcal)).toEqual([200, 320, 400])
  })
  it('rises with speed in every sport', () => {
    for (const { id, energy: kind } of SPORTS) {
      if (!isMoving(kind)) { expect([...kind.levels].sort((a, b) => a - b), id).toEqual(kind.levels); continue }
      const values = Array.from({ length: 60 }, (_, index) => energy(id, { minutes: 60, km: (kind.fastest * (index + 1)) / 60 }).kcal!)
      values.forEach((value, index) => { if (index > 0) expect(value, `${id} ${index}`).toBeGreaterThanOrEqual(values[index - 1]! - 1e-9) })
    }
  })
})

it('has a picture and effort names for every sport', () => {
  for (const { id, energy: kind } of SPORTS) {
    expect(SPORT_LINES[id], id).toBeTruthy()
    if (!isMoving(kind) && kind.levels.length > 1) expect(LEVEL_NAMES[kind.levels.length]).toHaveLength(kind.levels.length)
  }
  expect(new Set(SPORTS.map((sport) => sport.id)).size).toBe(SPORTS.length)
})

describe('namedEffort', () => {
  const same = (name: string, id: string) => expect(namedEffort(name), name).toEqual(namedEffort(SPORTS.find((sport) => sport.id === id)!.name))
  it('recognises the sports of the list by other names', () => {
    for (const [name, id] of Object.entries({ 'Rad fahren': 'bike', Radeln: 'bike', Fahrradtour: 'bike', Rennrad: 'bike', Joggen: 'run', 'Lauf im Park': 'run', Spazieren: 'walk', 'Nordic Walking': 'walk',
      Eislaufen: 'skating', Skilanglauf: 'crosscountry', Skitour: 'ski', Bouldern: 'climbing', Tischtennis: 'tabletennis', Padel: 'tennis', Beachvolleyball: 'volleyball', Fitnessstudio: 'strength' })) same(name, id)
  })
  it('knows more than the list', () => {
    expect(namedEffort('Skateboarden').levels).toEqual([5, 6])
    expect(namedEffort('E-Bike').levels).toEqual([4, 6, 6.8])
    expect(namedEffort('Minigolf').levels).toEqual([3.5])
  })
  it('finds every sport of the list by its own name', () => {
    for (const { name, energy: kind } of SPORTS) {
      const { levels, known } = namedEffort(name)
      expect(known, name).toBe(true)
      if (isMoving(kind)) expect([...levels].sort((a, b) => a - b), name).toEqual(levels)
      else expect(levels, name).toEqual(kind.levels)
    }
  })
  it('falls back to the effort alone', () => {
    for (const name of ['', 'Quidditch', 'Motorradfahren', 'Motorbike', 'Training']) expect(namedEffort(name), name).toEqual({ levels: [3, 5, 8], known: false })
  })
  it('takes the usual speed as middle effort', () => {
    expect(namedEffort('Radfahren').levels[1]! - 1).toBeCloseTo(energy('bike', { minutes: 60 }).kcal! / 80)
  })
})

describe('own sports', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    await db.activities.bulkAdd([
      { id: 'old', date: '2026-12-01', name: 'laufen', minutes: 30, kcal: 300 },
      { id: 'a', date: '2026-12-02', name: 'Skateboarden', minutes: 60, kcal: 300, manual: true },
      { id: 'b', date: '2026-12-03', name: 'skateboarden ', minutes: 10, kcal: 51, manual: false },
      { id: 'c', date: '2026-12-04', name: 'Laufen', sport: 'run', km: 5, climb: null, minutes: null, kcal: 350, kg: 80, manual: false },
    ])
  })
  it('remembers the energy the person typed', async () => {
    expect(await ownRate(' Skateboarden')).toBe(5)
    expect(await ownRate('Rudern')).toBeNull()
    expect(await ownRate('')).toBeNull()
  })
  it('lists each sport once, old entries included', async () => {
    expect((await recentSports(7)).map((item) => item.id)).toEqual(['c', 'b'])
    expect(findSport({ name: 'laufen' })!.id).toBe('run')
  })
  it('keeps everything in the backup', async () => {
    const before = await createBackup()
    expect(parseBackup(JSON.stringify(before)).data).toEqual(before.data)
  })
  it('takes the weight nearest to the day', async () => {
    expect(await weightOn('2026-12-05')).toBeNull()
    await db.weights.bulkAdd([{ date: '2026-12-03', kg: 80 }, { date: '2026-12-10', kg: 78 }])
    expect(await Promise.all(['2026-12-01', '2026-12-09', '2026-12-10'].map(weightOn))).toEqual([80, 80, 78])
  })
})
