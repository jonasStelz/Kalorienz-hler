import { dayTitle, toDay } from '../core/dates'
import { SPORTS } from '../core/sports'
import { ALL_EQUIPMENT, buildPlan, canDo, EQUIPMENT, EXERCISES, GOALS, GROUPS, moveSlot, newItem, removeSlot, sportKey, STRENGTH, weekdayName, weekdayOf,
  type Equipment, type Exercise, type Group, type Kind, type Plan, type PlanInput, type PlanSport, type Routine, type RoutineItem, type Slot, type TrainingGoal } from '../core/training'
import { recentSports } from '../data/activities'
import { db, newId } from '../data/db'
import { getPlan, progress, startWorkout, trainingState } from '../data/training'
import { chart } from './chart'
import { button, choice, confirmButton, field, formatNumber, h, iconButton, numberInput, onLayout, readNumber } from './dom'
import { holdToDrag } from './drag'
import { bodyIcon, icon, ring, sportIcon } from './icons'
import { header } from './labels'
import { back, backTo, closeSheet, depth, open, openSheet, refresh, type View } from './router'
import { hideToast, showToast } from './toast'
import { sessionTitle, sessionWhen, startSession } from './trainingCard'
import { setText } from './workoutParts'
import { workoutView } from './workoutView'

const DAYS = [1, 2, 3, 4, 5, 6, 7]
const schemeText = ({ kind, sets, min, max }: Pick<RoutineItem, 'kind' | 'sets' | 'min' | 'max'>) => `${sets} × ${min === max ? min : `${min}–${max}`}${kind === 'time' ? ' s' : ''}`
const nameOf = (plan: Plan, key: string) => plan.sports.find((sport) => sport.key === key)!.name
const start = async (routine: Routine) => { const { id } = await startWorkout(routine); open(() => workoutView(id)) }

/** The plan with its week, or the questions for a new one. */
export const trainingView = (): Promise<View> => planView(false)
/** The same as a main view, without a back button. */
export const trainingTab = (): Promise<View> => planView(true)

async function planView(main: boolean): Promise<View> {
  const today = toDay()
  const state = await trainingState(today)
  if (!state) return setupView(main)
  const { plan, week, next, running } = state
  const done = week.filter((session) => session.done).length

  const hero = h('section', { className: 'hero training-hero' },
    h('div', { className: 'week-count' }, ring(week.length ? done / week.length : 0, 11).element, h('strong', {}, `${done}/${week.length}`)),
    h('div', {}, h('p', {}, running ? 'Training läuft' : next ? sessionWhen(next, today) : 'Diese Woche'), h('h2', {}, running ? running.name : next ? sessionTitle(next, state) : plan.slots.length === 0 ? 'Noch kein Training' : 'Alles geschafft')),
    running ? iconButton('play', 'Weiter', () => open(() => workoutView(running.id)), 'primary')
      : next && iconButton('play', next.date > today ? 'Jetzt schon starten' : 'Start', () => void startSession(next, state), 'primary'))

  const days = weekPlan(plan, async ({ slots, sports, days }) => {
    // Only the week, so undoing does not take back changes to the exercises.
    await db.plans.update('current', { slots, sports, days })
    refresh()
  }, weekdayOf(today), (slot) => week.some((session) => session.day === slot.day && session.key === slot.key && session.done))

  const strength = plan.sports.some((sport) => sport.key === STRENGTH)
  return { element: h('main', {}, header(main ? 'Training' : 'Fitnessplan', main ? undefined : back), hero,
    weekHead(), days,
    strength && h('h2', { className: 'group' }, 'Krafttraining'),
    strength && h('ul', { className: 'products card' }, ...plan.routines.map((routine) => h('li', {},
      h('button', { type: 'button', onclick: () => open(() => routineView(routine.id)) }, h('span', {}, routine.name, h('small', {}, `${routine.items.length} Übungen`)), icon('next'))))),
    h('div', { className: 'stack' },
      iconButton('pencil', 'Sportarten, Geräte und Tage', () => open(() => setupView())),
      iconButton('chart', 'Fortschritt', () => open(progressView)),
      confirmButton('Plan löschen', 'Wirklich löschen?', () => void db.plans.delete('current').then(main ? refresh : back)))) }
}

const weekHead = () => h('div', { className: 'week-head' }, h('h2', { className: 'group' }, 'Woche'), h('p', { className: 'muted' }, 'Halten und ziehen'))
const canMove = (plan: Plan, slot: Slot, day: number) => day === slot.day || !plan.slots.some((item) => item.day === day && item.key === slot.key)

