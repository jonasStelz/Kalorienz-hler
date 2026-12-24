import { addDays, fromDay, toDay } from '../core/dates'
import { checkFast, DEFAULT_PLAN, fastingState, formatDuration, HOUR, MAX_FAST_HOURS, type Fast, type FastingPlan } from '../core/fasting'
import { db, getSetting, newId, setSetting } from '../data/db'
import { button, confirmButton, field, formatNumber, h, iconButton, numberInput, onLayout, readNumber } from './dom'
import { icon, ring } from './icons'
import { header } from './labels'
import { back, open, refresh, type View } from './router'

const PRESETS: [number, number][] = [[12, 12], [14, 10], [16, 8], [18, 6], [20, 4]]

const formatTime = (time: number) => {
  const clock = new Date(time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  if (toDay(time) === toDay()) return `${clock} Uhr`
  return `${new Date(time).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })}, ${clock} Uhr`
}
/** Without the date, for times close to now. */
const formatShort = (time: number) => new Date(time).toLocaleTimeString('de-DE', { weekday: toDay(time) === toDay() ? undefined : 'short', hour: '2-digit', minute: '2-digit' })
/** Value for datetime-local in local time. */
const toLocal = (time: number) => `${toDay(time)}T${new Date(time).toTimeString().slice(0, 5)}`

export const getPlan = () => getSetting<FastingPlan>('fasting', DEFAULT_PLAN)

export async function fastingView(): Promise<View> {
  const [plan, fasts] = await Promise.all([getPlan(), db.fasts.orderBy('start').reverse().toArray()])
  const running = fasts.find((fast) => fast.end === null)
  const finished = fasts.filter((fast): fast is Fast & { end: number } => fast.end !== null)
  const error = h('p', { className: 'error', role: 'alert' })

  const start = async () => {
    const fast: Fast = { id: newId(), start: Date.now(), end: null, goalHours: plan.fastHours }
    // Checked inside the transaction, so a double tap cannot start two.
    const problem = await db.transaction('rw', db.fasts, async () => {
      const reason = checkFast(fast, await db.fasts.toArray(), Date.now())
      if (!reason) await db.fasts.add(fast)
      return reason
    })
    if (problem) error.textContent = problem
    else refresh()
  }
  const stop = async () => { await db.fasts.update(running!.id, { end: Math.max(Date.now(), running!.start + 1000) }); refresh() }

  const clock = h('p', { className: 'clock' })
  const caption = h('p', { className: 'clock-caption' })
  const dial = ring(0, 7)
  const from = h('strong')
  const until = h('strong')
  const times = h('div', { className: 'fast-times' }, h('div', {}, h('span', {}, 'Beginn'), from), h('div', {}, h('span', {}, 'Ziel'), until))
  const phase = h('p', { className: 'phase' })
  const hero = h('section', { className: 'card fasting' })
  const tick = () => {
    const now = Date.now()
    const state = fastingState(running, finished[0], plan, now)
    times.hidden = state.phase === 'idle'
    hero.classList.toggle('eating', state.phase === 'eating')
    if (state.phase === 'fasting') {
      clock.textContent = formatDuration(state.elapsed, true)
      dial.set(state.progress)
      caption.textContent = state.reached ? `Ziel von ${formatNumber(running!.goalHours, 1)} Std. erreicht` : `noch ${formatDuration(state.goalAt - now + 59_999)}`
      phase.textContent = 'Du fastest'
      from.textContent = formatShort(running!.start)
      until.textContent = formatShort(state.goalAt)
    } else if (state.phase === 'eating') {
      clock.textContent = state.over ? '00:00:00' : formatDuration(state.until - now, true)
      dial.set(state.over ? 1 : (now - state.since) / (state.until - state.since))
      phase.textContent = 'Essensfenster'
      caption.textContent = state.over ? 'ist vorbei' : 'noch offen'
      from.textContent = formatShort(state.since)
      until.textContent = formatShort(state.until)
    } else {
      clock.textContent = formatDuration(0, true)
      dial.set(0)
      phase.textContent = 'Kein Fasten aktiv'
      caption.textContent = `Ziel ${formatNumber(plan.fastHours, 1)} Stunden`
    }
  }
  tick()
  const timer = window.setInterval(tick, 1000)

  const fastHours = numberInput('fast-hours', plan.fastHours)
  const eatHours = numberInput('eat-hours', plan.eatHours)
  const savePlan = async (next: FastingPlan) => { await setSetting('fasting', next); refresh() }
  const submitPlan = (event: Event) => {
    event.preventDefault()
    const values = [readNumber(fastHours, 1, MAX_FAST_HOURS), readNumber(eatHours, 0.5, MAX_FAST_HOURS)] as const
    if (values[0] && values[1]) void savePlan({ fastHours: values[0], eatHours: values[1] })
    else error.textContent = `Bitte 1 bis ${MAX_FAST_HOURS} Stunden eingeben.`
  }

  const hours = finished.map((fast) => (fast.end - fast.start) / HOUR)
  hero.append(phase, h('div', { className: 'dial' }, dial.element, h('div', {}, clock, caption)), times,
    running
      ? h('div', { className: 'row' }, button('Fasten beenden', () => void stop(), 'primary grow'), h('button', { type: 'button', className: 'round', 'aria-label': 'Beginn ändern', onclick: () => open(() => fastView(running)) }, icon('pencil')))
      : button(`${formatNumber(plan.fastHours, 1)} Stunden fasten`, () => void start(), 'primary'), error)
  return {
    element: h('main', {}, header('Fasten'),
      hero, h('h2', { className: 'group' }, 'Letzte 7 Tage'), h('section', { className: 'card' }, weekBars(fasts, plan)),
      h('h2', { className: 'group' }, 'Rhythmus'), h('section', { className: 'card' },
        plans(PRESETS.map(([fast, eat]) => h('button', {
          type: 'button', 'aria-pressed': String(fast === plan.fastHours && eat === plan.eatHours), onclick: () => void savePlan({ fastHours: fast, eatHours: eat }),
        }, h('strong', {}, `${fast}:${eat}`), h('span', { className: 'split', 'aria-hidden': 'true' }, h('i', { style: `width:${(fast / 24) * 100}%` })), h('small', {}, `${eat} Std. essen`)))),
        h('details', { open: !PRESETS.some(([fast, eat]) => fast === plan.fastHours && eat === plan.eatHours) }, h('summary', {}, 'Eigener Rhythmus'), h('form', { noValidate: true, onsubmit: submitPlan },
          field('Fasten', fastHours, 'Std.'), field('Essen', eatHours, 'Std.'), h('button', { type: 'submit', className: 'primary' }, 'Übernehmen'),
          h('p', { className: 'muted' }, 'Bei Schwangerschaft, Diabetes, Essstörung oder Medikamenten vorher ärztlich abklären.')))
        ),
      h('h2', { className: 'group' }, 'Verlauf'), h('section', { className: 'card' },
        finished.length === 0 ? h('p', { className: 'muted' }, 'Noch leer')
          : h('p', { className: 'muted' }, `Schnitt ${formatNumber(hours.reduce((a, b) => a + b, 0) / hours.length, 1)} Std., längstes ${formatNumber(Math.max(...hours), 1)} Std.`),
        h('ul', { className: 'products' }, ...finished.slice(0, 100).map((fast) => h('li', {}, h('button', { type: 'button', onclick: () => open(() => fastView(fast)) },
          h('span', {}, formatTime(fast.start), h('small', {}, `bis ${formatTime(fast.end)}`)),
          h('span', { className: 'kcal' }, formatDuration(fast.end - fast.start), h('small', {}, `${fast.end - fast.start >= fast.goalHours * HOUR ? '✓ ' : ''}Ziel ${formatNumber(fast.goalHours, 1)} Std.`)))))),
        iconButton('plus', 'Nachtragen', () => open(() => fastView(null))))),
    leave: () => clearInterval(timer),
  }
}

/** A row to swipe, with the chosen one in view. */
function plans(items: HTMLElement[]): HTMLElement {
  const row = h('div', { className: 'plans' }, ...items)
  const chosen = items.find((item) => item.getAttribute('aria-pressed') === 'true')
  if (chosen) onLayout(row, () => { row.scrollLeft = chosen.offsetLeft - row.offsetLeft - (row.clientWidth - chosen.clientWidth) / 2 })
  return row
}

/** The longest fast that ended on each of the last seven days, against the goal. The running one counts for today. */
function weekBars(fasts: Fast[], plan: FastingPlan): HTMLElement {
  const today = toDay()
  const days = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6))
  const items = days.map((day) => {
    const ended = fasts.filter((fast) => toDay(fast.end ?? Date.now()) === day)
    const best = ended.reduce<Fast | null>((longest, fast) => (longest && length(longest) >= length(fast) ? longest : fast), null)
    return { day, hours: best ? length(best) / HOUR : 0, goal: best?.goalHours ?? plan.fastHours }
  })
  const top = Math.max(24, ...items.map((item) => item.hours))
  return h('div', { className: 'week-bars' }, ...items.map(({ day, hours, goal }) => h('div', { className: hours >= goal ? 'reached' : '' },
    h('small', {}, hours > 0 ? formatNumber(hours, 1) : ''),
    h('span', { className: 'bar' }, h('i', { style: `height:${(hours / top) * 100}%` })),
    h('small', {}, day === today ? 'Heute' : fromDay(day).toLocaleDateString('de-DE', { weekday: 'short' })))))
}
const length = (fast: Fast) => (fast.end ?? Date.now()) - fast.start

