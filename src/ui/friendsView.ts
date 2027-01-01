import { addDays, dayTitle, fromDay, toDay, type Day } from '../core/dates'
import { inviteCode, readInvite } from '../core/sealed'
import { MAX_NAME, rank, SHAREABLE, sharedPoints, USUALLY_SHARED, weekOf, type Shared, type Snapshot } from '../core/share'
import { mean, MEASURES } from '../core/stats'
import { db } from '../data/db'
import { addFriend, getName, mailbox, ownSnapshot, removeFriend, setName, setShared, syncFriends, type Friend } from '../data/friends'
import { chart } from './chart'
import { choice, confirmButton, formatNumber, h, iconButton } from './dom'
import { icon } from './icons'
import { header } from './labels'
import { back, open, refresh, replace, type View, type ViewFactory } from './router'

const RANGES = { '7': '7 Tage', '30': '30 Tage' }
let range: keyof typeof RANGES = '7'
let measure: Shared = 'kcal'

type Answered = Friend & { snapshot: Snapshot }
const hasAnswered = (friend: Friend): friend is Answered => friend.snapshot !== null
interface Person { id: string | null; snapshot: Snapshot }

const MARK_TEXT = { met: 'im Ziel', missed: 'nicht im Ziel', none: 'ohne Wertung' }

const avatar = (name: string, own = false) => h('span', { className: `avatar${own ? ' own' : ''}`, 'aria-hidden': 'true' }, [...name.trim()][0]?.toUpperCase() ?? '?')
const dots = (snapshot: Snapshot) => {
  const { marks } = weekOf(snapshot)
  return h('span', { className: 'goal-dots', role: 'img', 'aria-label': marks.map((mark, index) => `${dayTitle(addDays(snapshot.today, index - 6))} ${MARK_TEXT[mark]}`).join(', ') }, ...marks.map((mark) => h('i', { className: mark })))
}
const seriesText = ({ streak = 0 }: Snapshot) => `${streak} ${streak === 1 ? 'Tag' : 'Tage'} Serie`

/** Friends and the person, best week first. */
async function people(): Promise<Person[]> {
  const friends = (await db.friends.toArray()).filter(hasAnswered)
  return rank([{ id: null, snapshot: await ownSnapshot(SHAREABLE) }, ...friends.map(({ id, snapshot }) => ({ id, snapshot }))])
}

const personRow = ({ id, snapshot }: Person) => {
  const { met, of } = weekOf(snapshot)
  const judged = snapshot.shared.includes('kcal')
  const old = snapshot.today < addDays(toDay(), -1)
  const content = [avatar(id ? snapshot.name : 'Ich', !id),
    h('span', { className: 'grow' }, h('strong', {}, id ? snapshot.name : 'Ich'), h('small', {}, old ? `Stand ${dayTitle(snapshot.today)}` : judged ? seriesText(snapshot) : 'Kalorien nicht geteilt')),
    judged && h('span', { className: 'week-result' }, dots(snapshot), h('small', {}, of === 0 ? 'Noch keine Wertung' : `${met}/${of} im Ziel`))]
  return h('li', {}, id ? h('button', { type: 'button', onclick: () => open(() => friendView(id)) }, ...content) : h('div', { className: 'person' }, ...content))
}

/** For the diary: the week of everyone at a glance. Nothing without friends. */
export async function friendsCard(): Promise<HTMLElement | false> {
  const list = await people()
  if (list.length < 2) return false
  return h('section', { className: 'card' },
    h('button', { type: 'button', className: 'link card-head', onclick: () => open(friendsView) }, h('h2', {}, 'Freunde', icon('next')), h('p', { className: 'muted' }, 'Letzte 7 Tage')),
    h('ul', { className: 'products people' }, ...list.slice(0, 4).map(personRow)))
}

/** The entry on the More page. Hidden as long as there is no place for shared values. */
export const friendsRow = async (): Promise<ViewFactory | null> => (mailbox !== null || (await db.friends.count()) > 0 ? friendsView : null)