/** The sports of the week. Hold one and drag it to another day, or tap it to choose the day or delete it. */
function weekPlan(plan: Plan, onChange: (plan: Plan) => void, today?: number, isDone: (slot: Slot) => boolean = () => false): HTMLElement {
  const list = h('ul', { className: 'card week-plan' })
  const move = (slot: Slot, day: number) => { if (day !== slot.day) { hideToast(); onChange(moveSlot(plan, slot, day)) } }
  const remove = (slot: Slot) => {
    onChange(removeSlot(plan, slot))
    showToast(`${nameOf(plan, slot.key)} gelöscht`, 'Rückgängig', () => onChange(plan))
  }
  const chip = (slot: Slot) => {
    const done = isDone(slot)
    const element = h('button', { type: 'button', className: `with-icon session${done ? ' done' : ''}`, 'aria-label': `${nameOf(plan, slot.key)}, ${weekdayName(slot.day, 'long')}${done ? ', erledigt' : ''}, ändern`, onclick: () => openMoveSheet(plan, slot, (day) => move(slot, day), () => remove(slot)) },
      done ? icon('check') : sportIcon(slot.key), nameOf(plan, slot.key), icon('grip'))
    holdToDrag(element, () => [...list.children] as HTMLElement[], (row) => canMove(plan, slot, DAYS[row]!), (row) => move(slot, DAYS[row]!))
    return element
  }
  list.append(...DAYS.map((day) => h('li', { className: day === today ? 'today' : '' }, h('span', { className: 'week-day' }, weekdayName(day)),
    h('div', { className: 'chips' }, ...plan.slots.filter((slot) => slot.day === day).map(chip)))))
  return list
}

function openMoveSheet(plan: Plan, slot: Slot, onDay: (day: number) => void, onRemove: () => void): void {
  openSheet(`${nameOf(plan, slot.key)}, ${weekdayName(slot.day, 'long')}`, h('div', { className: 'day-toggles' }, ...DAYS.map((day) =>
    h('button', { type: 'button', disabled: !canMove(plan, slot, day), 'aria-pressed': String(day === slot.day), 'aria-label': weekdayName(day, 'long'),
      onclick: () => closeSheet(() => onDay(day)) }, weekdayName(day)))),
  iconButton('trash', 'Löschen', () => closeSheet(onRemove), 'quiet'))
}

/** Answers on the way to the preview, so going back from there does not lose them. */
let draft: { input: PlanInput; known: Map<string, string>; /** The preview after days were changed there. */ moved?: Plan } | null = null

