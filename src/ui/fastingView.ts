import { toDay } from '../core/dates'
import { checkFast, DEFAULT_PLAN, fastingState, formatDuration, HOUR, MAX_FAST_HOURS, type Fast, type FastingPlan } from '../core/fasting'
import { db, getSetting, newId, setSetting } from '../data/db'
import { button, confirmButton, field, formatNumber, h, numberInput, readNumber } from './dom'
import { header } from './labels'
import { back, open, refresh, type View } from './router'

const PRESETS: [number, number][] = [[12, 12], [14, 10], [16, 8], [18, 6], [20, 4]]

const formatTime = (time: number) => {
  const clock = new Date(time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  if (toDay(time) === toDay()) return `${clock} Uhr`
  return `${new Date(time).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })}, ${clock} Uhr`
}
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
  const detail = h('p', { className: 'muted' })
  const fill = h('div', { className: 'fill' })
  const track = h('div', { className: 'track big' }, fill)
  const tick = () => {
    const now = Date.now()
    const state = fastingState(running, finished[0], plan, now)
    track.hidden = state.phase !== 'fasting'
    if (state.phase === 'fasting') {
      clock.textContent = formatDuration(state.elapsed, true)
      fill.style.width = `${state.progress * 100}%`
      caption.textContent = state.reached ? `Ziel von ${formatNumber(running!.goalHours, 1)} Stunden erreicht` : `Noch ${formatDuration(state.goalAt - now + 59_999)} bis zum Ziel`
      detail.textContent = `Beginn ${formatTime(running!.start)}, Ziel ${formatTime(state.goalAt)}`
    } else if (state.phase === 'eating') {
      clock.textContent = state.over ? '00:00:00' : formatDuration(state.until - now, true)
      caption.textContent = state.over ? 'Das Essensfenster ist vorbei' : 'Essensfenster offen'
      detail.textContent = `Geplant bis ${formatTime(state.until)}`
    } else {
      clock.textContent = formatDuration(0, true)
      caption.textContent = 'Kein Fasten aktiv'
      detail.textContent = ''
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
  return {
    element: h('main', {}, header('Fasten'),
      h('section', { className: 'card fasting' }, caption, clock, track, detail,
        running
          ? h('div', { className: 'row' }, button('Fasten beenden', () => void stop(), 'primary grow'), button('Zeiten ändern', () => open(() => fastView(running))))
          : button(`${formatNumber(plan.fastHours, 1)} Stunden fasten`, () => void start(), 'primary'), error),
      h('section', { className: 'card' }, h('h2', {}, 'Rhythmus'),
        h('div', { className: 'chips' }, ...PRESETS.map(([fast, eat]) => h('button', {
          type: 'button', 'aria-pressed': String(fast === plan.fastHours && eat === plan.eatHours), onclick: () => void savePlan({ fastHours: fast, eatHours: eat }),
        }, `${fast}:${eat}`))),
        h('form', { noValidate: true, onsubmit: submitPlan },
          field('Fasten', fastHours, 'Std.'), field('Essen', eatHours, 'Std.'), h('button', { type: 'submit' }, 'Eigenen Rhythmus übernehmen')),
        running && h('p', { className: 'muted' }, 'Ein neuer Rhythmus gilt ab dem nächsten Fasten.'),
        h('p', { className: 'muted' }, 'Bei Schwangerschaft, Diabetes, einer Essstörung oder wenn du Medikamente nimmst, sprich vorher mit einer Ärztin oder einem Arzt.')),
      h('section', { className: 'card' }, h('h2', {}, 'Verlauf'),
        finished.length === 0 ? h('p', { className: 'muted' }, 'Noch kein abgeschlossenes Fasten.')
          : h('p', { className: 'muted' }, `${finished.length} abgeschlossen, im Schnitt ${formatNumber(hours.reduce((a, b) => a + b, 0) / hours.length, 1)} Std., längstes ${formatNumber(Math.max(...hours), 1)} Std.`),
        h('ul', { className: 'products' }, ...finished.slice(0, 100).map((fast) => h('li', {}, h('button', { type: 'button', onclick: () => open(() => fastView(fast)) },
          h('span', {}, formatTime(fast.start), h('small', {}, `bis ${formatTime(fast.end)}`)),
          h('span', { className: 'kcal' }, formatDuration(fast.end - fast.start), h('small', {}, fast.end - fast.start >= fast.goalHours * HOUR ? `Ziel ${formatNumber(fast.goalHours, 1)} Std. erreicht` : `Ziel ${formatNumber(fast.goalHours, 1)} Std.`)))))),
        button('Vergangenes Fasten nachtragen', () => open(() => fastView(null)), 'quiet'))),
    leave: () => clearInterval(timer),
  }
}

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