export async function friendsView(): Promise<View> {
  const [list, waiting] = await Promise.all([people(), db.friends.toArray().then((friends) => friends.filter((friend) => !hasAnswered(friend)))])
  void syncFriends().then((changed) => { if (changed) refresh() })
  return { element: h('main', {}, header('Freunde', back),
    list.length > 1 ? h('section', { className: 'card' }, h('div', { className: 'card-head' }, h('h2', {}, 'Letzte 7 Tage')), h('ul', { className: 'products people' }, ...list.map(personRow)))
      : waiting.length === 0 && h('div', { className: 'empty-state' }, h('span', { className: 'big-icon' }, icon('friends')), h('p', {}, 'Gemeinsam dranbleiben')),
    waiting.length > 0 && h('ul', { className: 'products card people' }, ...waiting.map((friend) => h('li', {}, h('button', { type: 'button', onclick: () => open(() => friendView(friend.id)) },
      avatar('…'), h('span', { className: 'grow' }, h('strong', {}, friend.side === 'a' ? 'Einladung offen' : 'Verbindung wird aufgebaut'), h('small', {}, new Date(friend.addedAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }))), icon('next'))))),
    h('div', { className: 'actions' }, iconButton('send', 'Einladen', () => open(() => connectView(false))), iconButton('paste', 'Code einfügen', () => open(() => connectView(true))))) }
}

/** Switches for what one friend may see. */
function shareChoice(shared: Shared[], onChange: (shared: Shared[]) => void): HTMLElement {
  let chosen = shared
  return h('div', { className: 'chips share-chips', role: 'group', 'aria-label': 'Was geteilt wird' }, ...SHAREABLE.map((key) => {
    const chip = h('button', { type: 'button', 'aria-pressed': String(chosen.includes(key)), onclick: () => {
      chosen = SHAREABLE.filter((other) => (other === key) !== chosen.includes(other))
      chip.setAttribute('aria-pressed', String(chosen.includes(key)))
      onChange(chosen)
    } }, icon('check'), MEASURES[key].label)
    return chip
  }))
}

/** Own name, what to share, and then the invite: made here, or pasted from a friend. */
async function connectView(joining: boolean): Promise<View> {
  let shared = USUALLY_SHARED
  const name = h('input', { id: 'name', value: await getName(), maxLength: MAX_NAME, autocomplete: 'given-name' })
  const code = h('input', { id: 'code', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: 'KT1-…' })
  const problem = h('p', { className: 'error', role: 'alert' })
  const submit = async (event: Event) => {
    event.preventDefault()
    const secret = joining ? readInvite(code.value) : undefined
    name.setAttribute('aria-invalid', String(!name.value.trim()))
    code.setAttribute('aria-invalid', String(secret === null))
    if (!name.value.trim()) return void (problem.textContent = 'Bitte gib deinen Namen ein.')
    if (secret === null) return void (problem.textContent = 'Das ist kein vollständiger Code.')
    await setName(name.value)
    const friend = await addFriend(shared, secret)
    void syncFriends().then((changed) => { if (changed) refresh() })
    replace(() => friendView(friend.id))
  }
  return { element: h('main', {}, header(joining ? 'Code einfügen' : 'Einladen', back), h('form', { noValidate: true, onsubmit: (event: Event) => void submit(event) },
    joining && h('div', { className: 'text-field' }, h('label', { htmlFor: 'code' }, 'Code'), code),
    h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Dein Name'), name),
    h('h2', { className: 'group' }, 'Das wird geteilt'), shareChoice(shared, (value) => { shared = value }),
    problem, h('button', { type: 'submit', className: 'primary' }, joining ? 'Verbinden' : 'Code erstellen'))) }
}

const dayText = (count: number) => (day: Day) => ({
  label: count === 7 ? fromDay(day).toLocaleDateString('de-DE', { weekday: 'short' }) : String(Number(day.slice(8))),
  title: fromDay(day).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }),
})