/** Sports, equipment, goal and days. With a plan it changes that one. */
async function setupView(main = false): Promise<View> {
  const [old, recent] = await Promise.all([getPlan(), recentSports(8)])
  const target = old ? depth() - 1 : depth()
  const today = toDay()
  hideToast()
  const resumed = draft
  draft = null
  const before = resumed?.input ?? old
  const sports = new Map<string, PlanSport>((before?.sports ?? []).map((sport) => [sport.key, { ...sport }]))
  const equipment = new Set<Equipment>(before?.equipment)
  let goal: TrainingGoal = before?.goal ?? 'muscle'
  const days = new Set<number>(before?.days)

  // Known sports first, so the usual choice needs no search.
  const known = resumed?.known ?? new Map<string, string>([...(old?.sports ?? []).map((sport): [string, string] => [sport.key, sport.name]), [STRENGTH, 'Krafttraining'], ...recent.map((item): [string, string] => [sportKey(item), item.name])])
  for (const id of ['run', 'bike', 'swim', 'walk', 'football', 'yoga']) if (known.size < 7) known.set(id, SPORTS.find((sport) => sport.id === id)!.name)

  const first = h('div', { className: 'sports' })
  const others = h('div', { className: 'sports' })
  const amounts = h('section', { className: 'card amounts' })
  const strength = h('div')
  const hint = h('p', { className: 'muted center', 'aria-live': 'polite' })
  const toggles = h('div', { className: 'day-toggles' })
  const preview = button('Plan ansehen', () => {
    const input = { sports: [...sports.values()], equipment: ALL_EQUIPMENT.filter((item) => equipment.has(item)), goal, days: [...days] }
    draft = { input, known, ...(resumed?.moved && { moved: resumed.moved }) }
    const shown = { plan: buildPlan(input, resumed?.moved ?? old) }
    open(() => previewView(shown, target))
  }, 'primary')

  const toggle = (key: string, name: string) => {
    if (!sports.delete(key)) sports.set(key, old?.sports.find((sport) => sport.key === key) ?? { key, name, perWeek: key === STRENGTH ? 2 : 1, since: today })
    draw()
  }
  const tile = (key: string, name: string) => h('button', { type: 'button', className: 'tile', 'aria-pressed': String(sports.has(key)), onclick: () => toggle(key, name) },
    h('span', {}, sportIcon(key)), h('span', { className: 'tile-text' }, name))
  const chip = (text: string, on: boolean, onclick: () => void) => h('button', { type: 'button', className: 'toggle', 'aria-pressed': String(on), onclick }, text)

  function draw(): void {
    first.replaceChildren(...[...known].map(([key, name]) => tile(key, name)),
      h('button', { type: 'button', className: 'tile', onclick: () => openOwnSport((name) => { const key = sportKey({ name }); known.set(key, SPORTS.find((sport) => sport.id === key)?.name ?? name); if (!sports.has(key)) toggle(key, known.get(key)!) }) }, h('span', {}, icon('plus')), 'Eigener'))
    others.replaceChildren(...SPORTS.filter((sport) => !known.has(sport.id)).map((sport) => tile(sport.id, sport.name)))
    amounts.hidden = sports.size === 0
    amounts.replaceChildren(...[...sports.values()].map((sport) => {
      const change = (by: number) => { sports.set(sport.key, { ...sport, perWeek: sport.perWeek + by }); draw() }
      return h('div', { className: 'amount-row' }, h('span', { className: 'with-icon' }, sportIcon(sport.key), sport.name),
        h('button', { type: 'button', className: 'round', disabled: sport.perWeek <= 1, 'aria-label': `${sport.name} seltener`, onclick: () => change(-1) }, icon('minus')),
        h('strong', {}, `${sport.perWeek}×`),
        h('button', { type: 'button', className: 'round', disabled: sport.perWeek >= 7, 'aria-label': `${sport.name} öfter`, onclick: () => change(1) }, icon('plus')))
    }))
    strength.hidden = !sports.has(STRENGTH)
    const all = ALL_EQUIPMENT.every((item) => equipment.has(item))
    strength.replaceChildren(h('h2', { className: 'group' }, 'Geräte'),
      h('div', { className: 'chips' },
        chip('Studio', all, () => { for (const item of ALL_EQUIPMENT) all ? equipment.delete(item) : equipment.add(item); draw() }),
        chip('Keine', equipment.size === 0, () => { equipment.clear(); draw() }),
        ...ALL_EQUIPMENT.map((item) => chip(EQUIPMENT[item], equipment.has(item), () => { if (!equipment.delete(item)) equipment.add(item); draw() }))),
      h('h2', { className: 'group' }, 'Ziel'),
      choice('Ziel', Object.entries(GOALS) as [TrainingGoal, string][], goal, (value) => { goal = value }))
    toggles.replaceChildren(...DAYS.map((day) => h('button', { type: 'button', 'aria-pressed': String(days.has(day)), 'aria-label': weekdayName(day, 'long'), onclick: () => { if (!days.delete(day)) days.add(day); draw() } }, weekdayName(day))))
    const needed = Math.max(1, ...[...sports.values()].map((sport) => sport.perWeek))
    preview.disabled = sports.size === 0 || days.size < needed
    hint.textContent = sports.size === 0 ? 'Wähle eine Sportart' : days.size < needed ? `Wähle mindestens ${needed} ${needed === 1 ? 'Tag' : 'Tage'}` : ''
  }
  draw()

  return { element: h('main', { className: 'setup' }, header(old ? 'Plan ändern' : main ? 'Training' : 'Fitnessplan', main ? undefined : back),
    h('h2', {}, 'Was machst du?'), first, h('details', {}, h('summary', {}, 'Alle Sportarten'), others),
    amounts, strength, h('h2', { className: 'group' }, 'Wann hast du Zeit?'), toggles, hint, h('div', { className: 'dock' }, preview)) }
}

function openOwnSport(onName: (name: string) => void): void {
  const name = h('input', { id: 'own-sport', autocomplete: 'off', placeholder: 'z. B. Skateboarden', maxLength: 80, 'aria-label': 'Name' })
  openSheet('Eigener Sport', h('form', { noValidate: true, onsubmit: (event: Event) => {
    event.preventDefault()
    const text = name.value.trim()
    if (text) closeSheet(() => onName(text))
  } }, name, h('button', { type: 'submit', className: 'primary' }, 'Hinzufügen')))
}

