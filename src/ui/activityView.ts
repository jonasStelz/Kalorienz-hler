import { dayTitle, type Day } from '../core/dates'
import { findSport, isMoving, LEVEL_NAMES, namedEffort, sportEnergy, SPORTS, USUAL_KG, usualLevel, type Sport } from '../core/sports'
import { ownRate, recentSports, weightOn } from '../data/activities'
import { db, newId, type Activity, type Workout } from '../data/db'
import { deleteActivity, finishWorkout } from '../data/training'
import { button, choice, field, formatNumber, h, iconButton, numberInput, readNumber, toInput } from './dom'
import { icon, sportIcon } from './icons'
import { header } from './labels'
import { back, backTo, depth, open, type View } from './router'
import { planTile } from './trainingCard'
import { recordList, setList } from './workoutParts'

const isSwim = (sport?: Sport) => sport !== undefined && isMoving(sport.energy) && sport.energy.distance === 'm'

/** Distance and duration in one line. */
export function activityDetails(activity: Activity): string {
  const { km, minutes } = activity
  return [km && (isSwim(findSport(activity)) ? `${formatNumber(km * 1000, 0)} m` : `${formatNumber(km, 2)} km`), minutes !== null && `${formatNumber(minutes, 0)} min`].filter(Boolean).join(', ')
}

/** Without an activity: choose a sport first. */
export async function activityView(day: Day, activity?: Activity): Promise<View> {
  if (activity) return sportView(day, findSport(activity), activity.name, depth() - 1, activity)
  const target = depth() - 1
  const [recent, plan] = await Promise.all([recentSports(7), planTile(day)])
  const tile = (picture: Node, label: string, sport: Sport | undefined, name = '') =>
    h('button', { type: 'button', className: 'tile', onclick: () => open(() => sportView(day, sport, name, target)) }, h('span', {}, picture), h('span', { className: 'tile-text' }, label))
  return {
    element: h('main', {}, header('Sport', back), h('p', { className: 'muted' }, dayTitle(day)), plan,
      h('div', { className: 'sports' },
        ...recent.map((item) => { const sport = findSport(item); return tile(sportIcon(sport?.id), sport?.name ?? item.name, sport, item.name) }),
        tile(icon('plus'), 'Eigener', undefined)),
      h('h2', { className: 'group' }, 'Alle Sportarten'),
      h('div', { className: 'sports' }, ...SPORTS.map((sport) => tile(sportIcon(sport.id), sport.name, sport, sport.name)))),
  }
}

/** The form of one sport right away, for a session of the training plan. */
export const planSportView = (day: Day, sport: string, name: string): Promise<View> => sportView(day, SPORTS.find((item) => item.id === sport), name, depth() - 1)

/** Last step of a workout: duration and energy, then both are saved together. */
export const workoutEndView = (workout: Workout, target: number): Promise<View> =>
  sportView(workout.date, SPORTS.find((item) => item.id === 'strength'), '', target, undefined, workout)