/** Corrects a fast or adds a past one. */
async function fastView(fast: Fast | null): Promise<View> {
  const plan = await getPlan()
  const start = h('input', { id: 'start', type: 'datetime-local', value: fast ? toLocal(fast.start) : '' })
  const end = h('input', { id: 'end', type: 'datetime-local', value: fast?.end ? toLocal(fast.end) : '' })
  const error = h('p', { className: 'error', role: 'alert' })
  const isRunning = fast !== null && fast.end === null
  // The field has no seconds. Unchanged values keep their exact time.
  const read = (input: HTMLInputElement, old: number | null | undefined) =>
    old != null && input.value === toLocal(old) ? old : input.value ? new Date(input.value).getTime() : NaN
  const save = async (event: Event) => {
    event.preventDefault()
    const next: Fast = { id: fast?.id ?? newId(), start: read(start, fast?.start), end: isRunning ? null : read(end, fast?.end), goalHours: fast?.goalHours ?? plan.fastHours }
    const problem = await db.transaction('rw', db.fasts, async () => {
      const reason = checkFast(next, await db.fasts.toArray(), Date.now())
      if (!reason) await db.fasts.put(next)
      return reason
    })
    if (problem) error.textContent = problem
    else back()
  }
  return {
    element: h('main', {}, header(isRunning ? 'Beginn ändern' : 'Fasten', back),
      h('form', { noValidate: true, onsubmit: (event: Event) => void save(event) },
        h('div', { className: 'text-field' }, h('label', { htmlFor: 'start' }, 'Beginn'), start),
        !isRunning && h('div', { className: 'text-field' }, h('label', { htmlFor: 'end' }, 'Ende'), end),
        error, h('button', { type: 'submit', className: 'primary' }, 'Speichern')),
      fast && h('div', { className: 'stack' }, confirmButton('Löschen', 'Wirklich löschen?', () => void db.fasts.delete(fast.id).then(back)))),
  }
}