/** Shows the new week before anything is stored. Days can already be changed here. */
const previewView = (shown: { plan: Plan }, target: number): View => {
  const { plan } = shown
  const change = (next: Plan) => {
    shown.plan = next
    if (draft) draft = { ...draft, input: { ...draft.input, days: next.days, sports: next.sports }, moved: next }
    refresh()
  }
  return { element: h('main', {}, header('Dein Plan', back),
    weekHead(), weekPlan(plan, change),
    ...(plan.sports.some((sport) => sport.key === STRENGTH) ? plan.routines : []).map((routine) => h('section', { className: 'card' }, h('h2', {}, routine.name),
      h('ul', { className: 'exercise-list' }, ...routine.items.map((item) => h('li', {}, bodyIcon(item.group), h('span', {}, item.name), h('small', {}, schemeText(item))))))),
    h('div', { className: 'dock' }, h('button', { type: 'button', className: 'primary', disabled: plan.slots.length === 0, onclick: () => { hideToast(); void db.plans.put(plan).then(() => { draft = null; backTo(target) }) } }, 'Übernehmen'))) }
}

const saveRoutine = async (id: string, change: (routine: Routine) => Routine) => {
  await db.transaction('rw', db.plans, async () => {
    const plan = await getPlan()
    if (plan) await db.plans.put({ ...plan, routines: plan.routines.map((routine) => (routine.id === id ? change(routine) : routine)) })
  })
}

async function routineView(id: string): Promise<View> {
  const plan = (await getPlan())!
  const routine = plan.routines.find((item) => item.id === id)!
  const here = depth()
  return { element: h('main', {}, header(routine.name, back),
    routine.items.length === 0 ? h('p', { className: 'empty-state' }, 'Noch leer') : h('ul', { className: 'products card exercises' }, ...routine.items.map((item) => h('li', {},
      h('button', { type: 'button', onclick: () => openItemSheet(plan, id, item, here) }, bodyIcon(item.group), h('span', { className: 'grow' }, item.name, h('small', {}, GROUPS[item.group])), h('span', { className: 'kcal' }, schemeText(item)))))),
    iconButton('plus', 'Übung', () => open(() => exercisePicker(plan.equipment, routine.items, async (exercise) => {
      await saveRoutine(id, (current) => ({ ...current, items: [...current.items, { ...newItem(newId(), exercise, plan.goal), swapped: true }] }))
      backTo(here)
    }))),
    h('div', { className: 'dock' }, h('button', { type: 'button', className: 'primary with-icon', disabled: routine.items.length === 0, onclick: () => void start(routine) }, icon('play'), 'Start'))) }
}

/** Sets, repetitions and step of one exercise. */
function openItemSheet(plan: Plan, routine: string, item: RoutineItem, here: number): void {
  const unit = item.kind === 'time' ? 's' : ''
  const sets = numberInput('sets', item.sets, { inputMode: 'numeric' })
  const min = numberInput('min', item.min, { inputMode: 'numeric' })
  const max = numberInput('max', item.max, { inputMode: 'numeric' })
  const step = numberInput('step', item.step)
  const change = (next: Partial<RoutineItem>) => saveRoutine(routine, (current) => ({ ...current, items: current.items.map((entry) => (entry.slot === item.slot ? { ...entry, ...next } : entry)) }))
  openSheet(item.name, h('form', { noValidate: true, onsubmit: async (event: Event) => {
    event.preventDefault()
    const [a, b, c, d] = [readNumber(sets, 1, 10), readNumber(min, 1, 600), readNumber(max, 1, 600), readNumber(step, 0, 50)]
    if (!a || !b || !c || d === undefined) return
    if (c < b) return void max.setAttribute('aria-invalid', 'true')
    const next = { sets: Math.round(a), min: Math.round(b), max: Math.round(c), step: d ?? 0 }
    if (next.sets !== item.sets || next.min !== item.min || next.max !== item.max || next.step !== item.step) await change({ ...next, edited: true })
    closeSheet(refresh)
  } },
    h('section', { className: 'card fields' }, field('Sätze', sets), field(item.kind === 'time' ? 'Dauer von' : 'Wiederholungen von', min, unit), field('bis', max, unit),
      item.kind === 'weight' && field('Steigern um', step, 'kg')),
    h('button', { type: 'submit', className: 'primary' }, 'Speichern')),
  h('div', { className: 'actions' },
    iconButton('swap', 'Tauschen', () => {
      const others = plan.routines.find((entry) => entry.id === routine)!.items
      open(() => exercisePicker(plan.equipment, others, async (exercise) => {
        const { slot } = item
        await saveRoutine(routine, (current) => ({ ...current, items: current.items.map((entry) => (entry.slot === slot ? { ...newItem(slot, exercise, plan.goal), swapped: true } : entry)) }))
        backTo(here)
      }, item.group))
    }),
    iconButton('trash', 'Entfernen', () => void saveRoutine(routine, (current) => ({
      ...current, items: current.items.filter((entry) => entry.slot !== item.slot), removed: [...new Set([...current.removed, item.slot])],
    })).then(() => closeSheet(refresh)))))
}