async function sportView(day: Day, sport: Sport | undefined, startName: string, target: number, activity?: Activity, ending?: Workout): Promise<View> {
  const workout = ending ?? (activity?.workout ? await db.workouts.get(activity.workout) : undefined)
  const best = ending && (await recordList(ending))
  // An own sport gets its energy from its name, so this changes while typing.
  let named = namedEffort(startName)
  const energyNow = (): Sport['energy'] => sport?.energy ?? { levels: named.levels }
  const levelsNow = () => { const energy = energyNow(); return isMoving(energy) ? [] : energy.levels }
  const moving = sport && isMoving(sport.energy) ? sport.energy : null
  const knownKg = activity?.kg ?? (await weightOn(day))
  const perKm = moving?.distance === 'm' ? 1000 : 1

  // Typed energy wins over the calculated one until the person asks for the calculation again.
  let manual = activity !== undefined && activity.kcal !== null && activity.manual !== false
  let level = activity?.level ?? usualLevel({ levels: levelsNow() })
  let rate = sport ? null : await ownRate(startName)

  const name = h('input', { id: 'name', value: startName, autocomplete: 'off', placeholder: 'z. B. Skateboarden', maxLength: 80 })
  const distance = numberInput('distance', activity?.km ? activity.km * perKm : null, { enterKeyHint: 'next' })
  const minutes = numberInput('minutes', ending ? Math.max(1, Math.round(ending.active / 60_000)) : activity?.minutes, { enterKeyHint: 'next' })
  const climb = numberInput('climb', activity?.climb, { inputMode: 'numeric' })
  const weight = numberInput('kg', null)
  const kcal = numberInput('kcal', activity?.kcal === null || activity === undefined ? null : Math.round(activity.kcal), { 'aria-label': 'Verbrauch in kcal', placeholder: '–', inputMode: 'numeric' })
  const note = h('p', { className: 'muted sport-note', 'aria-live': 'polite' })
  const reset = iconButton('undo', 'Automatisch berechnen', () => { manual = false; update() }, 'quiet')

  const read = () => ({
    minutes: readNumber(minutes, 0, 1440), distance: readNumber(distance, 0, 1000 * perKm), climb: readNumber(climb, 0, 10_000),
    kg: knownKg ?? readNumber(weight, 20, 400), kcal: readNumber(kcal, 0, 20_000),
  })
  /** null: something is missing. */
  function calculate(): { kcal: number | null; note: string; wrong?: boolean } {
    const input = read()
    if (input.minutes === undefined || input.distance === undefined || input.climb === undefined || input.kg === undefined) return { kcal: null, note: '' }
    if (rate) return input.minutes ? { kcal: rate * input.minutes, note: 'Wie beim letzten Mal' } : { kcal: null, note: '' }
    const result = sportEnergy(sport ?? { id: '', name: '', energy: energyNow() }, { kg: input.kg || USUAL_KG, minutes: input.minutes, km: input.distance && input.distance / perKm, climb: input.climb, level })
    if (result.tooFast) return { kcal: null, note: `${formatNumber(result.kmh!, 0)} km/h? Bitte prüfen.`, wrong: true }
    const pace = result.kmh === null ? '' : sport?.id === 'run' ? `${paceText(result.kmh)} min/km` : `${formatNumber(result.kmh, 1)} km/h`
    return { kcal: result.kcal, note: result.kcal === null ? pace : [sport || named.known ? 'Geschätzt' : 'Grob geschätzt', pace && (result.assumed ? `übliches Tempo ${pace}` : pace), input.kg ? `${formatNumber(input.kg, 1)} kg` : `angenommen ${USUAL_KG} kg`].filter(Boolean).join(' · ') }
  }
  function update(): void {
    const result = calculate()
    if (!manual) { kcal.value = result.kcal === null ? '' : toInput(result.kcal, 0); kcal.setAttribute('aria-invalid', 'false') }
    note.textContent = manual ? 'Eigener Wert' : result.note
    reset.hidden = !manual || result.kcal === null
    const input = read()
    save.disabled = (!manual && result.wrong === true) || Object.values(input).includes(undefined) || !(input.minutes || input.distance || input.kcal)
  }
  const step = (by: number) => {
    kcal.value = toInput(Math.min(20_000, Math.max(0, (readNumber(kcal, 0, 20_000) ?? 0) + by)), 0)
    manual = true
    update()
  }
  const save = button('Speichern', async () => {
    const title = sport?.name ?? name.value.trim()
    if (!title) return name.focus()
    const input = read()
    if (input.minutes === undefined || input.distance === undefined || input.climb === undefined || input.kg === undefined || input.kcal === undefined) return
    await db.transaction('rw', db.activities, db.weights, db.workouts, async () => {
      if (knownKg === null && input.kg) await db.weights.put({ date: day, kg: input.kg })
      const next: Activity = {
        id: activity?.id ?? newId(), date: day, name: title, minutes: input.minutes!, kcal: input.kcal!,
        ...(sport && { sport: sport.id }), kg: input.kg!, ...(moving && { km: input.distance && input.distance / perKm }),
        ...(moving?.climb && { climb: input.climb! }), ...(levelsNow().length > 0 && { level }), manual, ...(activity?.workout && { workout: activity.workout }),
      }
      if (ending) await finishWorkout(ending, next)
      else await db.activities.put(next)
    })
    backTo(target)
  }, 'primary')

  for (const input of [distance, minutes, climb, weight]) input.addEventListener('input', update)
  kcal.addEventListener('input', () => { manual = kcal.value.trim() !== ''; update() })
  name.addEventListener('input', async () => {
    const text = name.value
    const found = await ownRate(text)
    if (text !== name.value) return
    const before = named.levels.length
    rate = found
    named = namedEffort(text)
    if (named.levels.length !== before) level = usualLevel(named)
    showLevels()
    update()
  })
  const weightField = knownKg === null && field('Dein Gewicht', weight, 'kg')
  const effortBox = h('div')
  /** The last typed energy of an own sport needs neither effort nor weight. */
  function showLevels(): void {
    const names = rate ? undefined : LEVEL_NAMES[levelsNow().length]
    effortBox.replaceChildren(...(names ? [choice('Anstrengung', names.map((text, index) => [String(index), text]), String(level), (value) => { level = Number(value); update() })] : []))
    if (weightField) weightField.hidden = rate !== null
  }
  showLevels()
  update()

  return {
    element: h('main', {}, header(ending ? 'Geschafft!' : sport?.name ?? 'Eigener Sport', back), h('p', { className: 'muted sport-day' }, sportIcon(sport?.id), workout ? `${workout.name}, ${dayTitle(day)}` : dayTitle(day)),
      best,
      !sport && h('div', { className: 'text-field' }, h('label', { htmlFor: 'name' }, 'Name'), name),
      h('section', { className: 'card fields' },
        moving && field('Strecke', distance, moving.distance), field('Dauer', minutes, 'min'),
        moving?.climb !== undefined && field('Bergauf', climb, 'm'),
        weightField),
      effortBox,
      h('section', { className: 'amount burned' },
        h('div', { className: 'stepper' },
          h('button', { type: 'button', className: 'round', 'aria-label': '10 kcal weniger', onclick: () => step(-10) }, icon('minus')),
          h('label', {}, kcal, h('span', {}, 'kcal')),
          h('button', { type: 'button', className: 'round', 'aria-label': '10 kcal mehr', onclick: () => step(10) }, icon('plus'))),
        note, reset),
      workout && setList(workout),
      h('div', { className: 'dock' }, save),
      activity && h('div', { className: 'stack' }, iconButton('trash', 'Löschen', () => void deleteActivity(activity).then(() => backTo(target))))),
  }
}

/** Minutes and seconds for one kilometre. */
export function paceText(kmh: number): string {
  const seconds = Math.round(3600 / kmh)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
