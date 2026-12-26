import { REST, suggest, type WorkoutItem, type WorkoutSet } from '../core/training'
import { db, type Workout } from '../data/db'
import { doneItems, getPlan, prepare, tickTime } from '../data/training'
import { workoutEndView } from './activityView'
import { button, confirmButton, h, iconButton, numberInput, readNumber } from './dom'
import { bodyIcon, icon, ring } from './icons'
import { header } from './labels'
import { back, backTo, depth, open, type View } from './router'
import { exercisePicker } from './trainingView'

/** Keeps the screen on where the browser can do it. Returns the cleanup. */
function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null
  let ended = false
  const request = async () => {
    if (document.hidden || !('wakeLock' in navigator)) return
    lock = await navigator.wakeLock.request('screen').catch(() => null)
    if (ended) void lock?.release()
  }
  // The browser drops the lock whenever the app is hidden.
  document.addEventListener('visibilitychange', request)
  void request()
  return () => { ended = true; document.removeEventListener('visibilitychange', request); void lock?.release() }
}

const clock = (milliseconds: number) => { const seconds = Math.max(0, Math.ceil(milliseconds / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` }

/** One exercise per screen. Every change is stored at once, so closing the app loses nothing. */
export async function workoutView(id: string): Promise<View> {
  const found = await db.workouts.get(id)
  const target = depth() - 1
  const here = depth()
  // Already finished, or deleted: nothing to go on with.
  if (!found || found.end !== null) return { element: h('main', {}, header('Training', back), h('p', { className: 'empty-state' }, 'Dieses Training ist beendet')) }
  const workout: Workout = found
  const goal = (await getPlan())?.goal ?? 'muscle'
  const pause = REST[goal] * 1000
  let saving: Promise<unknown> = Promise.resolve()
  const save = () => { const copy = structuredClone(workout); saving = saving.then(() => db.workouts.put(copy)) }

  const stage = h('div', { className: 'workout' })
  const dots = h('div', { className: 'dots', role: 'group', 'aria-label': 'Übungen' })
  const dock = h('div', { className: 'dock workout-dock' })
  const restRing = ring(1, 12)
  const restText = h('strong', { role: 'timer' })
  const addRest = (milliseconds: number) => { workout.restUntil = Math.max(Date.now(), workout.restUntil ?? 0) + milliseconds; save(); tick() }
  const rest = h('div', { className: 'rest' }, h('span', { className: 'fast-ring' }, restRing.element), h('span', { className: 'grow' }, restText, h('small', {}, 'Pause')),
    button('+30 s', () => addRest(30_000), 'small'), button('Weiter', () => { workout.restUntil = null; save(); tick() }, 'small'))

  function tick(): void {
    const left = (workout.restUntil ?? 0) - Date.now()
    if (workout.restUntil !== null && left <= 0) {
      workout.restUntil = null
      save()
      // Only when it has just ended, not after coming back later.
      if (left > -2000) navigator.vibrate?.([120, 80, 120])
    }
    rest.hidden = workout.restUntil === null
    restText.textContent = clock(left)
    restRing.set(left / pause)
  }

  const finished = (item: WorkoutItem) => item.list.length > 0 && item.list.every((set) => set.done)
  const show = (index: number) => { workout.at = index; save(); draw(); window.scrollTo(0, 0) }
  const finish = async () => {
    await saving
    open(() => workoutEndView(workout, target))
  }

  function setRow(item: WorkoutItem, set: WorkoutSet, index: number): HTMLElement {
    const kg = numberInput(`kg-${index}`, set.kg, { 'aria-label': `Satz ${index + 1}, kg`, placeholder: '–' })
    const count = numberInput(`count-${index}`, set.count, { 'aria-label': `Satz ${index + 1}, ${item.kind === 'time' ? 'Sekunden' : 'Wiederholungen'}`, inputMode: 'numeric' })
    const store = () => {
      const [weight, times] = [readNumber(kg, 0, 1000), readNumber(count, 0, 10_000)]
      if (weight === undefined || times === undefined) return false
      // The next open sets usually get the same weight.
      if (weight !== set.kg) for (const [position, other] of item.list.entries()) if (position > index && !other.done && other.kg === set.kg) {
        other.kg = weight
        const input = stage.querySelector<HTMLInputElement>(`#kg-${position}`)
        if (input) input.value = kg.value
      }
      set.kg = weight
      set.count = times === null ? null : Math.round(times)
      save()
      return true
    }
    kg.addEventListener('input', store)
    count.addEventListener('input', store)
    return h('li', { className: set.done ? 'done' : '' }, h('span', { className: 'number' }, String(index + 1)),
      item.kind === 'weight' && h('label', {}, kg, h('span', {}, 'kg')), h('label', {}, count, h('span', {}, item.kind === 'time' ? 's' : 'Wdh.')),
      h('button', { type: 'button', className: 'tick', 'aria-pressed': String(set.done), 'aria-label': `Satz ${index + 1} erledigt`, onclick: () => {
        if (!set.done && (!store() || !set.count)) return count.focus()
        set.done = !set.done
        if (set.done) {
          tickTime(workout)
          const more = workout.items.some((entry) => entry.list.some((other) => !other.done))
          workout.restUntil = more ? Date.now() + pause : null
        }
        save()
        draw()
      } }, icon('check')))
  }

  function draw(): void {
    const index = Math.min(workout.at, workout.items.length - 1)
    const item = workout.items[index]!
    dots.replaceChildren(...workout.items.map((entry, position) => h('button', { type: 'button', className: finished(entry) ? 'done' : '', 'aria-current': position === index ? 'step' : undefined, 'aria-label': entry.name, onclick: () => show(position) }, h('i', {}))))
    const swap = () => open(() => pickerFor(item, index))
    stage.replaceChildren(
      h('section', { className: 'exercise-head' }, h('span', { className: 'body-badge' }, bodyIcon(item.group)),
        h('div', {}, h('h2', {}, item.name), h('p', { className: 'muted' }, `${item.sets} × ${item.min}–${item.max}${item.kind === 'time' ? ' s' : ''}${item.each ? ' · kg je Hantel' : ''}`)),
        h('button', { type: 'button', className: 'round', 'aria-label': 'Übung tauschen', disabled: item.list.some((set) => set.done), onclick: swap }, icon('swap'))),
      ...(item.raised ? [h('p', { className: 'raised' }, icon('up'), 'Heute etwas mehr')] : []),
      h('ul', { className: 'card sets' }, ...item.list.map((set, position) => setRow(item, set, position))),
      h('div', { className: 'row' },
        iconButton('minus', 'Satz', () => { item.list.pop(); save(); draw() }, 'grow'),
        iconButton('plus', 'Satz', () => { const last = item.list.at(-1); item.list.push({ kg: last?.kg ?? null, count: last?.count ?? item.min, done: false }); save(); draw() }, 'grow')))
    const less = stage.querySelector<HTMLButtonElement>('.row button')!
    less.disabled = item.list.length <= 1 || item.list.at(-1)!.done

    const last = index === workout.items.length - 1
    const any = doneItems(workout).length > 0
    dock.replaceChildren(rest, h('div', { className: 'row' },
      h('button', { type: 'button', className: 'round', 'aria-label': 'Vorige Übung', disabled: index === 0, onclick: () => show(index - 1) }, icon('back')),
      last ? h('button', { type: 'button', className: 'primary grow', disabled: !any, onclick: () => void finish() }, 'Fertig')
        : h('button', { type: 'button', className: `grow${finished(item) ? ' primary' : ''}`, onclick: () => show(index + 1) }, 'Nächste Übung')))
    more.hidden = last || !any
    tick()
  }

  // While another machine is taken: only for this workout, the plan stays.
  async function pickerFor(item: WorkoutItem, index: number): Promise<View> {
    const plan = await getPlan()
    return exercisePicker(plan?.equipment ?? [], workout.items, async (exercise) => {
      const { slot, sets, step } = item
      const scheme = exercise.kind === item.kind ? { min: item.min, max: item.max } : exercise.kind === 'time' ? { min: 20, max: 45 } : { min: 8, max: 12 }
      const [next] = await prepare([{ ...exercise, slot, sets, step, ...scheme }])
      workout.items[index] = next ?? suggest({ ...exercise, slot, sets, step, ...scheme })
      save()
      await saving
      backTo(here)
    }, item.group)
  }

  const more = iconButton('check', 'Training beenden', () => void finish(), 'quiet')
  draw()
  const timer = window.setInterval(tick, 500)
  const release = keepAwake()
  return {
    element: h('main', {}, header(workout.name, back), dots, stage,
      h('div', { className: 'stack' }, more, confirmButton('Verwerfen', 'Wirklich verwerfen?', () => void saving.then(() => db.workouts.delete(id)).then(() => backTo(target)))), dock),
    leave: () => { clearInterval(timer); release() },
  }
}
