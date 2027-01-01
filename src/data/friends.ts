import { addDays, toDay, type Day } from '../core/dates'
import { openChannel, newSecret, seal, unseal, type Side } from '../core/sealed'
import { buildSnapshot, cleanName, parseShared, SHARED_DAYS, type Shared, type Snapshot } from '../core/share'
import { db, getSetting, newId, setSetting } from './db'
import { getGoals, loadDays } from './days'

export interface Friend {
  id: string
  /** The invite. Kept out of the backup, like every other secret. */
  secret: string
  side: Side
  /** What this friend may see. */
  shared: Shared[]
  /** Latest state received. null: the friend has not answered yet. */
  snapshot: Snapshot | null
  /** Last state sent, without its time, to skip sending the same again. */
  sent?: string
  addedAt: number
}

/** Where the sealed boxes are kept. Writing needs the token of the box; whoever writes first sets it. */
export interface Mailbox {
  /** null: nothing there. Throws if unreachable. */
  get(address: string): Promise<string | null>
  put(address: string, token: string, content: string): Promise<void>
}

/** null: there is no place for shared values yet, so nothing leaves the device and the app offers no invites. */
export const mailbox: Mailbox | null = null

export const getName = () => getSetting('shareName', '')
export const setName = (name: string) => setSetting('shareName', cleanName(name))

export async function ownSnapshot(shared: readonly Shared[], name?: string): Promise<Snapshot> {
  const today = toDay()
  const [days, goals, fasts, recorded, saved] = await Promise.all([
    loadDays(addDays(today, 1 - SHARED_DAYS), today), getGoals(), db.fasts.toArray(), db.entries.orderBy('date').uniqueKeys(), getName(),
  ])
  return buildSnapshot(name ?? saved, shared, { days, goals, fasts, recorded: new Set(recorded as Day[]), today, dayOf: toDay }, Date.now())
}

/** With the secret of an invite this joins it, without one it makes a new invite. */
export async function addFriend(shared: Shared[], secret?: string): Promise<Friend> {
  const known = secret && (await db.friends.toArray()).find((friend) => friend.secret === secret)
  if (known) return known
  const friend: Friend = { id: newId(), secret: secret ?? newSecret(), side: secret ? 'b' : 'a', shared, snapshot: null, addedAt: Date.now() }
  await db.friends.add(friend)
  return friend
}

export const setShared = (id: string, shared: Shared[]) => db.friends.update(id, { shared })

/** Fetches the friend's state and sends the own one. Returns whether something new arrived. */
export async function syncFriend(friend: Friend, box: Mailbox): Promise<boolean> {
  const channel = await openChannel(friend.secret, friend.side)
  const content = await box.get(channel.theirs.address)
  const received = content === null ? null : parseShared(await unseal(channel.key, channel.theirs.address, content))
  if (received && 'ended' in received) {
    await db.friends.delete(friend.id)
    return true
  }
  const fresh = received !== null && received.at > (friend.snapshot?.at ?? 0)
  if (fresh) await db.friends.update(friend.id, { snapshot: received })

  // Read again: the person may have changed what is shared, or disconnected, meanwhile.
  const current = await db.friends.get(friend.id)
  if (!current) return true
  const own = await ownSnapshot(current.shared)
  const state = JSON.stringify({ ...own, at: 0 })
  if (state !== current.sent) {
    await box.put(channel.mine.address, channel.mine.token, await seal(channel.key, channel.mine.address, own))
    await db.friends.update(friend.id, { sent: state })
  }
  return fresh
}

/** One unreachable friend does not stop the others. */
export async function syncFriends(box: Mailbox | null = mailbox): Promise<boolean> {
  if (!box) return false
  const results = await Promise.allSettled((await db.friends.toArray()).map((friend) => syncFriend(friend, box)))
  return results.some((result) => result.status === 'fulfilled' && result.value)
}

/** Replaces the shared state by a farewell first, so a failure keeps the connection and can be repeated. */
export async function removeFriend(friend: Friend, box: Mailbox | null = mailbox): Promise<void> {
  if (box) {
    const channel = await openChannel(friend.secret, friend.side)
    await box.put(channel.mine.address, channel.mine.token, await seal(channel.key, channel.mine.address, { v: 1, at: Date.now(), ended: true }))
  }
  await db.friends.delete(friend.id)
}
