import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { addDays, toDay } from '../src/core/dates'
import { inviteCode, openChannel, readInvite, seal, unseal } from '../src/core/sealed'
import { buildSnapshot, parseShared, rank, SHAREABLE, USUALLY_SHARED, weekOf, type Snapshot } from '../src/core/share'
import { NO_GOALS } from '../src/core/goals'
import { emptyNutrients } from '../src/core/nutrition'
import { createBackup } from '../src/data/backup'
import { loadDays } from '../src/data/days'
import { db, setSetting } from '../src/data/db'
import { addFriend, ownSnapshot, removeFriend, setShared, syncFriend, type Friend, type Mailbox } from '../src/data/friends'

const today = toDay()
const eat = (date: string, kcal: number | null, id = date) => db.entries.add({ id, date, meal: 'lunch', key: 'own:x', name: 'Geheimer Kuchen', unit: 'portion', amount: 1, per: { ...emptyNutrients(), kcal, protein: 20 }, createdAt: 1 })

beforeEach(async () => { await Promise.all(db.tables.map((table) => table.clear())) })

function memory() {
  const boxes = new Map<string, { token: string; content: string }>()
  let writes = 0
  const box: Mailbox = {
    async get(address) { return boxes.get(address)?.content ?? null },
    async put(address, token, content) {
      const old = boxes.get(address)
      if (old && old.token !== token) throw new Error('forbidden')
      writes++
      boxes.set(address, { token, content })
    },
  }
  return { box, boxes, writes: () => writes }
}
/** What the other phone does, without its own database. */
async function other(friend: Friend, box: Mailbox) {
  const channel = await openChannel(friend.secret, friend.side === 'a' ? 'b' : 'a')
  return {
    send: async (content: unknown) => box.put(channel.mine.address, channel.mine.token, await seal(channel.key, channel.mine.address, content)),
    receive: async () => parseShared(await unseal(channel.key, channel.theirs.address, (await box.get(channel.theirs.address))!)),
  }
}
const mia: Snapshot = { v: 1, name: 'Mia', at: 1000, today, shared: ['kcal'], streak: 3, days: [{ day: today, values: { kcal: 1900 }, goal: 2000 }] }

describe('snapshot', () => {
  it('holds only what is shared, and never names of foods', async () => {
    await eat(today, 1900)
    await db.weights.add({ date: today, kg: 81.24 })
    await setSetting('goals', { ...NO_GOALS, kcal: 2000 })
    const usual = await ownSnapshot(USUALLY_SHARED, 'Jo')
    expect(usual.days).toEqual([{ day: today, values: { kcal: 1900, protein: 20 }, goal: 2000 }])
    expect(JSON.stringify(usual)).not.toMatch(/Kuchen|weight|81/)
    expect((await ownSnapshot(['weight'], 'Jo'))).toMatchObject({ shared: ['weight'], days: [{ day: today, values: { weight: 81.2 } }] })
    expect((await ownSnapshot(['weight'], 'Jo')).streak).toBeUndefined()
    expect((await ownSnapshot([], 'Jo')).days).toEqual([])
  })

  it('does not give away sports through the raised goal', async () => {
    await eat(today, 1900)
    await db.activities.add({ id: 'x', date: today, name: 'Laufen', minutes: 30, kcal: 300 })
    const source = { days: await loadDays(today, today), goals: { ...NO_GOALS, kcal: 2000, addActivity: true }, fasts: [], recorded: new Set([today]), today, dayOf: toDay }
    expect(buildSnapshot('Jo', ['kcal', 'activity'], source, 1).days[0]!.goal).toBe(2300)
    expect(buildSnapshot('Jo', ['kcal'], source, 1).days[0]!.goal).toBe(2000)
  })

  it('marks lower bounds and survives the way to the friend', async () => {
    await eat(today, null)
    const own = await ownSnapshot(SHAREABLE, 'Jo')
    expect(own.days[0]!.partial).toEqual(['kcal'])
    expect(parseShared(JSON.parse(JSON.stringify(own)))).toEqual(own)
  })

  it('refuses damaged states and ignores what it does not know', () => {
    expect(parseShared(mia)).toEqual(mia)
    for (const bad of [null, 1, {}, { ...mia, v: 2 }, { ...mia, days: [{ day: today, values: { kcal: -1 } }] }, { ...mia, days: [{ day: today, values: { kcal: '1' } }] },
      { ...mia, days: [{ day: '2020-01-01', values: {} }] }, { ...mia, days: [mia.days[0], mia.days[0]] }, { ...mia, today: 'x' }]) expect(parseShared(bad)).toBeNull()
    expect(parseShared({ ...mia, shared: ['kcal', 'mood'], days: [{ day: today, values: { kcal: 1, mood: 'x' } }] })).toMatchObject({ shared: ['kcal'], days: [{ values: { kcal: 1 } }] })
    // A value that is not announced as shared is dropped.
    expect(parseShared({ ...mia, days: [{ day: today, values: { kcal: 1, weight: 80 } }] })).toMatchObject({ days: [{ values: { kcal: 1 } }] })
  })

  it('judges the week and ranks by days in the goal, not by eating less', () => {
    const at = (back: number, kcal: number) => ({ day: addDays(today, -back), values: { kcal }, goal: 2000 })
    const good: Snapshot = { ...mia, name: 'A', days: [at(3, 1950), at(2, 2000), at(0, 500)] }
    const starving: Snapshot = { ...mia, name: 'B', streak: 99, days: [at(3, 300), at(2, 400), at(1, 1900)] }
    expect(weekOf(good)).toEqual({ met: 2, of: 2, marks: ['none', 'none', 'none', 'met', 'met', 'none', 'none'] })
    expect(weekOf(starving)).toMatchObject({ met: 1, of: 3 })
    expect(rank([{ snapshot: starving }, { snapshot: good }]).map((item) => item.snapshot.name)).toEqual(['A', 'B'])
  })
})