async function friendView(id: string): Promise<View> {
  const friend = await db.friends.get(id)
  if (!friend) return { element: h('main', {}, header('Freunde', back), h('p', { className: 'empty-state' }, 'Nicht mehr verbunden')) }
  const problem = h('p', { className: 'error', role: 'alert' })
  const settings = (name: string) => [
    h('h2', { className: 'group' }, `Das sieht ${name}`), shareChoice(friend.shared, (shared) => void setShared(id, shared).then(() => syncFriends())),
    confirmButton('Verbindung trennen', 'Wirklich trennen?', () => void removeFriend(friend).then(back, () => { problem.textContent = 'Keine Verbindung. Bitte später noch einmal.' }), 'close'), problem]

  if (!hasAnswered(friend)) {
    const text = inviteCode(friend.secret)
    const copied = h('p', { className: 'muted', role: 'status' })
    const pass = async () => {
      if (navigator.share) await navigator.share({ text }).catch(() => undefined)
      else await navigator.clipboard.writeText(text).then(() => { copied.textContent = 'Kopiert' }, () => { copied.textContent = 'Bitte den Code markieren und kopieren.' })
    }
    return { element: h('main', {}, header(friend.side === 'a' ? 'Einladung' : 'Verbindung', back),
      friend.side === 'a' ? h('section', { className: 'card invite' }, h('p', { className: 'code' }, text), iconButton('send', 'Code senden', () => void pass(), 'primary'), copied, h('p', { className: 'muted' }, 'Nur an eine Person senden.'))
        : h('p', { className: 'empty-state' }, 'Werte kommen, sobald die andere App geöffnet wird.'),
      ...settings('dein Freund')) }
  }

  const { snapshot } = friend
  const week = weekOf(snapshot)
  const weights = snapshot.days.flatMap((item) => (item.values.weight === undefined ? [] : [item.values.weight]))
  const change = weights.length > 1 ? weights.at(-1)! - weights[0]! : null
  const fact = (name: 'flame' | 'target' | 'scale', value: string, label: string) => h('div', {}, icon(name), h('strong', {}, value), h('span', {}, label))
  const facts = [
    snapshot.streak !== undefined && fact('flame', String(snapshot.streak), snapshot.streak === 1 ? 'Tag Serie' : 'Tage Serie'),
    snapshot.shared.includes('kcal') && fact('target', week.of === 0 ? '–' : `${week.met}/${week.of}`, 'Tage im Ziel'),
    change !== null && fact('scale', `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatNumber(Math.abs(change), 1)} kg`, 'in 30 Tagen')].filter((item) => item !== false)

  const own = await ownSnapshot(SHAREABLE)
  const stage = h('div')
  const draw = () => {
    if (!snapshot.shared.includes(measure)) measure = snapshot.shared[0]!
    const count = Number(range)
    const { label, unit, digits } = MEASURES[measure]
    const format = (value: number) => `${formatNumber(value, digits)}${unit && ` ${unit}`}`
    const points = sharedPoints(snapshot, measure, snapshot.today, count, dayText(count))
    // The running day is not finished, so it would make the two averages incomparable.
    const average = (list: typeof points) => {
      const known = list.slice(0, -1).filter((point) => point.value !== null)
      return known.length === 0 ? '–' : (known.some((point) => point.partial) ? 'mind. ' : '') + format(mean(known.map((point) => point.value!))!)
    }
    // One line for the goal only if it was the same every day.
    const goals = new Set(measure === 'kcal' ? snapshot.days.slice(-count).flatMap((item) => (item.goal === undefined ? [] : [item.goal])) : [])
    stage.replaceChildren(
      // Weights are personal, so they are not put side by side.
      ...(measure === 'weight' ? [] : [h('div', { className: 'tiles' },
        h('div', {}, h('span', {}, `${snapshot.name}, Schnitt`), h('strong', {}, average(points))),
        h('div', {}, h('span', {}, 'Ich, Schnitt'), h('strong', {}, average(sharedPoints(own, measure, own.today, count, dayText(count))))))]),
      points.every((point) => point.value === null) ? h('p', { className: 'empty-state' }, 'Noch nichts eingetragen')
        : chart(points, { kind: measure === 'weight' ? 'line' : 'columns', goal: goals.size === 1 ? [...goals][0]! : null, format, name: `${label}, ${RANGES[range]}` }))
  }
  const picker = choice('Wert', snapshot.shared.map((key) => [key, MEASURES[key].label]), snapshot.shared.includes(measure) ? measure : snapshot.shared[0]!, (value) => { measure = value; draw() })
  picker.className = 'scroll-chips'
  if (snapshot.shared.length > 0) draw()

  return { element: h('main', {}, header(snapshot.name, back),
    facts.length > 0 && h('section', { className: 'card facts friend-facts' }, ...facts),
    snapshot.shared.length === 0 ? h('p', { className: 'empty-state' }, `${snapshot.name} teilt gerade nichts.`) : h('div', {},
      picker, h('section', { className: 'card' }, choice('Zeitraum', Object.entries(RANGES) as [keyof typeof RANGES, string][], range, (value) => { range = value; draw() }), stage)),
    h('p', { className: 'muted updated' }, `Stand ${new Date(snapshot.at).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`),
    ...settings(snapshot.name)) }
}