/** Exercises for the equipment, by muscle group, and own ones. */
export async function exercisePicker(equipment: Equipment[], used: { id: string }[], onPick: (exercise: Exercise) => void, group: Group = 'legs'): Promise<View> {
  let own = await db.exercises.toArray()
  let shown = group
  const list = h('ul', { className: 'products card exercises' })
  const free = (item: Exercise) => item.group === shown && !used.some((other) => other.id === item.id)
  const row = (item: Exercise, remove?: () => void) => h('li', {}, h('button', { type: 'button', onclick: () => onPick(item) }, bodyIcon(item.group), h('span', { className: 'grow' }, item.name)),
    remove && h('button', { type: 'button', className: 'round flat', 'aria-label': `${item.name} löschen`, onclick: remove }, icon('trash')))
  function draw(): void {
    list.replaceChildren(
      ...own.filter(free).map((item) => row(item, async () => { await db.exercises.delete(item.id); own = own.filter((other) => other !== item); draw() })),
      ...EXERCISES.filter((item) => free(item) && canDo(item, equipment)).map((item) => row(item)))
    list.hidden = list.childElementCount === 0
  }
  draw()
  const groups = choice('Muskelgruppe', Object.entries(GROUPS) as [Group, string][], shown, (value) => { shown = value; draw() })
  groups.className = 'scroll-chips'
  onLayout(groups, () => { groups.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) })
  return { element: h('main', {}, header('Übung wählen', back), groups, list, iconButton('plus', 'Eigene Übung', () => openOwnExercise(shown, async (exercise) => { await db.exercises.add(exercise); onPick(exercise) }))) }
}

function openOwnExercise(group: Group, onSave: (exercise: Exercise) => Promise<void>): void {
  let kind: Kind = 'weight'
  const name = h('input', { id: 'own-exercise', autocomplete: 'off', placeholder: 'Name', maxLength: 80, 'aria-label': 'Name' })
  const groups = h('select', { id: 'own-group' }, ...Object.entries(GROUPS).map(([value, text]) => h('option', { value, selected: value === group }, text)))
  openSheet('Eigene Übung', h('form', { noValidate: true, onsubmit: (event: Event) => {
    event.preventDefault()
    const text = name.value.trim()
    if (!text) return name.focus()
    const exercise: Exercise = { id: newId(), name: text, group: groups.value as Group, kind }
    closeSheet(() => void onSave(exercise))
  } }, name, choice<Kind>('Art', [['weight', 'Gewicht'], ['reps', 'Wiederholungen'], ['time', 'Zeit']], kind, (value) => { kind = value }), groups,
  h('button', { type: 'submit', className: 'primary' }, 'Hinzufügen')))
}

async function progressView(): Promise<View> {
  const list = await progress()
  return { element: h('main', {}, header('Fortschritt', back),
    list.length === 0 ? h('p', { className: 'empty-state' }, 'Nach dem ersten Training siehst du hier deine Kurven') : h('div', {}, ...list.map((item) => {
      const values = item.points.map(({ best }) => (item.kind === 'weight' ? best.kg ?? 0 : best.count))
      const change = values.at(-1)! - values[0]!
      const unit = item.kind === 'weight' ? 'kg' : item.kind === 'time' ? 's' : 'Wdh.'
      const label = h('span', { className: 'grow' }, item.name, h('small', {}, setText(item.kind, item.points.at(-1)!.best)))
      return h('details', { className: 'card progress' }, h('summary', {}, label, change !== 0 && h('strong', {}, `${change > 0 ? '+' : '−'}${formatNumber(Math.abs(change), 2)} ${unit}`)),
        chart(item.points.slice(-30).map(({ date, best }) => ({ day: date, label: `${Number(date.slice(8))}.${Number(date.slice(5, 7))}.`, title: `${dayTitle(date)}, ${setText(item.kind, best)}`, value: item.kind === 'weight' ? best.kg ?? 0 : best.count, partial: false })),
          { kind: 'line', goal: null, format: (value) => `${formatNumber(value, 2)} ${unit}`, name: item.name }))
    }))) }
}