describe('sealed boxes', () => {
  it('reads an invite also inside a message', async () => {
    const { secret } = await addFriend(['kcal'])
    expect(readInvite(`Hier: ${inviteCode(secret)}\nBis bald`)).toBe(secret)
    expect(readInvite(inviteCode(secret).slice(0, -1))).toBeNull()
    expect(readInvite(`${inviteCode(secret)}x`)).toBeNull()
  })

  it('opens only with the same secret and at the same address', async () => {
    const one = await openChannel((await addFriend([])).secret, 'a')
    const two = await openChannel((await addFriend([])).secret, 'a')
    const text = await seal(one.key, one.mine.address, mia)
    expect(await unseal(one.key, one.mine.address, text)).toEqual(mia)
    expect(await unseal(two.key, one.mine.address, text)).toBeNull()
    expect(await unseal(one.key, one.theirs.address, text)).toBeNull()
    expect(await unseal(one.key, one.mine.address, 'kaputt!')).toBeNull()
  })
})

describe('connection', () => {
  it('exchanges states, sends changes only, and hides what is switched off', async () => {
    const { box, boxes, writes } = memory()
    await eat(today, 1900)
    const friend = await addFriend(['kcal', 'protein'])
    const phone = await other(friend, box)
    expect(await syncFriend(friend, box)).toBe(false)
    expect(await phone.receive()).toMatchObject({ days: [{ values: { kcal: 1900, protein: 20 } }] })
    expect([...boxes.values()].map((item) => item.content).join()).not.toContain('kcal')

    await phone.send(mia)
    expect(await syncFriend((await db.friends.get(friend.id))!, box)).toBe(true)
    expect((await db.friends.get(friend.id))!.snapshot).toEqual(mia)
    expect(writes()).toBe(2)

    // An older state, for example replayed by the server, changes nothing.
    await phone.send({ ...mia, at: 999, name: 'Alt' })
    await setShared(friend.id, ['protein'])
    expect(await syncFriend((await db.friends.get(friend.id))!, box)).toBe(false)
    expect((await db.friends.get(friend.id))!.snapshot!.name).toBe('Mia')
    expect(await phone.receive()).toMatchObject({ shared: ['protein'], days: [{ values: { protein: 20 } }] })
  })

  it('takes everything back when disconnecting, and keeps the connection if that fails', async () => {
    const { box } = memory()
    const friend = await addFriend(['kcal'])
    await expect(removeFriend(friend, { ...box, put: async () => { throw new Error('offline') } })).rejects.toThrow()
    expect(await db.friends.count()).toBe(1)
    await removeFriend(friend, box)
    expect(await (await other(friend, box)).receive()).toMatchObject({ ended: true })
    expect(await db.friends.count()).toBe(0)
  })

  it('deletes the values of a friend who disconnected', async () => {
    const { box } = memory()
    const friend = await addFriend(['kcal'])
    const phone = await other(friend, box)
    await phone.send({ v: 1, at: 5, ended: true })
    expect(await syncFriend(friend, box)).toBe(true)
    expect(await db.friends.count()).toBe(0)
  })

  it('joins an invite once and keeps secrets out of the backup', async () => {
    const secret = 'AAAAAAAAAAAAAAAAAAAAAA'
    const first = await addFriend(['kcal'], secret)
    expect((await addFriend(['kcal'], secret)).id).toBe(first.id)
    expect(JSON.stringify(await createBackup())).not.toContain(secret)
  })
})
